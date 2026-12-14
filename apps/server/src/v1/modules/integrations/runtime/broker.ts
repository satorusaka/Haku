// The request checker for runtime modules (ADR-041, HAK-206). Every request a module makes comes here as a message.
// Secret values, cookies, DNS and sockets stay in the server; the module only ever sees responses.
import { lookup } from 'node:dns/promises'
import { request as httpRequest } from 'node:http'
import type { IncomingMessage, RequestOptions } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { BlockList, isIP } from 'node:net'
import type { TLSSocket } from 'node:tls'
import type { RunnerLimits } from './protocol.ts'
import type { RuntimeDeclaration } from './registry.ts'

// Addresses a public host may never resolve to: private, shared, loopback, link-local, documentation and reserved ranges.
// IPv4 and IPv6 rules live in separate lists, because a BlockList matches IPv4 addresses against IPv4-mapped IPv6 rules.
const nonPublic = new BlockList()
const nonPublicV6 = new BlockList()
for (const [network, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24],
  ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) nonPublic.addSubnet(network, prefix, 'ipv4')
for (const [network, prefix] of [
  ['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8], ['64:ff9b::', 96], ['2001:db8::', 32],
] as const) nonPublicV6.addSubnet(network, prefix, 'ipv6')
// Addresses a local device may never be: this host's loopback, link-local (cloud metadata) and multicast.
const neverLocal = new BlockList()
const neverLocalV6 = new BlockList()
for (const [network, prefix] of [['0.0.0.0', 8], ['127.0.0.0', 8], ['169.254.0.0', 16], ['224.0.0.0', 4], ['240.0.0.0', 4]] as const) {
  neverLocal.addSubnet(network, prefix, 'ipv4')
}
for (const [network, prefix] of [['::', 128], ['::1', 128], ['fe80::', 10], ['ff00::', 8]] as const) neverLocalV6.addSubnet(network, prefix, 'ipv6')
// IPv4-mapped IPv6 addresses are refused outright, so they can't smuggle an IPv4 address past the IPv4 rules.
const mapped = (address: string) => /^::ffff:/i.test(address)
const isNonPublic = (address: string) => isIP(address) === 6 ? mapped(address) || nonPublicV6.check(address, 'ipv6') : nonPublic.check(address, 'ipv4')
const isNeverLocal = (address: string) => isIP(address) === 6 ? mapped(address) || neverLocalV6.check(address, 'ipv6') : neverLocal.check(address, 'ipv4')
const bare = (hostname: string) => hostname.replace(/^\[|\]$/g, '')
const headerName = /^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,64}$/
const handled = /^(host|cookie|connection|content-length|transfer-encoding|upgrade|proxy-.*|keep-alive|te|trailer)$/i
const methods = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'])

export class Refused extends Error {}

type Target = { address: string; family: 4 | 6; destination: string; local: boolean }
export type BrokerResponse = { status: number; headers: Record<string, string>; body: string }
export type BrokerOptions = {
  runtime: RuntimeDeclaration
  /** The Owner's setting values, secrets included. */
  values: Record<string, string>
  /** SHA-256 fingerprints the Owner trusted for local devices with self-signed certificates, by origin. */
  trustedCertificates?: Record<string, string>
  nonce: string
  limits: RunnerLimits
  /** Host names and addresses a local device may never be, such as Haku's own database. */
  reservedHosts?: ReadonlySet<string>
  /**
   * Tests only: resolves host names instead of DNS, trusts the given certificate authorities, and sends requests that
   * passed every check to a fixture server instead of the checked address.
   */
  resolve?: (hostname: string) => Promise<string[]>
  ca?: string[]
  route?: (hostname: string) => { address: string; port: number } | undefined
}

