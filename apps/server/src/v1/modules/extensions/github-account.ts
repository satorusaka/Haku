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
  z.object({ access_token: z.string().min(1).max(4096) }),
  z.object({ error: z.string().max(64), interval: z.int().positive().max(120).optional() }),
])
const userResponse = z.object({ login: z.string().min(1).max(39) })

/** The three GitHub requests of a device sign-in. Tests pass a fake; the default talks to github.com. */
export type GitHubDeviceTransport = {
  requestCode(clientId: string, signal: AbortSignal): Promise<unknown>
  pollToken(clientId: string, deviceCode: string, signal: AbortSignal): Promise<unknown>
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

const notConfigured = () => new V1Problem(409, 'GITHUB_SIGN_IN_UNAVAILABLE', 'Conflict')
const unreachable = () => new V1Problem(503, 'GITHUB_UNREACHABLE', 'Service Unavailable')

export function createGitHubAccount(pool: Pool, primaryKey: Buffer, clientId?: string, transport: GitHubDeviceTransport = githubDevice) {
  const cipher = githubTokenCipher(primaryKey)
  const flows = new Map<string, Flow>()
  // The opened token, read once and kept until this process changes it. Undefined: not read yet; null: none.
  let cachedToken: string | null | undefined

  async function token() {
    if (cachedToken === undefined) {
      const { rows: [row] } = await pool.query<{ github_token: string | null }>('SELECT github_token FROM haku_v1.household_settings WHERE singleton')
      try { cachedToken = row?.github_token ? cipher.open(row.github_token) : null }
      catch { cachedToken = null }
    }
    return cachedToken ?? undefined
  }

  /** GitHub refused the token: forget it, and remember that so Studio asks to reconnect. */
  async function tokenRejected(rejected: string) {
    if (cachedToken !== rejected) return
    await pool.query(`UPDATE haku_v1.household_settings SET github_token = NULL, github_login = NULL, github_connected_at = NULL,
      github_token_rejected_at = statement_timestamp() WHERE singleton`)
    cachedToken = null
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
      const accessToken = answer.data.access_token
      let user
      try { user = userResponse.safeParse(await transport.user(accessToken, AbortSignal.timeout(10000))) }
      catch { throw unreachable() }
      if (!user.success) throw unreachable()
      const login = user.data.login
      const connectedAt = await inV1Transaction(pool, async db => {
        const { rows: [row] } = await db.query<{ connected_at: Date }>(`
          UPDATE haku_v1.household_settings SET github_token = $1, github_login = $2, github_connected_at = statement_timestamp(),
            github_token_rejected_at = NULL WHERE singleton RETURNING github_connected_at AS connected_at`, [cipher.seal(accessToken), login])
        await recordAudit(db, humanAudit(owner, request.id), 'extension.github.connect', [])
        return row.connected_at
      })
      cachedToken = accessToken
      return { status: 'connected' as const, account: { login, connectedAt: connectedAt.toISOString() } }
    })

    /** Haku forgets the token. Revoking the app's access is on GitHub's side, which Studio links to. */
    app.delete(base, async (request, reply) => {
      const owner = await requireOwner(pool, request)
      await inV1Transaction(pool, async db => {
        await db.query(`UPDATE haku_v1.household_settings SET github_token = NULL, github_login = NULL, github_connected_at = NULL,
          github_token_rejected_at = NULL WHERE singleton`)
        await recordAudit(db, humanAudit(owner, request.id), 'extension.github.disconnect', [])
      })
      cachedToken = null
      return reply.code(204).send()
    })
  }

  return { token, tokenRejected, account, register }
}
