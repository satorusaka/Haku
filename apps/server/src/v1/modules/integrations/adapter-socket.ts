import type { LookupAddress } from 'node:dns'
import { lookup } from 'node:dns/promises'
import { BlockList, isIP } from 'node:net'
import type { LookupFunction } from 'node:net'
import { WebSocket } from 'ws'
import { adapterV1FrameBytes, adapterV1Subprotocol } from '@haku/contracts'

const connectDeadlineMs = 5000
const lan = new BlockList()
lan.addSubnet('10.0.0.0', 8)
lan.addSubnet('172.16.0.0', 12)
lan.addSubnet('192.168.0.0', 16)
lan.addSubnet('fc00::', 7, 'ipv6')
const blockedV4 = new BlockList()
blockedV4.addSubnet('0.0.0.0', 8)
blockedV4.addSubnet('127.0.0.0', 8)
blockedV4.addSubnet('169.254.0.0', 16)
blockedV4.addAddress('100.100.100.200')
blockedV4.addSubnet('224.0.0.0', 4)
blockedV4.addSubnet('240.0.0.0', 4)
const nonPublicV4 = new BlockList()
for (const [address, prefix] of [
  ['100.64.0.0', 10], ['192.0.0.0', 24], ['192.0.2.0', 24], ['198.18.0.0', 15],
  ['198.51.100.0', 24], ['203.0.113.0', 24],
] as const) nonPublicV4.addSubnet(address, prefix)
const globalV6 = new BlockList()
globalV6.addSubnet('2000::', 3, 'ipv6')
const blockedV6 = new BlockList()
blockedV6.addSubnet('2002::', 16, 'ipv6')
blockedV6.addSubnet('2001::', 32, 'ipv6')

type AdapterKind = 'home-assistant' | 'external'
export type SocketOptions = {
  privateDockerHosts?: ReadonlySet<string>
  lookupAll?: (hostname: string) => Promise<LookupAddress[]>
}

export class AdapterEndpointError extends Error {
  readonly reason: 'invalidEndpoint' | 'restrictedEndpoint' | 'unreachable'

  constructor(reason: AdapterEndpointError['reason']) {
    const messages = {
      invalidEndpoint: 'Adapter endpoint is invalid.',
      restrictedEndpoint: 'Adapter endpoint does not meet the connection policy.',
      unreachable: 'Adapter endpoint could not be reached.',
    }
    super(messages[reason])
    this.reason = reason
  }
}

function endpointUrl(kind: AdapterKind, endpoint: string) {
  if (endpoint.length > 2048 || /[\p{Cc}\s]/u.test(endpoint)) throw new AdapterEndpointError('invalidEndpoint')
  const url = URL.parse(endpoint)
  if (!url?.hostname || url.username || url.password || url.search || url.hash) throw new AdapterEndpointError('invalidEndpoint')
  if (kind === 'external') {
    if (!['ws:', 'wss:'].includes(url.protocol)) throw new AdapterEndpointError('invalidEndpoint')
    return url
  }
  if (!['http:', 'https:'].includes(url.protocol)) throw new AdapterEndpointError('invalidEndpoint')
  url.pathname = url.pathname.replace(/\/?$/, '/api/websocket')
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  return url
}

function allowedAddress(address: LookupAddress, privateOnly: boolean) {
  if (isIP(address.address) !== address.family || address.address.includes('%')) return false
  if (address.family === 4) return privateOnly ? lan.check(address.address) : !blockedV4.check(address.address)
  if (address.family !== 6) return false
  const ipv6 = address.address
  return lan.check(ipv6, 'ipv6') || (!privateOnly && globalV6.check(ipv6, 'ipv6') && !blockedV6.check(ipv6, 'ipv6'))
}

async function resolveAll(hostname: string, resolver: NonNullable<SocketOptions['lookupAll']>) {
  const family = isIP(hostname)
  if (family) return [{ address: hostname, family }]
  let timer: NodeJS.Timeout | undefined
  try {
    return await Promise.race([
      resolver(hostname),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new AdapterEndpointError('unreachable')), connectDeadlineMs)
      }),
    ])
  } catch {
    throw new AdapterEndpointError('unreachable')
  } finally {
    clearTimeout(timer)
  }
}

