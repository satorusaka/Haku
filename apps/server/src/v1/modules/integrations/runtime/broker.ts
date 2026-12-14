// The request checker for runtime modules (ADR-041, HAK-206). Every request a module makes comes here as a message.
// Secret values, cookies, DNS and sockets stay in the server; the module only ever sees responses.
import { request as httpRequest } from 'node:http'
import type { IncomingMessage, RequestOptions } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { createDevices, Refused } from './devices.ts'
import type { Destination, DeviceOptions } from './devices.ts'
import type { RunnerLimits } from './protocol.ts'

const headerName = /^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,64}$/
const handled = /^(host|cookie|connection|content-length|transfer-encoding|upgrade|proxy-.*|keep-alive|te|trailer)$/i
const methods = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'])

export { Refused }

export type BrokerResponse = { status: number; headers: Record<string, string>; body: string }
export type BrokerOptions = DeviceOptions & {
  nonce: string
  limits: RunnerLimits
}

export function createBroker(options: BrokerOptions) {
  const { runtime, values, nonce, limits } = options
  const devices = createDevices(options)
  const secrets = new Map(runtime.settings.filter(setting => setting.secret)
    .map(setting => [setting.key, { value: values[setting.key], sendTo: new Set(setting.sendTo) }]))
  const handle = new RegExp(`\\u2063haku-secret:${nonce}:([a-z][A-Za-z0-9]{0,31})\\u2063`, 'g')
  const encodedHandle = new RegExp(`%E2%81%A3haku-secret(?::|%3A)${nonce}(?::|%3A)([a-z][A-Za-z0-9]{0,31})%E2%81%A3`, 'gi')
  const jar = new Map<string, Map<string, string>>()
  let inFlight = 0
  let tokens = limits.burst
  let refilled = Date.now()
  const stats = { requests: 0, refused: 0, bytesIn: 0, refusedBy: Object.create(null) as Record<string, number> }

  /** Puts secret values in place of handles, refusing any handle this destination may not receive. */
  function substitute(text: string, destination: string, inUrl = false) {
    const out = text.replace(handle, (_match, key: string) => {
      const secret = secrets.get(key)
      if (secret?.value === undefined) throw new Refused(`There is no secret setting "${key}".`)
      if (!secret.sendTo.has(destination)) throw new Refused(`The "${key}" setting can't be sent to ${destination}.`)
      return inUrl ? encodeURIComponent(secret.value) : secret.value
    })
    if (/⁣haku-secret/i.test(out) || /%E2%81%A3haku-secret/i.test(out)) throw new Refused('The request has a malformed secret handle.')
    return out
  }

  /** Takes one request from the module's rate budget, shared by requests and connections. */
  function take() {
    const now = Date.now()
    tokens = Math.min(limits.burst, tokens + ((now - refilled) / 60_000) * limits.perMinute)
    refilled = now
    if (tokens < 1) throw new Refused('Too many requests: the extension is over its rate limit.')
    tokens -= 1
  }

  async function fetchFor(raw: string): Promise<BrokerResponse> {
    const request = JSON.parse(raw) as { url?: unknown; method?: unknown; headers?: unknown; body?: unknown }
    stats.requests++
    const url = typeof request.url === 'string' ? URL.parse(request.url) : null
    if (!url) throw new Refused('Not a URL.')
    if (!['http:', 'https:'].includes(url.protocol)) throw new Refused(`Protocol ${url.protocol} is not allowed.`)
    const method = String(request.method ?? 'GET').toUpperCase()
    if (!methods.has(method)) throw new Refused(`Method ${method} is not allowed.`)
    if (inFlight >= limits.inFlight) throw new Refused('Too many requests in flight.')
    take()
    inFlight++
    try {
      const to = await devices.check(url)
      // URL parsing percent-encodes the handle's separator, so decode it before substituting, then encode the value.
      const path = substitute((url.pathname + url.search).replace(encodedHandle, (_match, key: string) => `⁣haku-secret:${nonce}:${key}⁣`), to.destination, true)
      const headers: Record<string, string> = {}
      const given = request.headers && typeof request.headers === 'object' ? request.headers as Record<string, unknown> : {}
      for (const [name, value] of Object.entries(given)) {
        if (!headerName.test(name)) throw new Refused(`Header ${name.slice(0, 64)} is not allowed.`)
        if (handled.test(name)) continue
        const text = substitute(String(value), to.destination)
        if (/[\r\n\0]/.test(text)) throw new Refused(`Header ${name} has a line break.`)
        headers[name] = text
      }
      const body = typeof request.body === 'string' ? substitute(request.body, to.destination) : undefined
      const cookies = jar.get(url.origin)
      if (cookies?.size) headers.cookie = [...cookies].map(([key, value]) => `${key}=${value}`).join('; ')
      return await send(url, to, method, path, headers, body)
    } finally { inFlight-- }
  }

  async function send(url: URL, to: Destination, method: string, path: string, headers: Record<string, string>, body?: string) {
    const secure = url.protocol === 'https:'
    // The socket goes to the checked address, and for TLS the certificate is verified before the request is written.
    const socket = await devices.open(to, secure, limits.requestMs)
    return new Promise<BrokerResponse>((resolve, reject) => {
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
          if (size > limits.responseBytes) {
            res.destroy()
            reject(new Refused(`The response from ${url.host} is over ${limits.responseBytes} bytes.`))
          } else chunks.push(chunk)
        })
        res.on('error', () => reject(new Error(`${url.host} closed the connection.`)))
        res.on('end', () => {
          stats.bytesIn += size
          for (const line of res.headers['set-cookie'] ?? []) {
            const [pair] = line.split(';')
            const at = pair.indexOf('=')
            if (at <= 0) continue
            if (!jar.has(url.origin)) jar.set(url.origin, new Map())
            const cookies = jar.get(url.origin)!
            if (cookies.size < 32) cookies.set(pair.slice(0, at).trim(), pair.slice(at + 1).trim())
          }
          const responseHeaders: Record<string, string> = {}
          for (const [name, value] of Object.entries(res.headers)) if (name !== 'set-cookie' && value !== undefined) responseHeaders[name] = String(value)
          // Redirects are returned to the module, never followed.
          resolve({ status: res.statusCode ?? 0, headers: responseHeaders, body: Buffer.concat(chunks).toString('utf8') })
        })
      })
      req.on('timeout', () => req.destroy(new Refused(`No answer from ${url.host} within ${limits.requestMs} ms.`)))
      req.on('error', (error: NodeJS.ErrnoException) => reject(error instanceof Refused ? error : new Error(`${url.host}: ${error.code ?? 'connection failed'}`)))
      if (body !== undefined) req.write(body)
      req.end()
    })
  }

  /** Counts a refusal against the host the module asked for, so the status page can say where it tried to go. */
  function refuse(raw: string) {
    stats.refused++
    let host = 'unknown'
    try { host = URL.parse(String((JSON.parse(raw) as { url?: unknown }).url))?.host || 'unknown' } catch { /* not JSON */ }
    if (Object.hasOwn(stats.refusedBy, host) || Object.keys(stats.refusedBy).length < 32) stats.refusedBy[host] = (stats.refusedBy[host] ?? 0) + 1
  }

  /** Removes secret values from a message the module will read. */
  function redact(message: string) {
    for (const { value } of secrets.values()) if (value) message = message.split(value).join('…')
    return message
  }

  return {
    stats,
    devices,
    take,
    substitute,
    redact,
    refuse,
    /** Answers a module's request as JSON: the response, or `{ error }`. Never echoes a secret value back. */
    async fetch(raw: string) {
      try { return JSON.stringify(await fetchFor(raw)) }
      catch (error) {
        if (error instanceof Refused) refuse(raw)
        return JSON.stringify({ error: redact(error instanceof Error ? error.message : 'The request failed.') })
      }
    },
  }
}
