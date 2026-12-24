// Where a runtime module may connect (ADR-041): address checks shared by the request checker and by host-managed
// connections (HAK-206, HAK-208, HAK-209). A module reaches a local device only at the address the Owner typed, and
// every socket goes to the address that passed the checks, verified before a single byte of the request is written.
import { lookup } from 'node:dns/promises'
import { BlockList, connect as netConnect, isIP } from 'node:net'
import type { Socket } from 'node:net'
import { connect as tlsConnect } from 'node:tls'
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
export const isNonPublic = (address: string) => isIP(address) === 6 ? mapped(address) || nonPublicV6.check(address, 'ipv6') : nonPublic.check(address, 'ipv4')
export const isNeverLocal = (address: string) => isIP(address) === 6 ? mapped(address) || neverLocalV6.check(address, 'ipv6') : neverLocal.check(address, 'ipv4')
export const bare = (hostname: string) => hostname.replace(/^\[|\]$/g, '').toLowerCase()

export class Refused extends Error {}
/** The host name has no address. */
export class NotFound extends Refused {}

export type DeviceProtocol = RuntimeDeclaration['local'][number]['protocols'][number]
const defaultPorts: Partial<Record<DeviceProtocol, number>> = { http: 80, https: 443, ws: 80, wss: 443, mqtt: 1883, mqtts: 8883 }
const secureProtocols = new Set(['https', 'wss', 'mqtts'])
export const isSecureProtocol = (protocol: string) => secureProtocols.has(protocol)

export type Device = {
  setting: string
  hostname: string
  /** The port the Owner typed, or the default port of the protocol they typed. */
  port?: number
  protocols: ReadonlySet<DeviceProtocol>
  ports: ReadonlySet<number>
  topics: readonly string[]
}
/** Where a checked request goes. `trustable`: a self-signed certificate there may be one the Owner trusted. */
export type Destination = { address: string; family: 4 | 6; port: number; hostname: string; destination: string; device?: Device; trustable?: boolean }

export type DeviceOptions = {
  runtime: RuntimeDeclaration
  values: Record<string, string>
  /** SHA-256 fingerprints the Owner trusted for local devices with self-signed certificates, by origin. */
  trustedCertificates?: Record<string, string>
  /** What a local device may never be, such as Haku's own database: a host name or address, or only one port there (`host:port`). */
  reservedHosts?: ReadonlySet<string>
  /**
   * Tests only: resolves host names instead of DNS, trusts the given certificate authorities, and connects sockets that
   * passed every check to a fixture server instead of the checked address.
   */
  resolve?: (hostname: string) => Promise<string[]>
  ca?: string[]
  route?: (hostname: string) => { address: string; port: number } | undefined
}

const portOf = (url: URL) => url.port ? Number(url.port) : defaultPorts[url.protocol.slice(0, -1) as DeviceProtocol]

/** Reads the device address each `local` setting holds. A bare `host[:port]` takes the first declared protocol. */
export function readDevices(runtime: RuntimeDeclaration, values: Record<string, string>) {
  const devices: Device[] = []
  for (const entry of runtime.local) {
    const typed = (values[entry.setting] ?? '').trim()
    if (!typed) continue
    const url = URL.parse(typed.includes('://') ? typed : `${entry.protocols[0]}://${typed}`)
    if (!url || url.username || url.password || !url.hostname) continue
    if (!entry.protocols.includes(url.protocol.slice(0, -1) as DeviceProtocol)) continue
    devices.push({
      setting: entry.setting, hostname: bare(url.hostname), port: portOf(url),
      protocols: new Set(entry.protocols), ports: new Set(entry.ports), topics: entry.topics,
    })
  }
  return devices
}

