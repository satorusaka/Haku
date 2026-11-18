import { z } from 'zod'
import * as oidc from 'openid-client'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Pool } from 'pg'
import { ApiError, input } from './http.ts'
import { passwordHash, randomToken, sameToken, tokenHash, validPassword } from './secrets.ts'

const ownerCookie = 'haku_owner'
const oidcCookie = 'haku_oidc'
const sessionSeconds = 30 * 24 * 60 * 60
const setupDuration = 30 * 60 * 1000
const oidcDuration = 10 * 60 * 1000
const credentials = z.strictObject({ username: z.string().trim().min(1).max(80), password: z.string().min(12).max(256) })
const attempts = { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }

type Owner = { username: string; password_hash: string; oidc_issuer: string | null; oidc_subject: string | null }
export type OidcSettings = { issuer: string; clientId: string; clientSecret: string }

export function cookieSettings(origin: string) {
  return { path: '/', httpOnly: true, sameSite: 'lax', secure: origin.startsWith('https:') } as const
}

export async function requireOwner(pool: Pool, request: FastifyRequest): Promise<string> {
  const raw = request.cookies[ownerCookie]
  if (raw) {
    const hash = tokenHash(raw)
    if ((await pool.query('SELECT 1 FROM haku_owner_session WHERE token_hash=$1 AND expires_at>now()', [hash])).rowCount) return hash
  }
  throw new ApiError(401, 'OWNER_REQUIRED', 'Sign in to Haku Studio.')
}

