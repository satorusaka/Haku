import { randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { V1Problem } from '../../problem.ts'
import { requireOwner } from '../identity/http.ts'
import { githubTokenCipher } from '../integrations/credentials.ts'
import { humanAudit, recordAudit } from '../operations/audit.ts'
import { inV1Transaction } from '../../database.ts'

/**
 * An optional GitHub account the Owner connects in Studio (HAK-375), as HACS does: GitHub's OAuth device flow shows a
 * short code to enter at github.com/login/device, with no client secret and no scopes, since Haku reads only public
 * repositories. Its token raises Haku's GitHub API reads from 60 an hour for the whole network to the account's own
 * limit. It is sealed with the server's key, sent only to api.github.com, never logged and never returned to clients.
 *
 * GitHub's tokens last eight hours unless the app opted out, and come with a refresh token that renews them (HAK-826).
 * A token from the device flow is renewed without a client secret.
 */

/** The GitHub app `HAKU_GITHUB_CLIENT_ID` names: Haku's own when it's empty, and none when it's `off`. A client ID is public. */
export function gitHubClientId(setting = '') {
  const value = setting.trim()
  return value.toLowerCase() === 'off' ? undefined : value || 'Ov23liQvaCIVT677HPcT'
}

const deviceCodeResponse = z.object({
  device_code: z.string().min(1).max(256), user_code: z.string().min(1).max(32), verification_uri: z.url(),
  expires_in: z.int().positive().max(3600), interval: z.int().positive().max(60).optional(),
})
const tokenResponse = z.union([
  z.object({
    access_token: z.string().min(1).max(4096), refresh_token: z.string().min(1).max(4096).optional(), expires_in: z.int().positive().optional(),
  }),
  z.object({ error: z.string().max(64), interval: z.int().positive().max(120).optional() }),
])
const userResponse = z.object({ login: z.string().min(1).max(39) })

/** The GitHub requests of a device sign-in and its renewal. Tests pass a fake; the default talks to github.com. */
export type GitHubDeviceTransport = {
  requestCode(clientId: string, signal: AbortSignal): Promise<unknown>
  pollToken(clientId: string, deviceCode: string, signal: AbortSignal): Promise<unknown>
  refresh(clientId: string, refreshToken: string, signal: AbortSignal): Promise<unknown>
  user(token: string, signal: AbortSignal): Promise<unknown>
}

async function readJson(response: Response) {
  const text = await response.text()
  if (text.length > 16 * 1024) throw new Error('GitHub answered with too much.')
  return JSON.parse(text) as unknown
}

const form = (body: Record<string, string>) => ({
  method: 'POST', body: new URLSearchParams(body),
  headers: { Accept: 'application/json', 'User-Agent': 'Haku-Extensions', 'Content-Type': 'application/x-www-form-urlencoded' },
})

export const githubDevice: GitHubDeviceTransport = {
  requestCode: async (clientId, signal) =>
    readJson(await fetch('https://github.com/login/device/code', { ...form({ client_id: clientId, scope: '' }), signal })),
  pollToken: async (clientId, deviceCode, signal) => readJson(await fetch('https://github.com/login/oauth/access_token', {
    ...form({ client_id: clientId, device_code: deviceCode, grant_type: 'urn:ietf:params:oauth:grant-type:device_code' }), signal,
  })),
  refresh: async (clientId, refreshToken, signal) => readJson(await fetch('https://github.com/login/oauth/access_token', {
    ...form({ client_id: clientId, grant_type: 'refresh_token', refresh_token: refreshToken }), signal,
  })),
  async user(token, signal) {
    const response = await fetch('https://api.github.com/user', {
      signal, headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Haku-Extensions', Authorization: 'Bearer ' + token },
    })
    if (!response.ok) throw new Error('GitHub refused the new token.')
    return readJson(response)
  },
}

type Flow = { deviceCode: string; expiresAt: number; interval: number; nextPollAt: number }
const maxFlows = 4

/** An opened token. `sealedRefresh` is as stored, so a renewal can tell whether the account changed meanwhile. */
type Token = { value: string; expiresAt?: number; sealedRefresh?: string }
/** A token is renewed this long before it runs out. */
const renewBefore = 5 * 60 * 1000
/** After GitHub didn't answer a renewal, how long until the next try. */
const renewRetryAfter = 60 * 1000
/** GitHub refusing a token this new means something other than it having run out. */
const newFor = 60 * 1000
/** Answers to a renewal that won't change by asking again: the refresh token ran out or was revoked, or the app is another one. */
const renewalRefused = new Set(['bad_refresh_token', 'incorrect_client_credentials', 'unauthorized_client'])

const notConfigured = () => new V1Problem(409, 'GITHUB_SIGN_IN_UNAVAILABLE', 'Conflict')
const unreachable = () => new V1Problem(503, 'GITHUB_UNREACHABLE', 'Service Unavailable')

export function createGitHubAccount(pool: Pool, primaryKey: Buffer, clientId?: string, transport: GitHubDeviceTransport = githubDevice) {
  const cipher = githubTokenCipher(primaryKey)
  const flows = new Map<string, Flow>()
  // The opened token, read once and kept until this process changes it. Undefined: not read yet; null: none.
  let cached: Token | null | undefined
  let receivedAt = 0
  let renewing: Promise<void> | undefined
  let nextRenewal = 0

  async function current() {
    if (cached === undefined) {
      const { rows: [row] } = await pool.query<{ github_token: string | null; github_refresh_token: string | null; github_token_expires_at: Date | null }>(
        'SELECT github_token, github_refresh_token, github_token_expires_at FROM haku_v1.household_settings WHERE singleton')
      try {
        cached ??= row?.github_token
          ? { value: cipher.open(row.github_token), expiresAt: row.github_token_expires_at?.getTime(), sealedRefresh: row.github_refresh_token ?? undefined }
          : null
      } catch { cached = null }
    }
    return cached
  }

  /** What GitHub issued, as it is kept and as it is stored. */
  function received(issued: { access_token: string; refresh_token?: string; expires_in?: number }): Token {
    return {
      value: issued.access_token, expiresAt: issued.expires_in && Date.now() + issued.expires_in * 1000,
      sealedRefresh: issued.refresh_token && cipher.seal(issued.refresh_token, 'refresh'),
    }
  }
  const stored = (token: Token) => [cipher.seal(token.value), token.sealedRefresh ?? null, token.expiresAt ? new Date(token.expiresAt) : null]

  /** Forget a token that can't be used or renewed any more, and remember that so Studio asks to reconnect. */
  async function forget(token: Token) {
    if (cached !== token) return
    await pool.query(`UPDATE haku_v1.household_settings SET github_token = NULL, github_refresh_token = NULL, github_token_expires_at = NULL,
      github_login = NULL, github_connected_at = NULL, github_token_rejected_at = statement_timestamp() WHERE singleton`)
    cached = null
  }

  /**
   * Swaps the refresh token for a new pair. The earlier pair stops working at once, so only one renewal runs at a time.
   * When GitHub doesn't answer, everything stays as it was for a later try.
   */
  function renew(token: Token) {
    if (!renewing && Date.now() < nextRenewal) return Promise.resolve()
    return renewing ??= (async () => {
      if (cached !== token || !token.sealedRefresh || !clientId) return
      let refreshToken
      try { refreshToken = cipher.open(token.sealedRefresh, 'refresh') }
      catch { return forget(token) }
      let answer
      try { answer = tokenResponse.safeParse(await transport.refresh(clientId, refreshToken, AbortSignal.timeout(10000))) }
      catch { /* GitHub didn't answer. */ }
      if (answer?.success && 'error' in answer.data && renewalRefused.has(answer.data.error)) return forget(token)
      if (!answer?.success || 'error' in answer.data) {
        nextRenewal = Date.now() + renewRetryAfter
        return
      }
      const renewed = received(answer.data)
      // The Owner may have disconnected or connected another account meanwhile, which this must not undo.
      const { rowCount } = await pool.query(`UPDATE haku_v1.household_settings SET github_token = $1, github_refresh_token = $2, github_token_expires_at = $3
        WHERE singleton AND github_refresh_token = $4`, [...stored(renewed), token.sealedRefresh])
      if (rowCount && cached === token) {
        cached = renewed
        receivedAt = Date.now()
      }
    })().finally(() => { renewing = undefined })
  }

  /** The token to read GitHub with, renewed first when it's about to run out. None when it ran out and can't be renewed now. */
  async function token() {
    const known = await current()
    if (known?.expiresAt && Date.now() >= known.expiresAt - renewBefore && known.sealedRefresh) await renew(known)
    return cached && (!cached.expiresAt || Date.now() < cached.expiresAt) ? cached.value : undefined
  }

  /** GitHub refused the token. Answers with the one that replaces it, if any; an account that can't be renewed is forgotten. */
  async function tokenRejected(rejected: string) {
    const known = cached
    if (known?.value === rejected) {
      if (known.sealedRefresh && clientId && Date.now() >= receivedAt + newFor) await renew(known)
      else await forget(known)
    }
    return cached && cached.value !== rejected ? cached.value : undefined
  }

  async function account() {
    const { rows: [row] } = await pool.query<{ login: string | null; connected_at: Date | null; rejected: boolean }>(`
      SELECT github_login AS login, github_connected_at AS connected_at, github_token_rejected_at IS NOT NULL AS rejected
      FROM haku_v1.household_settings WHERE singleton`)
    return {
      configured: Boolean(clientId),
      account: row?.login && row.connected_at ? { login: row.login, connectedAt: row.connected_at.toISOString() } : null,
      rejected: Boolean(row?.rejected && !row.login),
    }
  }

  function prune(now = Date.now()) {
    for (const [id, flow] of flows) if (now >= flow.expiresAt) flows.delete(id)
  }

  function register(app: FastifyInstance, base: string) {
    app.get(base, async request => {
      await requireOwner(pool, request)
      return account()
    })

    app.post(base + '/device', async (request, reply) => {
      await requireOwner(pool, request)
      if (!clientId) throw notConfigured()
      prune()
      if (flows.size >= maxFlows) throw new V1Problem(429, 'TRY_LATER', 'Too Many Requests', 60)
      let answer
      try { answer = await transport.requestCode(clientId, AbortSignal.timeout(10000)) }
      catch { throw unreachable() }
      const started = deviceCodeResponse.safeParse(answer)
      if (!started.success) {
        // GitHub refuses the app itself: device flow not enabled on it, or a client id it doesn't know.
        const refused = z.object({ error: z.enum(['device_flow_disabled', 'incorrect_client_credentials', 'unauthorized_client']) }).safeParse(answer)
        if (refused.success) throw new V1Problem(409, 'GITHUB_APP_REFUSED', 'Conflict')
        throw unreachable()
      }
      const flowId = randomUUID()
      const interval = started.data.interval ?? 5
      const expiresAt = Date.now() + started.data.expires_in * 1000
      flows.set(flowId, { deviceCode: started.data.device_code, expiresAt, interval, nextPollAt: Date.now() + interval * 1000 })
      return reply.code(201).send({
        flowId, userCode: started.data.user_code, verificationUri: started.data.verification_uri, expiresAt: new Date(expiresAt).toISOString(), interval,
      })
    })

    /** Asks GitHub whether the code was approved, at most as often as GitHub allows; Studio calls this every `interval`. */
    app.post(base + '/device/:flowId', async request => {
      const owner = await requireOwner(pool, request)
      if (!clientId) throw notConfigured()
      const { flowId } = request.params as { flowId: string }
      prune()
      const flow = flows.get(flowId)
      if (!flow) return { status: 'expired' as const }
      if (Date.now() < flow.nextPollAt) return { status: 'pending' as const, interval: flow.interval }
      let answer
      try { answer = tokenResponse.safeParse(await transport.pollToken(clientId, flow.deviceCode, AbortSignal.timeout(10000))) }
      catch { throw unreachable() }
      if (!answer.success) throw unreachable()
      if ('error' in answer.data) {
        const { error, interval } = answer.data
        if (error === 'authorization_pending' || error === 'slow_down') {
          if (error === 'slow_down') flow.interval = Math.min(60, interval ?? flow.interval + 5)
          flow.nextPollAt = Date.now() + flow.interval * 1000
          return { status: 'pending' as const, interval: flow.interval }
        }
        flows.delete(flowId)
        return { status: error === 'access_denied' ? 'denied' as const : 'expired' as const }
      }
      flows.delete(flowId)
      const issued = received(answer.data)
      let user
      try { user = userResponse.safeParse(await transport.user(issued.value, AbortSignal.timeout(10000))) }
      catch { throw unreachable() }
      if (!user.success) throw unreachable()
      const login = user.data.login
      const connectedAt = await inV1Transaction(pool, async db => {
        const { rows: [row] } = await db.query<{ connected_at: Date }>(`
          UPDATE haku_v1.household_settings SET github_token = $1, github_refresh_token = $2, github_token_expires_at = $3, github_login = $4,
            github_connected_at = statement_timestamp(), github_token_rejected_at = NULL WHERE singleton RETURNING github_connected_at AS connected_at`, [...stored(issued), login])
        await recordAudit(db, humanAudit(owner, request.id), 'extension.github.connect', [])
        return row.connected_at
      })
      cached = issued
      receivedAt = Date.now()
      nextRenewal = 0
      return { status: 'connected' as const, account: { login, connectedAt: connectedAt.toISOString() } }
    })

    /** Haku forgets the token. Revoking the app's access is on GitHub's side, which Studio links to. */
    app.delete(base, async (request, reply) => {
      const owner = await requireOwner(pool, request)
      await inV1Transaction(pool, async db => {
        await db.query(`UPDATE haku_v1.household_settings SET github_token = NULL, github_refresh_token = NULL, github_token_expires_at = NULL,
          github_login = NULL, github_connected_at = NULL, github_token_rejected_at = NULL WHERE singleton`)
        await recordAudit(db, humanAudit(owner, request.id), 'extension.github.disconnect', [])
      })
      cached = null
      return reply.code(204).send()
    })
  }

  return { token, tokenRejected, account, register }
}