export async function resolveAdapterEndpoint(kind: AdapterKind, endpoint: string, options: SocketOptions = {}) {
  const url = endpointUrl(kind, endpoint)
  const hostname = url.hostname.replace(/^\[|\]$/g, '')
  const privateOnly = url.protocol === 'ws:'
  if (privateOnly && kind === 'external' && (isIP(hostname) || !options.privateDockerHosts?.has(hostname))) {
    throw new AdapterEndpointError('restrictedEndpoint')
  }
  const addresses = await resolveAll(hostname, options.lookupAll ?? (name => lookup(name, { all: true })))
  if (!addresses.length) throw new AdapterEndpointError('unreachable')
  if (addresses.some(address => !allowedAddress(address, privateOnly))) throw new AdapterEndpointError('restrictedEndpoint')
  return { url, hostname, address: addresses[0] }
}

export async function resolveHttpDestination(url: URL, privateEndpoint: boolean, options: SocketOptions = {}) {
  const hostname = url.hostname.replace(/^\[|\]$/g, '')
  if (privateEndpoint ? !isIP(hostname) || !['http:', 'https:'].includes(url.protocol) : url.protocol !== 'https:') {
    throw new AdapterEndpointError('restrictedEndpoint')
  }
  const addresses = await resolveAll(hostname, options.lookupAll ?? (name => lookup(name, { all: true })))
  if (!addresses.length) throw new AdapterEndpointError('unreachable')
  const allowed = (address: LookupAddress) => {
    if (!allowedAddress(address, privateEndpoint)) return false
    if (privateEndpoint) return true
    return address.family === 4
      ? !lan.check(address.address) && !nonPublicV4.check(address.address)
      : !lan.check(address.address, 'ipv6')
  }
  if (!addresses.every(allowed)) throw new AdapterEndpointError('restrictedEndpoint')
  return pinnedLookup(hostname, addresses[0])
}

/**
 * A URL on a Home Assistant endpoint, checked under the same address policy as its WebSocket, with a lookup pinned to
 * the checked address. `path` is joined to the endpoint's own path.
 */
export async function resolveHomeAssistantHttp(endpoint: string, path: string, search: string, options: SocketOptions = {}) {
  const { url: socket, hostname, address } = await resolveAdapterEndpoint('home-assistant', endpoint, options)
  const url = new URL(socket)
  url.protocol = socket.protocol === 'wss:' ? 'https:' : 'http:'
  url.pathname = socket.pathname.replace(/\/api\/websocket$/, '') + path
  url.search = search
  return { url, lookup: pinnedLookup(hostname, address) }
}

function pinnedLookup(hostname: string, address: LookupAddress): LookupFunction {
  return (host, request, done) => {
    if (host !== hostname) {
      done(new AdapterEndpointError('restrictedEndpoint'), '', 0)
      return
    }
    if (request.all) done(null, [address])
    else done(null, address.address, address.family)
  }
}

// Construct the socket after checking its resolved addresses. Attach transport listeners
// immediately after awaiting this function. The socket has not completed its handshake yet.
export async function dialAdapterSocket(kind: AdapterKind, endpoint: string, credential: string, options: SocketOptions = {}) {
  const deadline = performance.now() + connectDeadlineMs
  const { url, hostname, address } = await resolveAdapterEndpoint(kind, endpoint, options)
  const remaining = Math.floor(deadline - performance.now())
  if (remaining <= 0) throw new AdapterEndpointError('unreachable')
  // Use a fresh direct connection and keep the configured hostname for Host and TLS verification.
  const socketOptions = {
    agent: false as const,
    lookup: pinnedLookup(hostname, address),
    family: address.family,
    followRedirects: false,
    rejectUnauthorized: true,
    handshakeTimeout: remaining,
    perMessageDeflate: false,
    maxPayload: kind === 'external' ? adapterV1FrameBytes : 8 * 1024 * 1024,
  }
  const socket = kind === 'external'
    ? new WebSocket(url, adapterV1Subprotocol, { ...socketOptions, headers: { Authorization: 'Bearer ' + credential } })
    : new WebSocket(url, socketOptions)
  const timer = setTimeout(() => socket.terminate(), remaining)
  timer.unref()
  socket.once('open', () => clearTimeout(timer))
  socket.once('close', () => clearTimeout(timer))
  return socket
}
