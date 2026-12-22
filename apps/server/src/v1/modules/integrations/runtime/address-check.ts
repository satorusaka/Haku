// What a link the Owner pasted into an extension's list of addresses is, before it is saved (HAK-554): the module's
// `check` handler reads it in a sandbox that holds that one link and nothing else of the connection.
import { readSecretAddress } from '@haku/contracts'
import type { V1ExtensionConnectionSetting } from '@haku/contracts'
import { askAddressCheck } from '@haku/extension-host/check'
import { startRunner } from '@haku/extension-host/host'
import type { RuntimeModuleDefinition } from '@haku/extension-host/registry'

export type AddressCheckResult =
  /** `label` is the name to save it under, and `detail` says what it holds, such as "42 events". */
  | { result: 'found'; label: string | null; detail: string | null }
  | { result: 'refused'; message: string }
  /** It answered with a certificate only the Owner can vouch for, once the link is saved. */
  | { result: 'untrustedCertificate'; fingerprint: string }

type Options = Pick<Parameters<typeof startRunner>[0], 'household' | 'timeZone' | 'reservedHosts' | 'resolve' | 'ca' | 'route' | 'limits'>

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
    return 'problem' in answer ? { result: 'refused', message: answer.problem } : { result: 'found', ...answer }
  } finally { runner.stop() }
}
