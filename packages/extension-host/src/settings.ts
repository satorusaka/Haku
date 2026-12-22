import { connectionSettingDefault, connectionSettingType, connectionSettingValueIssue } from '@haku/contracts'
import type { FieldIssue, V1ExtensionManifest } from '@haku/contracts'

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
    values[setting.key] = type === 'number' ? String(Number(value)) : value
  }
  return { values, issues }
}
