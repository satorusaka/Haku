import type { LookupAddress } from 'node:dns'
import { lookup } from 'node:dns/promises'
import { BlockList, isIP } from 'node:net'
import type { LookupFunction } from 'node:net'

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

export type SocketOptions = {
  lookupAll?: (hostname: string) => Promise<LookupAddress[]>
}

export class EndpointError extends Error {
  readonly reason: 'restrictedEndpoint' | 'unreachable'

  constructor(reason: EndpointError['reason']) {
    const messages = {
      restrictedEndpoint: 'The address does not meet the connection policy.',
      unreachable: 'The address could not be reached.',
    }
    super(messages[reason])
    this.reason = reason
  }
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
        timer = setTimeout(() => reject(new EndpointError('unreachable')), connectDeadlineMs)
      }),
    ])
  } catch {
    throw new EndpointError('unreachable')
  } finally {
    clearTimeout(timer)
  }
}

export async function resolveHttpDestination(url: URL, privateEndpoint: boolean, options: SocketOptions = {}) {
  const hostname = url.hostname.replace(/^\[|\]$/g, '')
  if (privateEndpoint ? !isIP(hostname) || !['http:', 'https:'].includes(url.protocol) : url.protocol !== 'https:') {
    throw new EndpointError('restrictedEndpoint')
  }
  const addresses = await resolveAll(hostname, options.lookupAll ?? (name => lookup(name, { all: true })))
  if (!addresses.length) throw new EndpointError('unreachable')
  const allowed = (address: LookupAddress) => {
    if (!allowedAddress(address, privateEndpoint)) return false
    if (privateEndpoint) return true
    return address.family === 4
      ? !lan.check(address.address) && !nonPublicV4.check(address.address)
      : !lan.check(address.address, 'ipv6')
  }
  if (!addresses.every(allowed)) throw new EndpointError('restrictedEndpoint')
  return pinnedLookup(hostname, addresses[0])
}

function pinnedLookup(hostname: string, address: LookupAddress): LookupFunction {
  return (host, request, done) => {
    if (host !== hostname) {
      done(new EndpointError('restrictedEndpoint'), '', 0)
      return
    }
    if (request.all) done(null, [address])
    else done(null, address.address, address.family)
  }
}
