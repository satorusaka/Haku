// The request checker for runtime modules (ADR-041, HAK-206). Every request a module makes comes here as a message.
// Secret values, cookies, DNS and sockets stay in the server; the module only ever sees responses.
import { createHash } from 'node:crypto'
import { request as httpRequest } from 'node:http'
import type { IncomingMessage, RequestOptions } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { createDevices, Refused } from './devices.ts'
import type { Destination, DeviceOptions } from './devices.ts'
import { connectionSettingType, readAddressAccounts, readAddresses, runtimeOAuthHakuAddress } from '@haku/contracts'
import type { PhotoImage, V1SavedAddressAccount } from '@haku/contracts'
import type { RunnerLimits } from './protocol.ts'
import { createTurns } from './turns.ts'

const headerName = /^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,64}$/
const handled = /^(host|cookie|connection|content-length|transfer-encoding|upgrade|proxy-.*|keep-alive|te|trailer)$/i
const methods = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'])

export { Refused }

export type BrokerResponse = { status: number; headers: Record<string, string>; body: string }
/** A sign-in to a CalDAV server (HAK-557). It never enters the sandbox. */
export type SignIn = { username: string; password: string }
export type RawResponse = { status: number; headers: Record<string, string>; body: Buffer }
/** A connection's OAuth tokens (HAK-212). Kept sealed in the database; the module never sees them. */
export type OAuthState = {
  refreshToken: string; accessToken?: string; expiresAt?: number; scope?: string; signedInAt: string
  /** The client ID it was made with, when that is Haku's address, which may change since. */
  clientId?: string
  /** Why the provider ended it, once it did. The tokens are gone, and the Owner has to sign in again (HAK-565). */
  ended?: string
}
export type BrokerOptions = DeviceOptions & {
  nonce: string
  limits: RunnerLimits
  /** The connection's sign-in, and where to save tokens the provider rotates or revokes. */
  oauth?: { state: OAuthState | null; save: (state: OAuthState | null) => Promise<void> }
  /** Haku's own address, the client ID of a sign-in that asks for it. Only needed to sign in, not to renew. */
  hakuAddress?: string
  /** Told once the provider ended the sign-in. */
  onSignInEnded?: (problem: string) => void
  /**
   * When each account's server last refused its password, by setting and id: `calendars.a1b2c3` (HAK-557). The caller keeps
   * it, so a module that restarts doesn't try a wrong password again at once, which could lock the account.
   */
  refusedAccounts?: Map<string, number>
  onAccounts?: () => void
  /** Tests only: the clock the rate budget and access tokens follow. */
  now?: () => number
  /** Tests only: answers a request that passed every check, with secrets filled in, instead of the network, unless it gives no answer. */
  respond?: (request: { url: string; method: string; headers: Record<string, string>; body?: string }) => Promise<RawResponse | undefined>
}

/** The links in a connection's `addresses` settings, by setting and id: `calendars.a1b2c3` (HAK-554). */
export function savedAddresses(runtime: DeviceOptions['runtime'], values: Record<string, string>) {
  return new Map(runtime.settings.filter(setting => connectionSettingType(setting) === 'addresses')
    .flatMap(({ key }) => readAddresses(values[key] ?? '[]').map(({ id, url }) => [`${key}.${id}`, new URL(url)] as const)))
}
/** The accounts those links are on, by setting and id. */
function savedAccounts(runtime: DeviceOptions['runtime'], values: Record<string, string>) {
  return new Map(runtime.settings.filter(setting => connectionSettingType(setting) === 'addresses').flatMap(({ key }) => {
    const accounts = new Map(readAddressAccounts(values[key] ?? '[]').map(account => [account.id, account]))
    return readAddresses(values[key] ?? '[]').flatMap(({ id, account }): [string, { key: string; account?: V1SavedAddressAccount }][] =>
      account === undefined ? [] : [[`${key}.${id}`, { key: `${key}.${account}`, account: accounts.get(account) }]])
  }))
}
/** The passwords and links in a connection's `addresses` settings, which must never be repeated. */
export const addressesSecrets = (runtime: DeviceOptions['runtime'], values: Record<string, string>) => [
  ...addressSecrets(savedAddresses(runtime, values).values()),
  ...runtime.settings.flatMap(setting => connectionSettingType(setting) === 'addresses' ? readAddressAccounts(values[setting.key] ?? '[]').map(({ password }) => password) : []),
]
/** What of a link must never be repeated: all of it, and the part after the host, which holds the secret. */
const addressSecrets = (addresses: Iterable<URL>) => [...addresses].flatMap(({ href, pathname, search }) => {
  const rest = pathname + search
  if (rest.length <= 4) return [href]
  try { return [href, rest, decodeURI(rest)] } catch { return [href, rest] }
})