export function createBroker(options: BrokerOptions) {
  const { runtime, values, nonce, limits } = options
  const publicHosts = new Set(runtime.network.map(entry => entry.host))
  const localOrigins = new Map<string, string>()
  for (const device of runtime.local) {
    const url = URL.parse(values[device.setting] ?? '')
    if (url && device.protocols.includes(url.protocol.slice(0, -1) as 'http') && !url.username && !url.password) localOrigins.set(url.origin, device.setting)
  }
  const secrets = new Map(runtime.settings.filter(setting => setting.secret)
    .map(setting => [setting.key, { value: values[setting.key], sendTo: new Set(setting.sendTo) }]))
  const handle = new RegExp(`\\u2063haku-secret:${nonce}:([a-z][A-Za-z0-9]{0,31})\\u2063`, 'g')
  const encodedHandle = new RegExp(`%E2%81%A3haku-secret(?::|%3A)${nonce}(?::|%3A)([a-z][A-Za-z0-9]{0,31})%E2%81%A3`, 'gi')
  const jar = new Map<string, Map<string, string>>()
  const reserved = new Set([...options.reservedHosts ?? []].map(name => bare(name.toLowerCase())))
  const resolveAll = options.resolve ?? (async (hostname: string) => (await lookup(hostname, { all: true })).map(entry => entry.address))
  let inFlight = 0
  let tokens = limits.burst
  let refilled = Date.now()
  const stats = { requests: 0, refused: 0, bytesIn: 0 }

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

  async function target(url: URL): Promise<Target> {
    const hostname = bare(url.hostname)
    const setting = localOrigins.get(url.origin)
    if (setting) {
      const addresses = isIP(hostname) ? [hostname] : await resolveAll(hostname).catch(() => [])
      if (!addresses.length) throw new Refused(`${url.host} could not be found.`)
      if (reserved.has(hostname.toLowerCase()) || addresses.some(address => isNeverLocal(address) || reserved.has(address))) {
        throw new Refused(`${url.host} is reserved for Haku and can't be used as a device.`)
      }
      return { address: addresses[0], family: isIP(addresses[0]) as 4 | 6, destination: `local:${setting}`, local: true }
    }
    if (url.protocol !== 'https:') throw new Refused(`Only https is allowed to public hosts: ${url.origin}`)
    if (url.port && url.port !== '443') throw new Refused(`Port ${url.port} is not allowed for ${url.hostname}.`)
    if (isIP(hostname)) throw new Refused(`IP addresses are not allowed: ${url.hostname}`)
    if (!publicHosts.has(hostname.toLowerCase())) throw new Refused(`${url.hostname} is not one of the extension's declared hosts.`)
    const addresses = await resolveAll(hostname).catch(() => [])
    if (!addresses.length) throw new Refused(`${url.hostname} could not be found.`)
    if (addresses.some(address => isNonPublic(address))) throw new Refused(`${url.hostname} resolves to a private or reserved address.`)
    return { address: addresses[0], family: isIP(addresses[0]) as 4 | 6, destination: hostname.toLowerCase(), local: false }
  }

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
    if (url.username || url.password) throw new Refused('Credentials in URLs are not allowed.')
    const method = String(request.method ?? 'GET').toUpperCase()
    if (!methods.has(method)) throw new Refused(`Method ${method} is not allowed.`)
    if (inFlight >= limits.inFlight) throw new Refused('Too many requests in flight.')
    take()
    inFlight++
    try {
      const to = await target(url)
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

  function send(url: URL, to: Target, method: string, path: string, headers: Record<string, string>, body?: string) {
    const secure = url.protocol === 'https:'
    const pin = options.trustedCertificates?.[url.origin]
    const routed = options.route?.(bare(url.hostname))
    if (routed) to = { ...to, address: routed.address, family: isIP(routed.address) as 4 | 6 }
    return new Promise<BrokerResponse>((resolve, reject) => {
      const requestOptions: RequestOptions & { servername?: string; rejectUnauthorized?: boolean; ca?: string[] } = {
        // Connect to the address that passed the checks, so a second DNS answer can't redirect the request.
        lookup: (_hostname, _options, callback) => {
          const all = typeof _options === 'object' && _options?.all
          if (all) (callback as unknown as (error: null, addresses: { address: string; family: number }[]) => void)(null, [{ address: to.address, family: to.family }])
          else callback(null, to.address, to.family)
        },
        hostname: bare(url.hostname), port: routed?.port ?? (url.port || (secure ? 443 : 80)), method, path,
        headers: { ...headers, host: url.host, ...(body !== undefined ? { 'content-length': String(Buffer.byteLength(body)) } : {}) },
        timeout: limits.requestMs, agent: false, ca: options.ca,
      }
      // A home device with a self-signed certificate is accepted only if the Owner trusted that exact fingerprint.
      if (secure && to.local) requestOptions.rejectUnauthorized = false
      const req = (secure ? httpsRequest : httpRequest)(requestOptions, (res: IncomingMessage) => {
        if (secure && to.local) {
          const socket = res.socket as TLSSocket
          const fingerprint = socket.getPeerX509Certificate?.()?.fingerprint256
          if (!socket.authorized && (!fingerprint || fingerprint !== pin)) {
            res.destroy()
            reject(new Refused(`The certificate of ${url.origin} isn't trusted (SHA-256 ${fingerprint ?? 'unknown'}).`))
            return
          }
        }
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

  return {
    stats,
    /** Answers a module's request as JSON: the response, or `{ error }`. Never echoes a secret value back. */
    async fetch(raw: string) {
      try { return JSON.stringify(await fetchFor(raw)) }
      catch (error) {
        if (error instanceof Refused) stats.refused++
        let message = error instanceof Error ? error.message : 'The request failed.'
        for (const { value } of secrets.values()) if (value) message = message.split(value).join('…')
        return JSON.stringify({ error: message })
      }
    },
  }
}
