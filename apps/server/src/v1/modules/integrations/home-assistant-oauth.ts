// Sign in with Home Assistant: Home Assistant's own OAuth 2 sign-in, IndieAuth style. Haku's origin is the client ID,
// the redirect comes back to the same origin, so nothing is registered in Home Assistant. Haku keeps the refresh token
// sealed as the connection's credential and trades it for 30-minute access tokens at the same address only.
import { request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { z } from 'zod'
import { AdapterEndpointError, resolveHomeAssistantHttp } from './adapter-socket.ts'
import type { SocketOptions } from './adapter-socket.ts'

const credentialPrefix = 'haku-ha-oauth.v1:'
const responseLimitBytes = 16 * 1024
const requestDeadlineMs = 8000
/** Home Assistant drops a refresh token unused for 90 days, so a long-lived session renews well before that. */
export const keepAliveMs = 6 * 3600_000
/** An access token is renewed this long before Home Assistant says it expires. */
const renewEarlyMs = 60_000

const oauthCredential = z.strictObject({
  clientId: z.string().min(1).max(512),
  refreshToken: z.string().min(1).max(2048),
})
const tokenResponse = z.object({
  access_token: z.string().min(1).max(4096),
  expires_in: z.number().int().positive().max(86400 * 366),
  refresh_token: z.string().min(1).max(2048).optional(),
  token_type: z.string().max(32).optional(),
})

export type HomeAssistantCredential =
  | { type: 'token'; token: string }
  | { type: 'oauth'; clientId: string; refreshToken: string }

/** Home Assistant refused the sign-in: it was revoked in the user's profile, expired, or the code was wrong. */
export class HomeAssistantSignInRejected extends Error {
  readonly oauthError: string | undefined

  constructor(oauthError?: string) {
    super('Home Assistant rejected the sign-in.')
    this.oauthError = oauthError
  }
}

/** A stored Home Assistant credential: a long-lived access token, or a sign-in's client ID and refresh token. */
export function readHomeAssistantCredential(credential: string): HomeAssistantCredential {
  if (!credential.startsWith(credentialPrefix)) return { type: 'token', token: credential }
  const parsed = oauthCredential.safeParse((() => {
    try { return JSON.parse(credential.slice(credentialPrefix.length)) } catch { return undefined }
  })())
  if (!parsed.success) throw new HomeAssistantSignInRejected()
  return { type: 'oauth', ...parsed.data }
}

export function homeAssistantOAuthCredential(clientId: string, refreshToken: string) {
  return credentialPrefix + JSON.stringify({ clientId, refreshToken })
}

/** Haku's client ID: its own origin, as IndieAuth asks. Home Assistant shows it on the login page and in the profile. */
export const homeAssistantClientId = (origin: string) => new URL('/', origin).href
/** On the client ID's host and port, so Home Assistant accepts it without fetching anything. */
export const homeAssistantRedirectUri = (origin: string) => new URL('/api/v1/integrations/home-assistant/oauth/callback', origin).href

/** The login page the Owner's browser opens, on the address they typed. */
export function homeAssistantAuthorizeUrl(endpoint: string, query: Record<string, string>) {
  const base = URL.parse(endpoint)
  if (!base || !['http:', 'https:'].includes(base.protocol) || base.username || base.password || base.search || base.hash) {
    throw new AdapterEndpointError('invalidEndpoint')
  }
  const url = new URL(base)
  url.pathname = base.pathname.replace(/\/?$/, '/auth/authorize')
  for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value)
  return url.href
}

