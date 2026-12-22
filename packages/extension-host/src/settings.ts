import { randomBytes } from 'node:crypto'
import { connectionSettingDefault, connectionSettingType, connectionSettingValueIssue, readAddressEdits, readAddresses, readSecretAddress } from '@haku/contracts'
import type { FieldIssue, V1ExtensionConnectionSetting, V1ExtensionManifest, V1SavedAddress } from '@haku/contracts'

/**
 * The list an Owner saves for an `addresses` setting (HAK-554): a new link gets an id, and a saved one keeps its link
 * unless they paste another. The reasons never repeat a link.
 */
function mergeAddresses(setting: V1ExtensionConnectionSetting, value: string, stored: string | undefined): V1SavedAddress[] | string {
  const before = new Map(readAddresses(stored ?? '[]').map(item => [item.id, item]))
  const out: V1SavedAddress[] = []
  for (const edit of readAddressEdits(value) ?? []) {
    const known = edit.id === undefined ? undefined : before.get(edit.id)
    if (edit.url === undefined && !known) return `Paste the address of ${edit.label ?? 'each item'} in ${setting.label}.`
    const url = readSecretAddress(edit.url ?? known!.url)
    if (!url) return `${edit.label ?? 'What you pasted'} isn’t a web address.`
    const item = { id: edit.id ?? randomBytes(6).toString('hex'), label: edit.label ?? known?.label ?? url.host.slice(0, 120), url: url.href }
    const same = out.find(other => other.url === item.url || other.id === item.id)
    if (same) return `${same.label} is already in ${setting.label}.`
    out.push(item)
  }
  return out
}

/**
 * Checks an Owner's connection settings against the manifest's `connection` declaration. A setting left out keeps its
 * stored value, so editing a connection needn't repeat a secret; a required setting with neither fails. Unknown keys
 * and empty values fail too.
 */
export function checkSettings(declaration: V1ExtensionManifest['connection'], input: Record<string, string> | undefined, stored?: Record<string, string>) {
  const declared = declaration?.settings ?? []
  const values: Record<string, string> = {}
  const issues: FieldIssue[] = []
  for (const key of Object.keys(input ?? {})) {
    if (!declared.some(setting => setting.key === key)) issues.push({ path: `/settings/${key}`, code: 'unrecognized_keys', message: 'The extension doesn’t declare this setting.' })
  }
  for (const setting of declared) {
    const given = input?.[setting.key]?.trim()
    // A choice, number or toggle the Owner never set takes the manifest's default; a toggle is off without one.
    const type = connectionSettingType(setting)
    const value = given || stored?.[setting.key] || (type === 'text' || type === 'address' ? '' : connectionSettingDefault(setting))
    if (!value) {
      if (setting.required) issues.push({ path: `/settings/${setting.key}`, code: 'required', message: `Enter ${setting.label}.` })
      continue
    }
    const problem = connectionSettingValueIssue(setting, value)
    if (problem) {
      issues.push({ path: `/settings/${setting.key}`, code: 'invalid', message: problem })
      continue
    }
    if (type === 'addresses') {
      const items = mergeAddresses(setting, value, stored?.[setting.key])
      if (typeof items === 'string') issues.push({ path: `/settings/${setting.key}`, code: 'invalid', message: items })
      else if (items.length) values[setting.key] = JSON.stringify(items)
      else if (setting.required) issues.push({ path: `/settings/${setting.key}`, code: 'required', message: `Enter ${setting.label}.` })
      continue
    }
    values[setting.key] = type === 'number' ? String(Number(value)) : value
  }
  return { values, issues }
}