/** How many times Haku follows a link the Owner saved, or a picture, to where it has moved (HAK-614). */
const redirectsMax = 5
/** Where an answer to `url` says to go instead. */
function movedTo(url: URL, { status, headers }: RawResponse) {
  return [301, 302, 303, 307, 308].includes(status) && headers.location ? URL.parse(headers.location, url) : null
}

/** How long after a refused password Haku waits before it tries it again. */
const refusedMs = 15 * 60_000

/** Haku refreshes an access token this long before the provider says it expires. */
const refreshEarlyMs = 60_000
/** Plex's token has no end, so nothing depends on plex.tv until the Owner's own server refuses it. */
const plexLasts = Number.MAX_SAFE_INTEGER

export function createBroker(options: BrokerOptions) {
  const { runtime, values, nonce, limits } = options
  const clock = options.now ?? Date.now
  const devices = createDevices(options)
  const secrets = new Map<string, { value: string | undefined; sendTo: Set<string> }>(runtime.settings.filter(setting => setting.secret)
    .map(setting => [setting.key, { value: values[setting.key], sendTo: new Set(setting.sendTo) }]))
  const addresses = savedAddresses(runtime, values)
  const accountOf = savedAccounts(runtime, values)
  const refusedAccounts = options.refusedAccounts ?? new Map<string, number>()
  const hidden = addressesSecrets(runtime, values)
  const wholeAddress = new RegExp(`^\\u2063haku-secret:${nonce}:([a-z][A-Za-z0-9]{0,31})\\.([a-z0-9]{1,16})\\u2063$`)
  const handle = new RegExp(`\\u2063haku-secret:${nonce}:([a-z][A-Za-z0-9]{0,31})\\u2063`, 'g')
  const encodedHandle = new RegExp(`%E2%81%A3haku-secret(?::|%3A)${nonce}(?::|%3A)([a-z][A-Za-z0-9]{0,31})%E2%81%A3`, 'gi')
  const signIn = runtime.oauth
  let oauthState = options.oauth?.state?.ended === undefined ? options.oauth?.state ?? null : null
  let refreshing: Promise<string> | null = null
  /** Why the sign-in stopped working, for the status page: the provider revoked it, say. */
  let oauthProblem: string | null = options.oauth?.state?.ended ?? null
  if (signIn) secrets.set('oauth', { value: undefined, sendTo: new Set(signIn.sendTo) })
  const oauthHandle = new RegExp(`(\\u2063|%E2%81%A3)haku-secret(:|%3A)${nonce}(:|%3A)oauth(\\u2063|%E2%81%A3)`, 'i')
  const jar = new Map<string, Map<string, string>>()
  /** A module's requests over the limit wait for their turn (HAK-622), though not past the end of the call that made them. */
  const turns = createTurns(limits.inFlight, limits.wallMs)
  /** Stands in for the nonce in a handle Haku keeps: the nonce changes with every run. */
  const savedNonce = 'saved'
  const savedHandle = new RegExp(`(haku-secret(?::|%3A))${savedNonce}(?=:|%3A)`, 'gi')
  let tokens = limits.burst
  let refilled = clock()
  const stats = { requests: 0, refused: 0, bytesIn: 0, refusedBy: Object.create(null) as Record<string, number> }

  /** The saved link a request's URL stands for, when it is one. */
  function addressAt(url: string) {
    const [, key, id] = wholeAddress.exec(url) ?? []
    return key === undefined ? undefined : addresses.get(`${key}.${id}`)
  }

  /** Puts secret values in place of handles, refusing any handle this destination may not receive. */
  function substitute(text: string, destination: string, encode = (value: string) => value) {
    const out = text.replace(handle, (_match, key: string) => {
      const secret = secrets.get(key)
      if (secret?.value === undefined) {
        throw new Refused(key === 'oauth' && signIn ? `Not signed in to ${signIn.provider}: the Owner signs in on the connection's page.` : `There is no secret setting "${key}".`)
      }
      if (!secret.sendTo.has(destination)) throw new Refused(`The "${key}" setting can't be sent to ${destination}.`)
      return encode(secret.value)
    })
    if (/⁣haku-secret/i.test(out) || /%E2%81%A3haku-secret/i.test(out)) throw new Refused('The request has a malformed secret handle.')
    return out
  }

  /** Percent-encoded text, a URL or a form, encodes the handle's separator too: decodes the handle, then encodes the value. */
  const substituteEncoded = (text: string, destination: string) =>
    substitute(text.replace(encodedHandle, (_match, key: string) => `\u2063haku-secret:${nonce}:${key}\u2063`), destination, encodeURIComponent)

  /** Encodes a value the way the body's type needs, so a password with `&` or `"` arrives as the Owner typed it. */
  function substituteBody(body: string, type: string, destination: string) {
    if (/^\s*application\/x-www-form-urlencoded\b/i.test(type)) return substituteEncoded(body, destination)
    if (/^\s*application\/([\w.+-]+\+)?json\b/i.test(type)) return substitute(body, destination, value => JSON.stringify(value).slice(1, -1))
    return substitute(body, destination)
  }

  /** Takes one request from the module's rate budget, shared by requests and connections. */
  function take() {
    const now = clock()
    tokens = Math.min(limits.burst, tokens + ((now - refilled) / 60_000) * limits.perMinute)
    refilled = now
    if (tokens < 1) throw new Refused('Too many requests: the extension is over its rate limit.')
    tokens -= 1
  }

  /** An image, or an answer that doesn't say what it is (HAK-537): whoever shows it decodes it first. */
  const maybeImage = /^(image\/.*|application\/octet-stream.*|)$/i
  async function fetchImage(raw: string, signal: AbortSignal, maxBytes: number, request = () => requestFor(raw, true, maxBytes)) {
    if (signal.aborted) return undefined
    try {
      const response = await request()
      return response.status === 200 && maybeImage.test(response.headers['content-type'] ?? '') ? response.body : undefined
    } catch (error) {
      if (error instanceof Refused) refuse(raw)
      return undefined
    }
  }

  /** A picture on a website the module didn't name, with `runtime.pictures` (HAK-614). It gets nothing but the request: no headers, cookies or secrets. */
  async function websitePicture(start: URL) {
    if (new RegExp(encodedHandle.source, 'i').test(start.href)) throw new Refused(`${start.hostname} isn't where that setting may go.`)
    stats.requests++
    let url = start
    for (let hop = 0; ; hop++) {
      const response = await send(url, await devices.checkPublic(url), 'GET', url.pathname + url.search, { accept: 'image/*' }, undefined, limits.pictureBytes, false)
      const next = hop < redirectsMax && movedTo(url, response)
      if (!next) return response
      url = next
    }
  }

  /**
   * Asks for a saved link, and follows it to where the service has moved it (HAK-614). A public link may lead to any
   * public website over https, and one on the Owner's network only stays at its host.
   */
  async function followed(start: URL, setting: string, ask: (url: URL, to: Destination) => Promise<RawResponse>, follow: boolean) {
    let url = start
    let to = await devices.checkAddress(url, setting)
    const own = to.trustable
    for (let hop = 0; ; hop++) {
      const response = await ask(url, to)
      const next = follow && hop < redirectsMax && movedTo(url, response)
      if (!next) return response
      if (own && next.hostname !== start.hostname) throw new Refused('The address leads to another host.')
      if (!['http:', 'https:'].includes(next.protocol)) throw new Refused(`Protocol ${next.protocol} is not allowed.`)
      to = own ? await devices.checkAddress(next, setting) : await devices.checkPublic(next)
      url = next
    }
  }

  async function fetchFor(raw: string): Promise<BrokerResponse> {
    const response = await requestFor(raw)
    return { ...response, body: response.body.toString('utf8') }
  }

  /** Photos are fetched a few at once, apart from the module's own requests, so a grid of thumbnails doesn't hold those up. */
  const photoTurns = createTurns(limits.photosInFlight)

  async function requestFor(raw: string, photo = false, maxBytes = limits.responseBytes): Promise<RawResponse> {
    const request = JSON.parse(raw) as { url?: unknown; method?: unknown; headers?: unknown; body?: unknown }
    stats.requests++
    const given = typeof request.url === 'string' ? request.url : ''
    const saved = wholeAddress.exec(given)
    const url = saved ? addressAt(given) ?? null : URL.parse(given)
    if (saved && !url) throw new Refused(`There is no address "${saved[2]}" in ${saved[1]}.`)
    if (saved && accountOf.has(`${saved[1]}.${saved[2]}`)) throw new Refused('Read this calendar with ctx.readCalendar.')
    if (!url && /haku-secret/.test(given)) throw new Refused('Use ctx.address as the whole address, with nothing added.')
    if (!url) throw new Refused('Not a URL.')
    if (!['http:', 'https:'].includes(url.protocol)) throw new Refused(`Protocol ${url.protocol} is not allowed.`)
    const method = String(request.method ?? 'GET').toUpperCase()
    if (!methods.has(method)) throw new Refused(`Method ${method} is not allowed.`)
    // Haku asks for photos and pictures, not the module, as a grid scrolls or a display plays. Their turns pace them (HAK-558).
    if (!photo) take()
    const answer = async () => {
      const to = saved ? undefined : await devices.check(url)
      if (carriesSignIn(raw)) await useSignIn()
      const destination = to?.destination ?? `address:${saved![1]}`
      const path = saved ? url.pathname + url.search : substituteEncoded(url.pathname + url.search, destination)
      const headers: Record<string, string> = {}
      const sent = request.headers && typeof request.headers === 'object' ? request.headers as Record<string, unknown> : {}
      for (const [name, value] of Object.entries(sent)) {
        if (!headerName.test(name)) throw new Refused(`Header ${name.slice(0, 64)} is not allowed.`)
        if (handled.test(name)) continue
        const text = substitute(String(value), destination)
        if (/[\r\n\0]/.test(text)) throw new Refused(`Header ${name} has a line break.`)
        headers[name] = text
      }
      const type = Object.entries(headers).find(([name]) => name.toLowerCase() === 'content-type')?.[1] ?? ''
      const body = typeof request.body === 'string' ? substituteBody(request.body, type, destination) : undefined
      const ask = (at: URL, to: Destination, path = at.pathname + at.search) => {
        const cookies = jar.get(at.origin)
        const cookie: Record<string, string> = cookies?.size ? { cookie: [...cookies].map(([key, value]) => `${key}=${value}`).join('; ') } : {}
        return send(at, to, method, path, { ...headers, ...cookie }, body, maxBytes)
      }
      return to ? await ask(url, to, path) : await followed(url, saved![1]!, ask, method === 'GET' || method === 'HEAD')
    }
    return photo ? answer() : turns.run(answer)
  }

  /** A request to a CalDAV server, for Haku itself: the module only gets what `ctx.readCalendar` makes of it. */
  async function dav(url: URL, setting: string, { method, depth, body }: { method: 'PROPFIND' | 'REPORT'; depth: 0 | 1; body: string }, signIn?: SignIn) {
    stats.requests++
    take()
    const to = await devices.checkAddress(url, setting)
    return send(url, to, method, url.pathname + url.search, {
      depth: String(depth), 'content-type': 'application/xml; charset=utf-8', accept: 'application/xml, text/xml',
      ...signIn ? { authorization: `Basic ${Buffer.from(`${signIn.username}:${signIn.password}`).toString('base64')}` } : {},
    }, body, limits.calendarBytes)
  }

  /** The calendar a handle stands for when it is on an account, and how to ask it for events. */
  function accountCalendar(given: unknown) {
    const [, setting, id] = wholeAddress.exec(String(given)) ?? []
    const at = accountOf.get(`${setting}.${id}`)
    const url = addresses.get(`${setting}.${id}`)
    if (!at || !url) return undefined
    return {
      async report(body: string): Promise<RawResponse> {
        if (!at.account) throw new Refused('This calendar’s account is gone.')
        const since = refusedAccounts.get(at.key)
        if (since !== undefined && clock() - since < refusedMs) return { status: 401, headers: {}, body: Buffer.alloc(0) }
        const response = await dav(url, setting!, { method: 'REPORT', depth: 1, body }, at.account)
        const refused = response.status === 401
        if (refused) refusedAccounts.set(at.key, clock())
        else refusedAccounts.delete(at.key)
        if (refused !== (since !== undefined)) options.onAccounts?.()
        return response
      },
    }
  }

  async function send(url: URL, to: Destination, method: string, path: string, headers: Record<string, string>, body?: string, maxBytes = limits.responseBytes, keepCookies = true): Promise<RawResponse> {
    const secure = url.protocol === 'https:'
    const response = await options.respond?.({ url: url.origin + path, method, headers, body })
    if (response) {
      if (response.body.length > maxBytes) throw new Refused(`The response from ${url.host} is over ${maxBytes} bytes.`)
      stats.bytesIn += response.body.length
      return response
    }
    // The socket goes to the checked address, and for TLS the certificate is verified before the request is written.
    const socket = await devices.open(to, secure, limits.requestMs)
    return new Promise<RawResponse>((resolve, reject) => {
      const requestOptions: RequestOptions = {
        // No agent: with createConnection, Node uses this socket and does no lookup of its own.
        createConnection: () => socket,
        hostname: to.hostname, port: to.port, method, path,
        headers: { ...headers, host: url.host, ...(body !== undefined ? { 'content-length': String(Buffer.byteLength(body)) } : {}) },
        timeout: limits.requestMs,
      }
      const req = (secure ? httpsRequest : httpRequest)(requestOptions, (res: IncomingMessage) => {
        const chunks: Buffer[] = []
        let size = 0
        res.on('data', (chunk: Buffer) => {
          size += chunk.length
          if (size > maxBytes) {
            res.destroy()
            reject(new Refused(`The response from ${url.host} is over ${maxBytes} bytes.`))
          } else chunks.push(chunk)
        })
        res.on('error', () => reject(new Error(`${url.host} closed the connection.`)))
        res.on('end', () => {
          stats.bytesIn += size
          for (const line of keepCookies ? res.headers['set-cookie'] ?? [] : []) {
            const [pair] = line.split(';')
            const at = pair.indexOf('=')
            if (at <= 0) continue
            if (!jar.has(url.origin)) jar.set(url.origin, new Map())
            const cookies = jar.get(url.origin)!
            if (cookies.size < 32) cookies.set(pair.slice(0, at).trim(), pair.slice(at + 1).trim())
          }
          const responseHeaders: Record<string, string> = {}
          for (const [name, value] of Object.entries(res.headers)) if (name !== 'set-cookie' && value !== undefined) responseHeaders[name] = String(value)
          resolve({ status: res.statusCode ?? 0, headers: responseHeaders, body: Buffer.concat(chunks) })
        })
      })
      req.on('timeout', () => req.destroy(new Refused(`No answer from ${url.host} within ${limits.requestMs / 1000} seconds.`)))
      req.on('error', (error: NodeJS.ErrnoException) => reject(error instanceof Refused ? error : new Error(`${url.host}: ${error.code ?? 'connection failed'}`)))
      if (body !== undefined) req.write(body)
      req.end()
    })
  }

  /** Whether text the module sends has the sign-in's handle, so it needs a current token (`useSignIn`) first. */
  const carriesSignIn = (...texts: unknown[]) => Boolean(signIn) && texts.some(text => typeof text === 'string' && oauthHandle.test(text))
  async function useSignIn() { secrets.get('oauth')!.value = await accessToken() }

  /** One of the provider's sign-in URLs: as declared, or the declared path on the address the Owner typed. */
  function signInUrl(at: string) {
    if (!signIn!.address) return new URL(at)
    const typed = (values[signIn!.address] ?? '').trim()
    const { protocols } = runtime.local.find(entry => entry.setting === signIn!.address)!
    const url = typed ? URL.parse(typed.includes('://') ? typed : `${protocols.find(protocol => protocol === 'http' || protocol === 'https')}://${typed}`) : null
    if (!url) throw new Refused(`Enter the address of ${signIn!.provider} in the connection's settings.`)
    if (url.protocol === 'ws:' || url.protocol === 'wss:') url.protocol = url.protocol === 'ws:' ? 'http:' : 'https:'
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Refused(`The address of ${signIn!.provider} needs http or https.`)
    url.pathname = url.pathname.replace(/\/+$/, '') + at
    url.search = url.hash = ''
    return url
  }

  /** The client ID: what the Owner entered, or Haku's address, which a sign-in keeps for as long as it lasts. */
  function clientIdOf(state: OAuthState | null) {
    const clientId = signIn!.clientId === runtimeOAuthHakuAddress ? state?.clientId ?? options.hakuAddress : values[signIn!.clientId]
    if (!clientId) throw new Refused(`Enter the ${signIn!.provider} client ID in the connection's settings.`)
    return clientId
  }

  /** Posts a form to one of the provider's sign-in URLs, which passed the same checks as the module's own requests. */
  async function signInRequest(at: string, form: Record<string, string>, state: OAuthState | null = null) {
    if (!signIn) throw new Refused('This extension has no sign-in.')
    const url = signInUrl(at)
    const clientId = clientIdOf(state)
    const clientSecret = signIn.clientSecret ? values[signIn.clientSecret] : undefined
    const headers: Record<string, string> = { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }
    const fields = { ...form }
    if (clientSecret && signIn.clientAuth === 'basic') {
      headers.authorization = 'Basic ' + Buffer.from(`${encodeURIComponent(clientId)}:${encodeURIComponent(clientSecret)}`).toString('base64')
    } else {
      fields.client_id = clientId
      if (clientSecret) fields.client_secret = clientSecret
    }
    const to = await devices.check(url)
    const response = await send(url, to, 'POST', url.pathname + url.search, headers, new URLSearchParams(fields).toString())
    let body: Record<string, unknown> = {}
    try { body = JSON.parse(response.body.toString('utf8')) as Record<string, unknown> } catch { /* reported by the caller */ }
    return { status: response.status, body }
  }

  /** Posts a form to the provider's token URL and reads the tokens it answers with. */
  async function tokenRequest(form: Record<string, string>, state: OAuthState | null = null) {
    const { status, body } = await signInRequest(signIn!.tokenUrl, form, state)
    if (status < 200 || status >= 300 || typeof body.access_token !== 'string') {
      const error = typeof body.error === 'string' ? body.error.slice(0, 64) : `status ${status}`
      throw Object.assign(new Refused(`${signIn!.provider} refused the sign-in (${error}).`), { oauthError: error })
    }
    const expiresIn = typeof body.expires_in === 'number' && body.expires_in > 0 ? body.expires_in : 3600
    return {
      accessToken: body.access_token, expiresAt: clock() + expiresIn * 1000,
      refreshToken: typeof body.refresh_token === 'string' ? body.refresh_token : undefined,
      scope: typeof body.scope === 'string' ? body.scope.slice(0, 2000) : undefined,
    }
  }

  /**
   * Asks plex.tv, which signs apps in its own way (HAK-680). It knows an app by an ID the app makes up, so it gets one
   * made from Haku's address and not the address itself.
   */
  async function plexRequest(method: 'GET' | 'POST' | 'DELETE', at: string, state: OAuthState | null = null) {
    const url = signInUrl(at)
    const headers: Record<string, string> = {
      accept: 'application/json', 'x-plex-product': 'Haku', 'x-plex-client-identifier': 'haku-' + createHash('sha256').update(clientIdOf(state)).digest('hex').slice(0, 32),
      ...state?.accessToken ? { 'x-plex-token': state.accessToken } : {},
    }
    const response = await send(url, await devices.check(url), method, url.pathname, headers)
    let body: Record<string, unknown> = {}
    try { body = JSON.parse(response.body.toString('utf8')) as Record<string, unknown> } catch { /* reported by the caller */ }
    if (response.status >= 200 && response.status < 300) return body
    const error = response.status === 404 ? 'expired_token' : response.status === 401 ? 'invalid_grant' : `status ${response.status}`
    throw Object.assign(new Refused(`${signIn!.provider} refused the sign-in (${error}).`), { oauthError: error })
  }
  /** Plex has no refresh token: its one token works until the Owner ends it, so Haku can only ask whether it still does. */
  async function plexTokens(state: OAuthState) {
    await plexRequest('GET', new URL('/api/v2/user', signIn!.tokenUrl).href, state)
    return { accessToken: state.accessToken!, expiresAt: plexLasts, refreshToken: undefined, scope: undefined }
  }

  const keptSignIn = (tokens: Awaited<ReturnType<typeof tokenRequest>>): OAuthState => {
    if (!tokens.refreshToken) throw new Refused(`${signIn!.provider} gave no refresh token, so Haku couldn't stay signed in.`)
    return { refreshToken: tokens.refreshToken, accessToken: tokens.accessToken, expiresAt: tokens.expiresAt, scope: tokens.scope, signedInAt: new Date().toISOString(),
      ...signIn!.clientId === runtimeOAuthHakuAddress ? { clientId: clientIdOf(null) } : {} }
  }

  /** A current access token, refreshed once at a time when it is about to expire. */
  async function accessToken(renew = false): Promise<string> {
    if (!oauthState) throw new Refused(`Not signed in to ${signIn!.provider}: the Owner signs in on the connection's page.`)
    if (!renew && oauthState.accessToken && (oauthState.expiresAt ?? 0) - refreshEarlyMs > clock()) return oauthState.accessToken
    refreshing ??= (async () => {
      try {
        const tokens = signIn!.flow === 'plex' ? await plexTokens(oauthState!) : await tokenRequest({ grant_type: 'refresh_token', refresh_token: oauthState!.refreshToken }, oauthState)
        // Some providers rotate the refresh token; keep the new one, or the next refresh fails.
        oauthState = { ...oauthState!, accessToken: tokens.accessToken, expiresAt: tokens.expiresAt, refreshToken: tokens.refreshToken ?? oauthState!.refreshToken, scope: tokens.scope ?? oauthState!.scope }
        oauthProblem = null
        await options.oauth?.save(oauthState)
        return tokens.accessToken
      } catch (error) {
        // access_denied is what Home Assistant says once the user is turned off.
        if (['invalid_grant', 'access_denied'].includes((error as { oauthError?: string }).oauthError ?? '')) {
          // The provider revoked or expired the sign-in: forget it, so the Owner is asked to sign in again.
          const { signedInAt } = oauthState!
          oauthState = null
          oauthProblem = `${signIn!.provider} ended the sign-in. Sign in again.`
          await options.oauth?.save({ refreshToken: '', signedInAt, ended: oauthProblem })
          options.onSignInEnded?.(oauthProblem)
        }
        throw error
      } finally { refreshing = null }
    })()
    return refreshing
  }

  /** Counts a refusal against the host the module asked for, so the status page can say where it tried to go. */
  function refuse(raw: string) {
    stats.refused++
    let host = 'unknown'
    try {
      const url = String((JSON.parse(raw) as { url?: unknown }).url)
      host = (addressAt(url) ?? URL.parse(url))?.host || 'unknown'
    } catch { /* not JSON */ }
    if (Object.hasOwn(stats.refusedBy, host) || Object.keys(stats.refusedBy).length < 32) stats.refusedBy[host] = (stats.refusedBy[host] ?? 0) + 1
  }

  /** What a module hears about a request that failed, counted when Haku refused it. */
  function problem(raw: string, error: unknown) {
    if (error instanceof Refused) refuse(raw)
    return redact(error instanceof Error ? error.message : 'The request failed.')
  }

  /** Removes secret values from a message the module will read. */
  function redact(message: string) {
    for (const text of hidden) message = message.split(text).join('…')
    for (const { value } of secrets.values()) if (value) message = message.split(value).join('…')
    for (const token of [oauthState?.accessToken, oauthState?.refreshToken]) if (token) message = message.split(token).join('…')
    return message
  }

  return {
    stats,
    devices,
    /** Drops the module's requests that haven't started, once it has stopped. */
    stop: turns.clear,
    /** The sign-in's state for the status page, without tokens. */
    oauth: () => signIn ? { signedIn: oauthState !== null, signedInAt: oauthState?.signedInAt ?? null, problem: oauthProblem } : null,
    carriesSignIn,
    useSignIn,
    /** Gets a new access token now, because the provider refused the one it gave. Fails when the sign-in is over. */
    async renewSignIn() {
      if (!signIn) throw new Refused('This extension has no sign-in.')
      take()
      await accessToken(true)
    },
    /** Uses a sign-in that had no use for a while, since some providers forget one that is never used. */
    async keepSignedIn() {
      if (oauthState) await accessToken().catch(() => {})
    },
    /** Tells the provider a sign-in is over, where the extension says how. */
    async revokeSignIn(state: OAuthState) {
      if (!signIn?.revokeUrl || !state.refreshToken) return
      if (signIn.flow === 'plex') { await plexRequest('DELETE', signIn.revokeUrl, state); return }
      await signInRequest(signIn.revokeUrl, { token: state.refreshToken, token_type_hint: 'refresh_token' }, state)
    },
    /** The host the Owner signs in at. */
    signInHost: () => {
      try { return signInUrl(signIn!.authorizeUrl ?? signIn!.deviceUrl ?? signIn!.tokenUrl).hostname } catch { return '' }
    },
    /** The provider's page where the Owner signs in (authorization code with PKCE). */
    async authorizeUrl({ redirectUri, state, challenge }: { redirectUri: string; state: string; challenge: string }) {
      const url = signInUrl(signIn!.authorizeUrl!)
      if (signIn!.address) await devices.check(url)
      const params = {
        ...signIn!.authorizeParams, response_type: 'code', client_id: clientIdOf(null), redirect_uri: redirectUri,
        ...signIn!.scopes.length ? { scope: signIn!.scopes.join(' ') } : {}, state, code_challenge: challenge, code_challenge_method: 'S256',
      }
      for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value)
      return url.href
    },
    /** Trades an authorization code for tokens: the end of the Owner's sign-in in Studio. */
    async exchangeCode(code: string, verifier: string, redirectUri: string): Promise<OAuthState> {
      return keptSignIn(await tokenRequest({ grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: verifier }))
    },
    /** Asks the provider for a device sign-in (RFC 8628): the code the Owner enters, and the one Haku polls with. */
    async startDevice() {
      if (signIn!.flow === 'plex') {
        const { id, code, expiresIn } = await plexRequest('POST', signIn!.deviceUrl!)
        if (typeof id !== 'number' || typeof code !== 'string' || !/^\w{4,16}$/.test(code)) throw new Refused(`${signIn!.provider} gave no code.`)
        return {
          deviceCode: String(id), userCode: code, verificationUri: 'https://plex.tv/link', verificationUriComplete: `https://www.plex.tv/link/?pin=${code}`,
          expiresAt: Date.now() + (typeof expiresIn === 'number' && expiresIn > 0 ? Math.min(expiresIn, 1800) : 600) * 1000, intervalMs: 3000,
        }
      }
      const { status, body } = await signInRequest(signIn!.deviceUrl!, signIn!.scopes.length ? { scope: signIn!.scopes.join(' ') } : {})
      const text = (value: unknown, max: number) => typeof value === 'string' && value.length > 0 && value.length <= max ? value : undefined
      const deviceCode = text(body.device_code, 2000)
      const userCode = text(body.user_code, 64)
      // Some providers say verification_url, as drafts of the RFC did.
      const verificationUri = text(body.verification_uri ?? body.verification_url, 500)
      if (status < 200 || status >= 300 || !deviceCode || !userCode || !verificationUri || URL.parse(verificationUri)?.protocol !== 'https:') {
        const error = typeof body.error === 'string' ? body.error.slice(0, 64) : `status ${status}`
        throw Object.assign(new Refused(`${signIn!.provider} refused the sign-in (${error}).`), { oauthError: error })
      }
      const complete = text(body.verification_uri_complete, 1000)
      const expiresIn = typeof body.expires_in === 'number' && body.expires_in > 0 ? Math.min(body.expires_in, 1800) : 600
      const interval = typeof body.interval === 'number' && body.interval > 0 ? Math.min(body.interval, 60) : 5
      return {
        deviceCode, userCode, verificationUri, verificationUriComplete: complete && URL.parse(complete)?.protocol === 'https:' ? complete : null,
        expiresAt: Date.now() + expiresIn * 1000, intervalMs: interval * 1000,
      }
    },
    /**
     * Asks once whether the Owner finished a device sign-in: the tokens to keep, or `pending` / `slow-down` while they
     * haven't. Anything else the provider says, such as access_denied or expired_token, is thrown with its code.
     */
    async pollDevice(deviceCode: string): Promise<OAuthState | 'pending' | 'slow-down'> {
      if (signIn!.flow === 'plex') {
        const { authToken } = await plexRequest('GET', `${signIn!.tokenUrl}/${deviceCode}`)
        return typeof authToken === 'string' && authToken ? keptSignIn({ accessToken: authToken, refreshToken: authToken, expiresAt: plexLasts, scope: undefined }) : 'pending'
      }
      try { return keptSignIn(await tokenRequest({ grant_type: 'urn:ietf:params:oauth:grant-type:device_code', device_code: deviceCode })) }
      catch (error) {
        const code = (error as { oauthError?: string }).oauthError
        if (code === 'authorization_pending') return 'pending'
        if (code === 'slow_down') return 'slow-down'
        throw error
      }
    },
    take,
    substitute,
    /**
     * Fetches a picture a report names (HAK-210): a URL under the same rules as the module's own requests, secret
     * handles included. Undefined unless it answers 200 with an image. Displays ask for these, a wall of posters at once,
     * so they wait their turn as photos do instead of using the module's rate budget. The bytes never pass through the sandbox.
     * With `runtime.pictures`, the URL may also be on any public website (HAK-614).
     */
    async image(reference: string, signal: AbortSignal) {
      const url = URL.parse(reference)
      return photoTurns.run(() => fetchImage(JSON.stringify({ url: reference }), signal, limits.pictureBytes, runtime.pictures && url && !devices.declared(url) ? () => websitePicture(url) : undefined))
    },
    /**
     * A photo a photo source named (HAK-542), under the same rules as `image` but up to `photoBytes`. A few at once;
     * the rest wait their turn.
     */
    async photo(image: PhotoImage, signal: AbortSignal) {
      return photoTurns.run(() => fetchImage(JSON.stringify(typeof image === 'string' ? { url: image } : image).replace(savedHandle, `$1${nonce}`), signal, limits.photoBytes))
    },
    /** What a module answered, with its secret handles made to outlive this run, so `photo` can use them after a restart. */
    lasting: <T>(value: T) => JSON.parse(JSON.stringify(value).replaceAll(nonce, savedNonce)) as T,
    redact,
    refuse,
    /** Answers a module's request as JSON: the response, or `{ error }`. Never echoes a secret value back. */
    async fetch(raw: string) {
      try { return JSON.stringify(await fetchFor(raw)) }
      catch (error) { return JSON.stringify({ error: problem(raw, error) }) }
    },
    /** Fetches a calendar file for the module (HAK-551), under the same rules as `fetch` but up to `calendarBytes`. */
    calendar: (raw: string) => requestFor(raw, false, limits.calendarBytes),
    accountCalendar,
    dav,
    problem,
  }
}
export type Broker = ReturnType<typeof createBroker>