/** POSTs a form to the Home Assistant at `endpoint`, under the same address policy and pinned lookup as its WebSocket. */
async function postForm(endpoint: string, path: string, form: Record<string, string>, options: SocketOptions, signal?: AbortSignal) {
  const { url, lookup } = await resolveHomeAssistantHttp(endpoint, path, '', options)
  const body = new URLSearchParams(form).toString()
  const send = url.protocol === 'https:' ? httpsRequest : httpRequest
  const deadline = AbortSignal.any([AbortSignal.timeout(requestDeadlineMs), ...signal ? [signal] : []])
  return new Promise<{ status: number; json: unknown }>((resolve, reject) => {
    const req = send(url, {
      method: 'POST', agent: false, lookup, signal: deadline, rejectUnauthorized: true,
      headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded', 'Content-Length': Buffer.byteLength(body) },
    }, response => {
      const status = response.statusCode ?? 0
      if (Number(response.headers['content-length']) > responseLimitBytes) {
        response.destroy()
        reject(new AdapterEndpointError('unreachable'))
        return
      }
      const chunks: Buffer[] = []
      let bytes = 0
      response.on('error', () => reject(new AdapterEndpointError('unreachable')))
      response.on('data', (chunk: Buffer) => {
        bytes += chunk.length
        if (bytes > responseLimitBytes) {
          response.destroy()
          reject(new AdapterEndpointError('unreachable'))
        } else chunks.push(chunk)
      })
      response.on('end', () => {
        let json: unknown
        try { json = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { json = undefined }
        resolve({ status, json })
      })
    })
    req.on('error', () => reject(new AdapterEndpointError('unreachable')))
    req.end(body)
  })
}

function oauthErrorOf(json: unknown) {
  const error = (json as { error?: unknown } | undefined)?.error
  return typeof error === 'string' && /^[\w.-]{1,64}$/.test(error) ? error : undefined
}

/**
 * Asks Home Assistant's token endpoint for tokens. A 400 or 403 means Home Assistant refused the code or refresh
 * token; anything else that isn't a token means it couldn't be reached.
 */
export async function requestHomeAssistantTokens(endpoint: string, form: Record<string, string>, options: SocketOptions = {}, signal?: AbortSignal) {
  const { status, json } = await postForm(endpoint, '/auth/token', form, options, signal)
  if (status === 400 || status === 401 || status === 403) throw new HomeAssistantSignInRejected(oauthErrorOf(json))
  const parsed = tokenResponse.safeParse(json)
  if (status !== 200 || !parsed.success) throw new AdapterEndpointError('unreachable')
  return { accessToken: parsed.data.access_token, expiresIn: parsed.data.expires_in, refreshToken: parsed.data.refresh_token }
}

/** Ends a sign-in in Home Assistant, so it leaves the user's profile. Best effort: a failure leaves it for the user to revoke. */
export async function revokeHomeAssistantSignIn(endpoint: string, credential: string, options: SocketOptions = {}) {
  let parsed
  try { parsed = readHomeAssistantCredential(credential) } catch { return }
  if (parsed.type !== 'oauth') return
  await postForm(endpoint, '/auth/revoke', { token: parsed.refreshToken }, options).catch(() => undefined)
}

/**
 * Access tokens for a connection. A long-lived token is used as it is. A sign-in's refresh token is traded for an
 * access token when the last one is about to expire, only ever at the connection's own address.
 */
export function homeAssistantAccessTokens(endpoint: string, credential: string, options: SocketOptions = {}) {
  const stored = readHomeAssistantCredential(credential)
  let cached: { token: string; renewAt: number } | undefined
  let renewing: Promise<string> | undefined
  return {
    signIn: stored.type === 'oauth',
    /** A usable access token, renewed first when `force` or when it's about to expire. */
    current(signal?: AbortSignal, force = false): Promise<string> {
      if (stored.type === 'token') return Promise.resolve(stored.token)
      if (!force && cached && cached.renewAt > Date.now()) return Promise.resolve(cached.token)
      renewing ??= requestHomeAssistantTokens(endpoint, {
        grant_type: 'refresh_token', refresh_token: stored.refreshToken, client_id: stored.clientId,
      }, options, signal).then(tokens => {
        cached = { token: tokens.accessToken, renewAt: Date.now() + Math.max(tokens.expiresIn * 1000 - renewEarlyMs, 30_000) }
        return tokens.accessToken
      }).finally(() => { renewing = undefined })
      return renewing
    },
  }
}
