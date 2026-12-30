import * as client from 'openid-client'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Pool, PoolClient } from 'pg'
import { z } from 'zod'
import { originOf, readCookie } from '../../address.ts'
import { inV1Transaction } from '../../database.ts'
import { humanAudit, recordAudit } from '../operations/audit.ts'
import { V1Problem } from '../../problem.ts'
import { createAuthLimits } from './limits.ts'
import { verifyPassword } from './password.ts'
import { accountPassword } from './recovery.ts'
import { currentSession, digestToken, isOpaqueToken, lockAccount, opaqueToken, replaceSession } from './sessions.ts'

const callbackPath = '/api/v1/auth/oidc/callback'
const challengeCookie = 'haku_oidc_challenge'
const challengeLifetime = 5 * 60 * 1000
const challengeCookieOptions = { path: callbackPath, httpOnly: true, secure: true, sameSite: 'lax' } as const
const startInput = z.strictObject({ intent: z.enum(['sign-in', 'link']), password: z.string().min(1).max(256).optional() })
const unlinkInput = z.strictObject({ password: z.string().min(1).max(256) })
const callbackInput = z.object({
  state: z.string().min(1).max(4096),
  code: z.string().min(1).max(4096).optional(),
  error: z.string().min(1).max(4096).optional(),
  iss: z.string().min(1).max(2048).optional(),
})
const claimsInput = z.object({ iss: z.string().min(1).max(2048), sub: z.string().regex(/^[\x20-\x7e]{1,255}$/) })

type Challenge = {
  configuration: client.Configuration
  expiresAt: number
  state: string
  nonce: string
  verifier: string
  link?: { accountId: string; sessionId: string }
}

type ProviderSettings = { issuer: string; clientId: string; clientSecret: string }

export type OidcOptions = {
  pool: Pool
  provider?: ProviderSettings
  providerFetch?: client.CustomFetch
  /** Whether HAKU_OIDC_ONLY is in effect. */
  onlyOidc: () => Promise<boolean>
  sessionCookie: string
  returnToStudio?: boolean
  passwordLimits: ReturnType<typeof createAuthLimits>
  setSession: (reply: FastifyReply, token: string) => void
  clearSession: (reply: FastifyReply) => void
}

/** Whether the Owner can sign in with the provider. HAKU_OIDC_ONLY waits for this, so it can't lock the household out. */
export async function ownerLinked(db: Pool | PoolClient) {
  const { rows: [row] } = await db.query<{ linked: boolean }>(`
    SELECT EXISTS (
      SELECT FROM haku_v1.installation AS installation
      JOIN haku_v1.oidc_identities AS identity ON identity.account_id = installation.owner_user_id
    ) AS linked
  `)
  return row.linked
}

function unavailable() {
  return new V1Problem(503, 'OIDC_UNAVAILABLE', 'Service Unavailable')
}

function rejected() {
  return new V1Problem(401, 'OIDC_REJECTED', 'Unauthorized')
}

function throttle() {
  return new V1Problem(429, 'TRY_LATER', 'Too Many Requests', 60)
}

async function providerConfiguration(settings: ProviderSettings, fetcher?: client.CustomFetch) {
  const issuer = new URL(settings.issuer)
  if (issuer.protocol !== 'https:' || issuer.username || issuer.password || issuer.search || issuer.hash) throw unavailable()
  const config = await client.discovery(issuer, settings.clientId, settings.clientSecret, undefined, {
    timeout: 5,
    execute: [client.enableNonRepudiationChecks],
    ...(fetcher ? { [client.customFetch]: fetcher } : {}),
  })
  config.timeout = 5
  return config
}

