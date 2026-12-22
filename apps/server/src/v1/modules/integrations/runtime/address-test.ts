// The Test button beside an address setting (HAK-233): checks the address the Owner typed under the same rules the
// module's requests follow, then opens a connection to it, so a typo or a blocked port shows before saving.
import { readSettingAddress } from '@haku/contracts'
import type { V1ExtensionManifest } from '@haku/contracts'
import { V1Problem } from '../../../problem.ts'
import { createDevices, isSecureProtocol, Refused } from '@haku/extension-host/devices'
import type { DeviceOptions } from '@haku/extension-host/devices'
import { runtimeDeclarationFromManifest } from '@haku/extension-host/registry'

export type AddressTestResult =
  /** `detail` says what answered, such as Home Assistant's version. */
  | { result: 'reachable'; address: string; detail?: string }
  /** UDP has no handshake, so Haku only checks that the module may use the address. */
  | { result: 'allowed'; address: string }
  | { result: 'refused' | 'unreachable'; message: string }
  | { result: 'untrustedCertificate'; address: string; fingerprint: string }

export type AddressTestOptions = Pick<DeviceOptions, 'reservedHosts' | 'resolve' | 'ca' | 'route' | 'trustedCertificates'> & { timeoutMs?: number }

/** Tests `value` for the address setting `key` of an extension whose runtime module reaches it as a local device. */
export async function testDeviceAddress(manifest: V1ExtensionManifest, key: string, value: string, options: AddressTestOptions = {}): Promise<AddressTestResult> {
  const runtime = runtimeDeclarationFromManifest(manifest)
  const entry = runtime?.local.find(device => device.setting === key)
  if (!runtime || !entry) throw new V1Problem(422, 'ADDRESS_NOT_TESTABLE', 'Unprocessable Content')
  const typed = readSettingAddress(value)
  if (!typed) return { result: 'refused', message: 'This isn’t an address, such as 192.168.1.20:8080 or https://nas.local.' }
  const protocol = typed.scheme ?? entry.protocols[0]
  if (!entry.protocols.includes(protocol as typeof entry.protocols[number])) {
    return { result: 'refused', message: `This extension connects with ${entry.protocols.join(' or ')}, not ${protocol}.` }
  }
  const devices = createDevices({ ...options, runtime: { ...runtime, local: [entry] }, values: { [key]: value } })
  const device = devices.devices[0]
  if (!device?.port) return { result: 'refused', message: 'Add the port, such as nas.local:8080.' }
  const host = device.hostname.includes(':') ? `[${device.hostname}]` : device.hostname
  const url = new URL(`${protocol}://${host}:${device.port}`)
  let destination
  try { destination = await devices.check(url, []) }
  catch (error) { return { result: 'refused', message: error instanceof Error ? error.message : 'Haku can’t use this address.' } }
  const address = `${url.host}`
  if (protocol === 'udp') return { result: 'allowed', address }
  try {
    const socket = await devices.open(destination, isSecureProtocol(protocol), options.timeoutMs ?? 4000)
    socket.destroy()
    return { result: 'reachable', address }
  } catch (error) {
    const untrusted = [...devices.untrusted.values()][0]
    if (untrusted) return { result: 'untrustedCertificate', address, fingerprint: untrusted.fingerprint }
    if (error instanceof Refused) return { result: 'unreachable', message: error.message }
    return { result: 'unreachable', message: `Nothing answered at ${address}.` }
  }
}