export function createDevices(options: DeviceOptions) {
  const devices = readDevices(options.runtime, options.values)
  const publicHosts = new Set(options.runtime.network.map(entry => entry.host))
  const reserved = new Set([...options.reservedHosts ?? []].map(bare))
  const resolveAll = options.resolve ?? (async (hostname: string) => (await lookup(hostname, { all: true })).map(entry => entry.address))
  const pins = Object.entries(options.trustedCertificates ?? {}).flatMap(([origin, fingerprint]) => {
    const url = URL.parse(origin)
    return url ? [{ hostname: bare(url.hostname), port: portOf(url), fingerprint }] : []
  })
  // Certificates a device presented that the Owner hasn't trusted yet, by origin, so Studio can offer to trust them.
  const untrusted = new Map<string, { fingerprint: string; at: string }>()

  /** The Owner's device this URL points at: same host, a declared protocol, and the typed port or a declared one. */
  function deviceFor(url: URL) {
    const protocol = url.protocol.slice(0, -1) as DeviceProtocol
    const port = portOf(url)
    const hostname = bare(url.hostname)
    return devices.find(device => device.hostname === hostname && device.protocols.has(protocol)
      && port !== undefined && (port === device.port || device.ports.has(port)))
  }

  /** The addresses a host name has, none of them Haku's own or this machine's. */
  async function ownersAddresses(url: URL, used: string) {
    const hostname = bare(url.hostname)
    const addresses = isIP(hostname) ? [hostname] : await resolveAll(hostname).catch(() => [])
    if (!addresses.length) throw new NotFound(`${url.host} could not be found.`)
    const taken = (host: string) => reserved.has(host) || reserved.has(`${host}:${portOf(url)}`)
    if (taken(hostname) || addresses.some(address => isNeverLocal(address) || taken(address))) {
      throw new Refused(`${url.host} is reserved for Haku and can't be used as ${used}.`)
    }
    return addresses
  }

  /**
   * Checks a link the Owner entered in an `addresses` setting (HAK-554). They chose it, so it may be anywhere but
   * Haku itself: on the internet over https, or on their own network like a local device.
   */
  async function checkAddress(url: URL, setting: string): Promise<Destination> {
    const addresses = await ownersAddresses(url, 'an address')
    const own = addresses.every(isNonPublic)
    if (!own && addresses.some(isNonPublic)) throw new Refused(`${url.host} resolves to both public and private addresses.`)
    if (!own && url.protocol !== 'https:') throw new Refused(`${url.host} is on the internet, so its address needs https.`)
    return { address: addresses[0], family: isIP(addresses[0]) as 4 | 6, port: portOf(url)!, hostname: bare(url.hostname), destination: `address:${setting}`, trustable: own }
  }

  /** Checks a URL on any public website: https on its usual port, to a public address (HAK-614). */
  async function checkPublic(url: URL): Promise<Destination> {
    if (url.username || url.password) throw new Refused('Credentials in URLs are not allowed.')
    const hostname = bare(url.hostname)
    if (url.protocol !== 'https:') throw new Refused(`${url.host} is on the internet, so its address needs https.`)
    if (url.port) throw new Refused(`Port ${url.port} is not allowed for ${hostname}.`)
    if (isIP(hostname)) throw new Refused(`IP addresses are not allowed: ${url.hostname}`)
    const addresses = await ownersAddresses(url, 'a website')
    if (addresses.some(isNonPublic)) throw new Refused(`${hostname} resolves to a private or reserved address.`)
    return { address: addresses[0], family: isIP(addresses[0]) as 4 | 6, port: 443, hostname, destination: hostname }
  }

  /** Whether the module may use this host with no more than its declaration: a public host it names, or the Owner's device. */
  const declared = (url: URL) => publicHosts.has(bare(url.hostname)) || deviceFor(url) !== undefined

  /** Checks a URL and resolves the one address it may use. Throws `Refused` with a reason the module can read. */
  async function check(url: URL, publicProtocols: readonly string[] = ['https:']): Promise<Destination> {
    if (url.username || url.password) throw new Refused('Credentials in URLs are not allowed.')
    const hostname = bare(url.hostname)
    const device = deviceFor(url)
    if (device) {
      const addresses = await ownersAddresses(url, 'a device')
      if (['http:', 'ws:'].includes(url.protocol) && !addresses.every(isNonPublic)) {
        throw new Refused(`${url.host} is on the internet, so its address needs https.`)
      }
      return { address: addresses[0], family: isIP(addresses[0]) as 4 | 6, port: portOf(url)!, hostname, destination: `local:${device.setting}`, device, trustable: true }
    }
    if (!publicProtocols.includes(url.protocol)) {
      throw new Refused(`${url.protocol.slice(0, -1)} is allowed only to the address typed in one of the extension's device settings: ${url.host}`)
    }
    if (url.port && Number(url.port) !== portOf(new URL(`${url.protocol}//x`))) throw new Refused(`Port ${url.port} is not allowed for ${url.hostname}.`)
    if (isIP(hostname)) throw new Refused(`IP addresses are not allowed: ${url.hostname}`)
    if (!publicHosts.has(hostname)) throw new Refused(`${url.hostname} is not one of the extension's declared hosts.`)
    const addresses = await resolveAll(hostname).catch(() => [])
    if (!addresses.length) throw new Refused(`${url.hostname} could not be found.`)
    if (addresses.some(address => isNonPublic(address))) throw new Refused(`${url.hostname} resolves to a private or reserved address.`)
    return { address: addresses[0], family: isIP(addresses[0]) as 4 | 6, port: portOf(url)!, hostname, destination: hostname }
  }

  /**
   * Opens a TCP or TLS socket to a checked destination and resolves once it is safe to write: for TLS, the certificate
   * chain is valid, or this is a local device and its certificate matches the fingerprint the Owner trusted.
   */
  /** Where a socket for a checked destination goes. Tests route it to a fixture. */
  function addressOf(to: Destination) {
    const routed = options.route?.(to.hostname)
    return { address: routed?.address ?? to.address, port: routed?.port ?? to.port, family: isIP(routed?.address ?? to.address) as 4 | 6 }
  }

  function open(to: Destination, secure: boolean, timeoutMs: number) {
    const { address, port } = addressOf(to)
    return new Promise<Socket>((resolve, reject) => {
      let socket: Socket
      const timer = setTimeout(() => {
        socket.destroy()
        reject(new Refused(`No answer from ${to.hostname} within ${timeoutMs} ms.`))
      }, timeoutMs)
      const fail = (error: NodeJS.ErrnoException) => {
        clearTimeout(timer)
        reject(error instanceof Refused ? error : new Error(`${to.hostname}: ${error.code ?? 'connection failed'}`))
      }
      if (!secure) {
        socket = netConnect({ host: address, port })
        socket.once('connect', () => {
          clearTimeout(timer)
          socket.off('error', fail)
          resolve(socket)
        })
      } else {
        const tls = tlsConnect({
          host: address, port, servername: isIP(to.hostname) ? undefined : to.hostname, ca: options.ca,
          // A local device may use a self-signed certificate: the check after the handshake decides.
          rejectUnauthorized: !to.trustable,
        })
        socket = tls
        tls.once('secureConnect', () => {
          clearTimeout(timer)
          tls.off('error', fail)
          if (!tls.authorized) {
            const fingerprint = tls.getPeerX509Certificate()?.fingerprint256
            const pin = pins.find(entry => entry.hostname === to.hostname && entry.port === to.port)?.fingerprint
            if (!fingerprint || fingerprint !== pin) {
              if (fingerprint) {
                const origin = `https://${to.hostname.includes(':') ? `[${to.hostname}]` : to.hostname}${to.port === 443 ? '' : `:${to.port}`}`
                if (untrusted.has(origin) || untrusted.size < 8) untrusted.set(origin, { fingerprint, at: new Date().toISOString() })
              }
              tls.destroy()
              reject(new Refused(`The certificate of ${to.hostname}:${to.port} isn't trusted (SHA-256 ${fingerprint ?? 'unknown'}).`))
              return
            }
          }
          resolve(tls)
        })
      }
      socket.once('error', fail)
    })
  }

  return { devices, deviceFor, check, checkAddress, checkPublic, declared, open, addressOf, untrusted }
}
export type Devices = ReturnType<typeof createDevices>

/** Whether an MQTT topic matches a filter with `+` and `#` wildcards. */
export function topicMatches(filter: string, topic: string) {
  const want = filter.split('/')
  const have = topic.split('/')
  for (let index = 0; index < want.length; index++) {
    if (want[index] === '#') return index === want.length - 1
    if (index >= have.length) return false
    if (want[index] !== '+' && want[index] !== have[index]) return false
  }
  return want.length === have.length
}