async function linkAccount(
  connection: PoolClient,
  attempt: NonNullable<Challenge['link']>,
  token: string | undefined,
  issuer: string,
  subject: string,
) {
  await lockAccount(connection, attempt.accountId)
  const actor = await currentSession(connection, token)
  if (!actor || actor.id !== attempt.accountId || actor.sessionId !== attempt.sessionId) throw rejected()
  const result = await connection.query(`
    INSERT INTO haku_v1.oidc_identities (account_id, issuer, subject)
    VALUES ($1, $2, $3) ON CONFLICT DO NOTHING
  `, [actor.id, issuer, subject])
  if (result.rowCount === 1) return actor
  const match = await connection.query(
    'SELECT 1 FROM haku_v1.oidc_identities WHERE account_id = $1 AND issuer = $2 AND subject = $3',
    [actor.id, issuer, subject],
  )
  if (!match.rowCount) throw rejected()
  return actor
}

async function signIn(connection: PoolClient, issuer: string, subject: string, previousToken: string | undefined) {
  const { rows: [mapping] } = await connection.query<{ account_id: string }>(
    'SELECT account_id FROM haku_v1.oidc_identities WHERE issuer = $1 AND subject = $2', [issuer, subject],
  )
  if (!mapping) throw rejected()
  await lockAccount(connection, mapping.account_id)
  const { rows: [account] } = await connection.query<{ password_hash: string }>(`
    SELECT account.password_hash
    FROM haku_v1.accounts AS account JOIN haku_v1.oidc_identities AS identity ON identity.account_id = account.id
    WHERE account.id = $1 AND account.enabled AND identity.issuer = $2 AND identity.subject = $3
  `, [mapping.account_id, issuer, subject])
  if (!account) throw rejected()
  const token = await replaceSession(connection, mapping.account_id, account.password_hash, previousToken)
  if (!token) throw rejected()
  return token
}

