import { BlockList, isIP } from 'node:net'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'

/**
 * Where Haku is reached (ADR-043). Set to an HTTPS address, that is the only one. With none set, `hakuOrigin` is null
 * and Haku is in home network mode: plain HTTP, at whichever private address each request was sent to.
 */
declare module 'fastify' {
  interface FastifyInstance { hakuOrigin: string | null }
}

export const httpsGuide = 'https://docs.hakudisplay.dev/docs/use/reverse-proxy'

const homeSuffixes = ['.local', '.lan', '.home.arpa', '.internal']
// IPv4 and IPv6 rules live in separate lists, because a BlockList matches IPv4 addresses against IPv4-mapped IPv6 rules.
const privateV4 = new BlockList()
for (const [address, prefix] of [
  ['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16], ['127.0.0.0', 8], ['169.254.0.0', 16], ['100.64.0.0', 10],
] as const) privateV4.addSubnet(address, prefix)
const privateV6 = new BlockList()
for (const [address, prefix] of [['::1', 128], ['fc00::', 7], ['fe80::', 10]] as const) privateV6.addSubnet(address, prefix, 'ipv6')

export function isPrivateAddress(address: string) {
  const bare = address.replace(/%.*$/, '').replace(/^::ffff:(?=\d+\.)/i, '')
  const family = isIP(bare)
  return family === 4 ? privateV4.check(bare) : family === 6 && privateV6.check(bare, 'ipv6')
}

/** Reads a Host header as an origin, or null when it isn't a home network one. */
export function homeOrigin(host: string | undefined) {
  if (!host || !/^(\[[\da-f:.]+\]|[\w.-]+)(:\d+)?$/i.test(host)) return null
  const url = URL.parse('http://' + host)
  if (!url) return null
  const name = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '')
  if (!name) return null
  const home = isIP(name) ? isPrivateAddress(name) : !name.includes('.') || homeSuffixes.some(suffix => name.endsWith(suffix))
  return home ? url.origin : null
}

/** The origin a request was sent to. In home network mode the guard has already refused every address but a private one. */
export function originOf(request: FastifyRequest): string {
  const origin = request.server.hakuOrigin ?? homeOrigin(request.host)
  if (!origin) throw new Error('A request passed the home network guard without a private address.')
  return origin
}

// Cookies set over HTTP have their own names, so an HTTPS server never takes one that anyone on the network could have copied.
const cookieName = (request: FastifyRequest, name: string) => request.server.hakuOrigin === null ? name + '_http' : name
const cookieOptions = (request: FastifyRequest) =>
  ({ path: '/', httpOnly: true, secure: request.server.hakuOrigin !== null, sameSite: 'lax' }) as const

export const readCookie = (request: FastifyRequest, name: string) => request.cookies[cookieName(request, name)]
export const keepCookie = (reply: FastifyReply, name: string, value: string, maxAge: number) =>
  reply.setCookie(cookieName(reply.request, name), value, { ...cookieOptions(reply.request), maxAge })
export const dropCookie = (reply: FastifyReply, name: string) =>
  reply.clearCookie(cookieName(reply.request, name), cookieOptions(reply.request))

/** Every `host:port` Haku was opened at in home network mode, which extensions may not reach. The oldest go first. */
export function createOpenedAddresses(port: string, limit = 256) {
  const seen = new Set<string>()
  return {
    add(origin: string) {
      const url = new URL(origin)
      const name = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '')
      for (const address of [`${name}:${url.port || 80}`, `${name}:${port}`]) {
        seen.delete(address)
        seen.add(address)
      }
      for (const oldest of seen) if (seen.size > limit) seen.delete(oldest); else break
    },
    has: (address: string) => seen.has(address),
  }
}
export type OpenedAddresses = ReturnType<typeof createOpenedAddresses>

/** Refuses, before any route, what doesn't come from the home network to a home network address. */
export function guardHomeNetwork(app: FastifyInstance, opened?: OpenedAddresses) {
  app.addHook('onRequest', async (request, reply) => {
    const origin = homeOrigin(request.host)
    // A proxy that serves HTTPS needs the address: sign-in would fail here without saying why.
    const throughHttps = request.protocol === 'https' || String(request.headers['x-forwarded-proto'] ?? '').split(',')[0].trim().toLowerCase() === 'https'
    if (origin && !throughHttps && isPrivateAddress(request.ip)) {
      opened?.add(origin)
      return
    }
    reply.code(403)
    // The WebSocket plugin only closes upgrades that got past every onRequest hook, so this one would stay open.
    if (request.headers.upgrade) reply.raw.once('finish', () => request.raw.socket.destroySoon())
    if (request.url.startsWith('/api/')) {
      return reply.type('application/problem+json').send({
        type: 'about:blank', title: 'Forbidden', status: 403, requestId: request.id, code: 'HOME_NETWORK_ONLY',
      })
    }
    return reply.type('text/html; charset=utf-8').header('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'").send(refusedPage)
  })
}

const refusedPage = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>Haku needs an HTTPS address</title>
<style>
:root { color-scheme: light dark; font: 16px/1.5 system-ui, sans-serif }
body { display: grid; min-height: 100vh; margin: 0; place-items: center }
main { max-width: 30rem; padding: 1.5rem }
h1 { font-size: 1.25rem; margin: 0 }
</style>
<main>
<h1>Haku needs an HTTPS address</h1>
<p>Without one, Haku only answers on your home network, at an address like <code>http://&lt;server-ip&gt;:3000</code>.</p>
<p>To use this address, set <code>HAKU_ORIGIN</code> to it, starting with <code>https://</code>, and start Haku again. <a href="${httpsGuide}">Set up HTTPS</a></p>
</main>
</html>
`
