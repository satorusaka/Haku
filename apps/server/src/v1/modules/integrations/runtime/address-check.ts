// What a link the Owner pasted into an extension's list of addresses is, before it is saved (HAK-554): the module's
// `check` handler reads it in a sandbox that holds that one link and nothing else of the connection. An address that isn't
// a link may be a calendar server, which Haku itself signs in to (HAK-557).
import { randomBytes } from 'node:crypto'
import { readSecretAddress } from '@haku/contracts'
import type { V1ExtensionConnectionSetting } from '@haku/contracts'
import { createBroker } from '@haku/extension-host/broker'
import { findCalendarServer, listCalendars, sameService } from '@haku/extension-host/caldav'
import type { AccountCheck } from '@haku/extension-host/caldav'
import { askAddressCheck } from '@haku/extension-host/check'
import { startRunner } from '@haku/extension-host/host'
import { defaultRunnerLimits } from '@haku/extension-host/protocol'
import type { RuntimeModuleDefinition } from '@haku/extension-host/registry'

export type AddressCheckResult =
  /** `label` is the name to save it under, and `detail` says what it holds, such as "42 events". */
  | { result: 'found'; label: string | null; detail: string | null }
  | { result: 'refused'; message: string }
  /** A calendar server: the Owner signs in to it. */
  | { result: 'signIn' }
  /** It answered with a certificate only the Owner can vouch for, once the link is saved. */
  | { result: 'untrustedCertificate'; fingerprint: string }

type Options = Pick<Parameters<typeof startRunner>[0], 'household' | 'timeZone' | 'reservedHosts' | 'resolve' | 'ca' | 'route' | 'respond' | 'limits'>

/** A broker for Haku's own requests to a calendar server, under the module's address rules. */
const brokerFor = (module: RuntimeModuleDefinition, options: Options, trustedCertificates: Record<string, string> = {}) => createBroker({
  runtime: module.runtime, values: {}, nonce: randomBytes(12).toString('hex'), limits: options.limits ?? defaultRunnerLimits,
  reservedHosts: options.reservedHosts, resolve: options.resolve, ca: options.ca, route: options.route, respond: options.respond, trustedCertificates,
})

/** Whether the guide for this server offers its task lists: the one that names the server, or else the one for any other. */
function offersTasks(setting: V1ExtensionConnectionSetting, url: URL) {
  const guides = setting.addresses?.guides ?? []
  const guide = guides.find(({ account }) => account?.server && sameService(new URL(account.server), url)) ?? guides.find(({ account }) => account && !account.server)
  return guide?.account?.tasks === true
}

/** Signs in to a calendar server and lists what is there. */
export async function checkAccount(module: RuntimeModuleDefinition, setting: V1ExtensionConnectionSetting, account: { url: string; username: string; password: string }, options: Options, certificates?: Record<string, string>): Promise<AccountCheck> {
  const url = readSecretAddress(account.url)
  if (!url) return { result: 'refused', message: 'This isn’t a web address.' }
  const broker = brokerFor(module, options, certificates)
  try { return await listCalendars(broker, setting.key, url, account, offersTasks(setting, url)) }
  catch (error) { return { result: 'refused', message: error instanceof Error ? error.message.replaceAll(account.password, '•••') : 'The server didn’t answer.' } }
}

export async function checkPastedAddress(module: RuntimeModuleDefinition, setting: V1ExtensionConnectionSetting, pasted: string, options: Options): Promise<AddressCheckResult> {
  const url = readSecretAddress(pasted)
  if (!url) return { result: 'refused', message: 'This isn’t a web address.' }
  const id = 'pasted'
  const runner = await startRunner({
    ...options, code: module.code, runtime: module.runtime, values: { [setting.key]: JSON.stringify([{ id, label: url.host.slice(0, 120), url: url.href }]) },
  })
  try {
    const answer = await askAddressCheck(runner, { key: setting.key, id })
    const [untrusted] = runner.broker.devices.untrusted.values()
    if (untrusted) return { result: 'untrustedCertificate', fingerprint: untrusted.fingerprint }
    if (!('problem' in answer)) return { result: 'found', ...answer }
    const servers = setting.addresses?.guides.some(guide => guide.account && !guide.account.server)
    if (servers && await findCalendarServer(brokerFor(module, options), setting.key, url).catch(() => false)) return { result: 'signIn' }
    return { result: 'refused', message: answer.problem }
  } finally { runner.stop() }
}