export async function ownerRoutes(app: FastifyInstance, pool: Pool, origin: string, settings?: OidcSettings) {
  const cookie = cookieSettings(origin)
  const owner = async () => (await pool.query<Owner>('SELECT * FROM haku_owner WHERE id=1')).rows[0]
  let setup = await owner() ? undefined : { code: randomToken(), expires: Date.now() + setupDuration }

  async function establish(reply: FastifyReply, previous?: string) {
    if (previous) await pool.query('DELETE FROM haku_owner_session WHERE token_hash=$1 OR expires_at<=now()', [tokenHash(previous)])
    else await pool.query('DELETE FROM haku_owner_session WHERE expires_at<=now()')
    const token = randomToken()
    await pool.query('INSERT INTO haku_owner_session(token_hash, expires_at) VALUES($1,$2)', [tokenHash(token), new Date(Date.now() + sessionSeconds * 1000)])
    reply.setCookie(ownerCookie, token, { ...cookie, maxAge: sessionSeconds })
  }

  app.get('/api/v1/studio/auth', async (request) => {
    const current = await owner()
    const authenticated = current ? await requireOwner(pool, request).then(() => true, (error) => {
      if (error instanceof ApiError && error.status === 401) return false
      throw error
    }) : false
    return { authenticated, needsSetup: !current, oidcAvailable: Boolean(settings),
      oidcLinked: Boolean(authenticated && current?.oidc_subject), username: authenticated ? current?.username : null }
  })

  app.post('/api/v1/studio/auth/setup', attempts, async (request, reply) => {
    const { code, username, password } = input(credentials.extend({ code: z.string().min(1).max(128) }), request.body)
    if (!setup || setup.expires <= Date.now() || !sameToken(code, setup.code)) {
      throw new ApiError(403, 'INVALID_SETUP', 'Use the current one-time code from Haku’s server console.')
    }
    const hash = await passwordHash(password)
    const created = await pool.query('INSERT INTO haku_owner(username,password_hash) VALUES($1,$2) ON CONFLICT DO NOTHING', [username, hash])
    setup = undefined
    if (!created.rowCount) throw new ApiError(409, 'OWNER_EXISTS', 'The Haku owner already exists. Sign in to continue.')
    await establish(reply, request.cookies[ownerCookie])
    return reply.code(201).send({ username })
  })

  app.post('/api/v1/studio/auth/sign-in', attempts, async (request, reply) => {
    const { username, password } = input(credentials, request.body)
    const current = await owner()
    if (!current || !(await validPassword(password, current.password_hash)) || username !== current.username) {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Check the username and password.')
    }
    await establish(reply, request.cookies[ownerCookie])
    return { username: current.username }
  })
  app.post('/api/v1/studio/auth/sign-out', async (request, reply) => {
    const token = request.cookies[ownerCookie]
    if (token) await pool.query('DELETE FROM haku_owner_session WHERE token_hash=$1', [tokenHash(token)])
    return reply.clearCookie(ownerCookie, cookie).code(204).send()
  })

  type Attempt = {
    state: string; nonce: string; verifier: string; expires: number; linkSession: string | undefined; config: oidc.Configuration
  }
  const pending = new Map<string, Attempt>()
  const callbackPath = '/api/v1/studio/auth/oidc/callback'
  const oidcCookieOptions = { ...cookie, path: callbackPath }
  app.post('/api/v1/studio/auth/oidc/start', attempts, async (request, reply) => {
    if (!settings) throw new ApiError(404, 'OIDC_DISABLED', 'OIDC is disabled on this installation.')
    const { mode } = input(z.strictObject({ mode: z.enum(['link', 'sign-in']) }), request.body)
    const current = await owner()
    if (!current) throw new ApiError(409, 'SETUP_REQUIRED', 'Create the local owner first.')
    const linkSession = mode === 'link' ? await requireOwner(pool, request) : undefined
    if (mode === 'sign-in' && !current.oidc_subject) throw new ApiError(409, 'OIDC_UNLINKED', 'Link an identity from a signed-in owner session first.')
    for (const [key, attempt] of pending) if (attempt.expires <= Date.now()) pending.delete(key)
    if (pending.size >= 128) throw new ApiError(429, 'TRY_LATER', 'Too many sign-in attempts. Try again shortly.')
    try {
      const config = await oidc.discovery(new URL(settings.issuer), settings.clientId, settings.clientSecret, undefined, {
        execute: [oidc.enableNonRepudiationChecks],
      })
      const verifier = oidc.randomPKCECodeVerifier()
      const challenge = await oidc.calculatePKCECodeChallenge(verifier)
      const state = oidc.randomState()
      const nonce = oidc.randomNonce()
      const key = randomToken()
      const url = oidc.buildAuthorizationUrl(config, {
        redirect_uri: origin + callbackPath, scope: 'openid', state, nonce,
        code_challenge: challenge, code_challenge_method: 'S256', ...(linkSession ? { prompt: 'select_account' } : {}),
      })
      pending.set(tokenHash(key), { state, nonce, verifier, expires: Date.now() + oidcDuration, linkSession, config })
      return reply.setCookie(oidcCookie, key, { ...oidcCookieOptions, maxAge: oidcDuration / 1000 }).send({ url: url.href })
    } catch {
      throw new ApiError(502, 'OIDC_UNREACHABLE', 'The identity provider is unavailable. Local sign-in remains available.')
    }
  })
  app.get(callbackPath, async (request, reply) => {
    const raw = request.cookies[oidcCookie]
    const key = raw ? tokenHash(raw) : ''
    const attempt = pending.get(key)
    pending.delete(key)
    reply.clearCookie(oidcCookie, oidcCookieOptions)
    try {
      if (!attempt || attempt.expires <= Date.now()) throw new Error('Expired flow')
      if (attempt.linkSession && attempt.linkSession !== await requireOwner(pool, request)) throw new Error('Owner session changed')
      const result = await oidc.authorizationCodeGrant(attempt.config, new URL(origin + request.url), {
        expectedState: attempt.state, expectedNonce: attempt.nonce, pkceCodeVerifier: attempt.verifier, idTokenExpected: true,
      })
      const claims = result.claims()
      if (!claims) throw new Error('Missing identity')
      if (attempt.linkSession) {
        const linked = await pool.query(`UPDATE haku_owner SET oidc_issuer=$1, oidc_subject=$2 WHERE id=1
          AND (oidc_subject IS NULL OR (oidc_issuer=$1 AND oidc_subject=$2))
          AND EXISTS (SELECT 1 FROM haku_owner_session WHERE token_hash=$3 AND expires_at>now())`, [claims.iss, claims.sub, attempt.linkSession])
        if (!linked.rowCount) throw new Error('Existing identity or expired owner session')
        return reply.redirect('/studio/?oidc=linked')
      }
      const current = await owner()
      if (current?.oidc_issuer !== claims.iss || current?.oidc_subject !== claims.sub) throw new Error('Unknown identity')
      await establish(reply, request.cookies[ownerCookie])
      return reply.redirect('/studio/')
    } catch {
      return reply.redirect('/studio/?oidc=failed')
    }
  })
  return setup?.code
}
