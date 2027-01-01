import { randomBytes } from 'node:crypto'
import { connectionSettingDefault, connectionSettingType, connectionSettingValueIssue, readAddressAccounts, readAddressEdits, readAddresses, readSecretAddress, visibleSettings } from '@haku/contracts'
import type { FieldIssue, V1ExtensionConnectionSetting, V1ExtensionManifest, V1SavedAddress, V1SavedAddressAccount } from '@haku/contracts'

type SavedItem = V1SavedAddress | V1SavedAddressAccount
type AccountEdit = Extract<NonNullable<ReturnType<typeof readAddressEdits>>[number], { kind: 'account' }>

/** A sign-in as saved (HAK-557). A stored password never goes to another server or user: those need it typed again. */
function mergeAccount(edit: AccountEdit, known: V1SavedAddressAccount | undefined): V1SavedAddressAccount | string {
  const label = edit.label ?? known?.label
  const url = readSecretAddress(edit.url ?? known?.url ?? '')
  const username = edit.username ?? known?.username
  const same = known && url?.href === known.url && username === known.username
  const password = edit.password ?? (same ? known.password : undefined)
  if (!url) return `${label ?? 'The account'} needs its server’s address.`
  if (!username || !password) return `Enter the username and password for ${label ?? url.host}.`
  return { kind: 'account', id: edit.id, label: label ?? url.host.slice(0, 120), url: url.href, username, password }
}

/**
 * The list an Owner saves for an `addresses` setting (HAK-554): a new link gets an id, and a saved one keeps its link
 * unless they paste another. The reasons never repeat a link or a password. Accounts come first.
 */
function mergeAddresses(setting: V1ExtensionConnectionSetting, value: string, stored: string | undefined): SavedItem[] | string {
  const edits = readAddressEdits(value) ?? []
  const accountsBefore = new Map(readAddressAccounts(stored ?? '[]').map(item => [item.id, item]))
  const accounts = new Map<string, V1SavedAddressAccount>()
  for (const edit of edits) {
    if (edit.kind !== 'account') continue
    const account = mergeAccount(edit, accountsBefore.get(edit.id))
    if (typeof account === 'string') return account
    accounts.set(account.id, account)
  }
  const before = new Map(readAddresses(stored ?? '[]').map(item => [item.id, item]))
  const out: V1SavedAddress[] = []
  for (const edit of edits) {
    if (edit.kind === 'account') continue
    const known = edit.id === undefined ? undefined : before.get(edit.id)
    if (edit.url === undefined && !known) return `Paste the address of ${edit.label ?? 'each item'} in ${setting.label}.`
    const url = readSecretAddress(edit.url ?? known!.url)
    if (!url) return `${edit.label ?? 'What you pasted'} isn’t a web address.`
    const on = edit.account ?? known?.account
    const color = edit.color ?? known?.color
    const tasks = edit.tasks ?? known?.tasks
    const item: V1SavedAddress = {
      id: edit.id ?? randomBytes(6).toString('hex'), label: edit.label ?? known?.label ?? url.host.slice(0, 120), url: url.href,
      ...on ? { account: on } : {}, ...color ? { color } : {}, ...on && tasks ? { tasks } : {},
    }
    if (on) {
      const account = accounts.get(on)
      if (!account) return `${item.label} is on an account that isn’t in ${setting.label}.`
      // The account's password goes to this address, so it must be the server the Owner signed in to.
      if (URL.parse(account.url)?.origin !== url.origin) return `${item.label} isn’t on ${account.label}.`
    }
    const same = out.find(other => (other.url === item.url && other.tasks === item.tasks) || other.id === item.id)
    if (same) return `${same.label} is already in ${setting.label}.`
    out.push(item)
  }
  return [...accounts.values(), ...out]
}

/**
 * Checks an Owner's connection settings against the manifest's `connection` declaration. A setting left out keeps its
 * stored value, and so does a secret sent empty, so editing a connection needn't repeat it; any other setting sent empty
 * is cleared. A required setting with no value fails, unless its `visibleWhen` hides it. Unknown keys fail too. `today`
 * is the household's date, which a date may be limited by.
 */
export function checkSettings(declaration: V1ExtensionManifest['connection'], input: Record<string, string> | undefined, stored?: Record<string, string>, today?: string) {
  const declared = declaration?.settings ?? []
  const values: Record<string, string> = {}
  const issues: FieldIssue[] = []
  for (const key of Object.keys(input ?? {})) {
    if (!declared.some(setting => setting.key === key)) issues.push({ path: `/settings/${key}`, code: 'unrecognized_keys', message: 'The extension doesn’t declare this setting.' })
  }
  // A setting the Owner never set takes the manifest's default; a toggle is off without one.
  const current = Object.fromEntries(declared.map(setting => {
    const given = input?.[setting.key]?.trim()
    const keeps = given === undefined || setting.secret || setting.type === 'addresses'
    return [setting.key, given || (keeps && stored?.[setting.key]) || connectionSettingDefault(setting)]
  }))
  const shown = visibleSettings(declared, current)
  for (const setting of declared) {
    const type = connectionSettingType(setting)
    const value = current[setting.key]
    if (!value || (setting.multiple && setting.required && value === '[]')) {
      if (setting.required && shown.includes(setting)) issues.push({ path: `/settings/${setting.key}`, code: 'required', message: `Enter ${setting.label}.` })
      continue
    }
    const problem = connectionSettingValueIssue(setting, value, { today, stored: stored?.[setting.key] })
    if (problem) {
      issues.push({ path: `/settings/${setting.key}`, code: 'invalid', message: problem })
      continue
    }
    if (type === 'addresses') {
      const items = mergeAddresses(setting, value, stored?.[setting.key])
      if (typeof items === 'string') issues.push({ path: `/settings/${setting.key}`, code: 'invalid', message: items })
      else if (items.some(item => !('kind' in item)) || (items.length && !setting.required)) values[setting.key] = JSON.stringify(items)
      else if (setting.required) issues.push({ path: `/settings/${setting.key}`, code: 'required', message: `Enter ${setting.label}.` })
      continue
    }
    values[setting.key] = type === 'number' || type === 'duration' ? String(Number(value)) : value
  }
  return { values, issues }
}