export function registerOidcRoutes(app: FastifyInstance, options: OidcOptions) {
  const { pool, provider, sessionCookie } = options
  const challenges = new Map<string, Challenge>()
  const localLimits = options.passwordLimits
  const providerLimits = createAuthLimits()

  async function reauthenticate(request: FastifyRequest, password: string) {
    const actor = await currentSession(pool, readCookie(request, sessionCookie))
    if (!actor) throw new V1Problem(401, 'SESSION_REQUIRED', 'Unauthorized')
    if (!localLimits.allow(`reauth:${actor.id}`, 8)) throw throttle()
    const release = localLimits.reserve()
    if (!release) throw throttle()
    try {
      const hash = await accountPassword(pool, actor.id)
      if (!await verifyPassword(password, hash) || !hash) throw new V1Problem(401, 'INVALID_CREDENTIALS', 'Unauthorized')
      return { actor, hash }
    } finally { release() }
  }

  app.post('/api/v1/auth/oidc/start', { bodyLimit: 4096 }, async (request, reply) => {
    if (!provider) throw unavailable()
    if (!providerLimits.allow(`start:${request.ip}`, 10)) throw throttle()
    const input = startInput.safeParse(request.body)
    if (!input.success || (input.data.intent === 'link' && !input.data.password)) {
      throw new V1Problem(400, 'INVALID_INPUT', 'Bad Request')
    }
    const link = input.data.intent === 'link' ? await reauthenticate(request, input.data.password!) : undefined
    const previous = request.cookies[challengeCookie]
    if (isOpaqueToken(previous)) challenges.delete(digestToken(previous).toString('hex'))
    for (const [key, challenge] of challenges) if (challenge.expiresAt <= Date.now()) challenges.delete(key)
    if (challenges.size >= 128) throw throttle()
    const release = providerLimits.reserve()
    if (!release) throw throttle()
    try {
      const configuration = await providerConfiguration(provider, options.providerFetch)
      const verifier = client.randomPKCECodeVerifier()
      const state = client.randomState()
      const nonce = client.randomNonce()
      const url = client.buildAuthorizationUrl(configuration, {
        redirect_uri: originOf(request) + callbackPath, scope: 'openid', state, nonce,
        code_challenge: await client.calculatePKCECodeChallenge(verifier), code_challenge_method: 'S256',
        ...(link ? { prompt: 'select_account' } : {}),
      })
      const token = opaqueToken()
      if (challenges.size >= 128) throw throttle()
      challenges.set(digestToken(token).toString('hex'), {
        configuration, expiresAt: Date.now() + challengeLifetime, state, nonce, verifier,
        link: link ? { accountId: link.actor.id, sessionId: link.actor.sessionId } : undefined,
      })
      return reply.setCookie(challengeCookie, token, { ...challengeCookieOptions, maxAge: challengeLifetime / 1000 })
        .send({ redirectUrl: url.href })
    } catch (error) {
      if (error instanceof V1Problem) throw error
      throw unavailable()
    } finally { release() }
  })

  app.get(callbackPath, async (request, reply) => {
    if (!provider) throw unavailable()
    if (!providerLimits.allow(`callback:${request.ip}`, 10)) throw throttle()
    const release = providerLimits.reserve()
    if (!release) throw throttle()
    try {
      const token = request.cookies[challengeCookie]
      const key = isOpaqueToken(token) ? digestToken(token).toString('hex') : ''
      const challenge = challenges.get(key)
      challenges.delete(key)
      reply.clearCookie(challengeCookie, challengeCookieOptions)
      const parameters = callbackInput.safeParse(request.query)
      if (!challenge || challenge.expiresAt <= Date.now() || !parameters.success
        || parameters.data.state !== challenge.state || !parameters.data.code || parameters.data.error) {
        throw rejected()
      }
      const callback = new URL(callbackPath, originOf(request))
      callback.searchParams.set('state', parameters.data.state)
      callback.searchParams.set('code', parameters.data.code)
      if (parameters.data.iss) callback.searchParams.set('iss', parameters.data.iss)
      let claims: z.infer<typeof claimsInput>
      try {
        const result = await client.authorizationCodeGrant(challenge.configuration, callback, {
          expectedState: challenge.state, expectedNonce: challenge.nonce,
          pkceCodeVerifier: challenge.verifier, idTokenExpected: true,
        })
        claims = claimsInput.parse(result.claims())
      } catch {
        throw rejected()
      }
      if (claims.iss !== challenge.configuration.serverMetadata().issuer) throw rejected()
      const session = readCookie(request, sessionCookie)
      if (challenge.link) {
        const link = challenge.link
        await inV1Transaction(pool, async db => {
          const actor = await linkAccount(db, link, session, claims.iss, claims.sub)
          await recordAudit(db, humanAudit(actor, request.id), 'account.oidc.link', [actor.id])
        })
      } else {
        const signedIn = await inV1Transaction(pool, db => signIn(db, claims.iss, claims.sub, session))
        options.setSession(reply, signedIn)
      }
      const destination = options.returnToStudio ? (challenge.link ? '/studio/?oidc=linked' : '/studio/') : '/api/v1/auth/state'
      return reply.redirect(destination, 303)
    } catch (error) {
      if (options.returnToStudio && error instanceof V1Problem) return reply.redirect('/studio/?oidc=failed', 303)
      throw error
    } finally { release() }
  })

  app.post('/api/v1/auth/oidc/unlink', { bodyLimit: 4096 }, async (request, reply) => {
    const input = unlinkInput.safeParse(request.body)
    if (!input.success) throw new V1Problem(400, 'INVALID_INPUT', 'Bad Request')
    const { actor, hash } = await reauthenticate(request, input.data.password)
    // Without the link this account could no longer sign in, or the Owner's would turn passwords back on for everyone.
    if (await options.onlyOidc()) throw new V1Problem(409, 'OIDC_REQUIRED', 'Conflict')
    await inV1Transaction(pool, async db => {
      await lockAccount(db, actor.id)
      const current = await currentSession(db, readCookie(request, sessionCookie))
      if (current?.sessionId !== actor.sessionId || await accountPassword(db, actor.id) !== hash) throw rejected()
      await db.query('DELETE FROM haku_v1.oidc_identities WHERE account_id = $1', [actor.id])
      await db.query('DELETE FROM haku_v1.human_sessions WHERE account_id = $1', [actor.id])
      await recordAudit(db, humanAudit(actor, request.id), 'account.oidc.unlink', [actor.id])
    })
    options.clearSession(reply)
    return reply.code(204).send()
  })
}
