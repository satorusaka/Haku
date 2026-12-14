import { z } from 'zod'
import { runtimeIssues, runtimeOAuthIssues, v1ExtensionRuntimeSchema } from './v1-extension-runtime.ts'

export const extensionRepositorySchema = z.string().max(140)
  .regex(/^[a-z0-9](?:[a-z0-9-]{0,38})\/[a-z0-9][a-z0-9_.-]{0,99}$/)
export const extensionVersionSchema = z.string().max(64)
  .regex(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[a-z0-9]+(?:[.-][a-z0-9]+)*)?$/)
export const extensionDigestSchema = z.string().regex(/^[a-f0-9]{64}$/)
export const extensionIdSchema = z.string().max(80).regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)+$/)
export const extensionLabelSchema = z.string().min(1).max(120).refine(text => !/[\p{Cc}\p{Cs}]/u.test(text))
/** What a setting holds, and so how Studio asks for it and the server checks it (HAK-233). */
export const v1ExtensionAdapterSettingTypes = ['text', 'choice', 'number', 'toggle', 'address'] as const
export type V1ExtensionAdapterSettingType = typeof v1ExtensionAdapterSettingTypes[number]
const settingOptionSchema = z.strictObject({
  value: z.string().min(1).max(64).refine(value => !/[\p{Cc}\p{Cs}]/u.test(value) && value.trim() === value),
  label: extensionLabelSchema.max(64),
})
function v1ExtensionAdapterSettingSchema() {
  return z.strictObject({
    key: z.string().regex(/^[a-z][A-Za-z0-9]{0,31}$/),
    label: extensionLabelSchema.max(64),
    /**
     * `text` by default. `choice` picks one of `options`; `number` is a number from `min` to `max` in steps of `step`,
     * shown with `unit`; `toggle` is on or off; `address` is a URL or `host:port` on the Owner's network.
     */
    type: z.enum(v1ExtensionAdapterSettingTypes).default('text'),
    /** One line under the field, such as where to find the value. */
    help: extensionLabelSchema.max(200).optional(),
    /** Stored encrypted and never returned: a password field in Studio. Only for `text`. */
    secret: z.boolean().default(false),
    required: z.boolean().default(true),
    maxLength: z.int().min(1).max(512).default(256),
    options: z.array(settingOptionSchema).min(2).max(32).optional(),
    min: z.number().finite().optional(),
    max: z.number().finite().optional(),
    step: z.number().finite().positive().optional(),
    unit: extensionLabelSchema.max(16).optional(),
    /** The value Studio starts with: an option's value, a number, or true or false. */
    default: z.union([z.string().max(64), z.number().finite(), z.boolean()]).optional(),
  }).superRefine((setting, context) => {
    const issue = (path: string, message: string) => context.addIssue({ code: 'custom', path: [path], message })
    const type = setting.type
    if (setting.secret && type !== 'text') issue('secret', 'Only a text setting can be secret.')
    if ((setting.options !== undefined) !== (type === 'choice')) issue('options', type === 'choice' ? 'A choice lists its options.' : 'Only a choice has options.')
    if (type !== 'number') {
      for (const key of ['min', 'max', 'step', 'unit'] as const) if (setting[key] !== undefined) issue(key, `Only a number has ${key}.`)
    } else if (setting.min !== undefined && setting.max !== undefined && setting.min > setting.max) issue('max', 'max is less than min.')
    if (setting.options && new Set(setting.options.map(option => option.value)).size !== setting.options.length) issue('options', 'Give each option a distinct value.')
    if (setting.default !== undefined) {
      const fits = type === 'choice' ? setting.options?.some(option => option.value === setting.default)
        : type === 'number' ? typeof setting.default === 'number' && numberIssue(setting, setting.default) === undefined
          : type === 'toggle' ? typeof setting.default === 'boolean' : false
      if (!fits) issue('default', type === 'text' || type === 'address' ? 'Only a choice, number or toggle has a default.' : `The default isn't a valid ${type} value.`)
    }
  })
}
type SettingRules = { type?: V1ExtensionAdapterSettingType; label: string; maxLength?: number; options?: { value: string }[]; min?: number; max?: number; step?: number; default?: string | number | boolean }
/** A setting's type. Manifests stored before HAK-233 have none, and mean `text`. */
export const adapterSettingType = (setting: { type?: V1ExtensionAdapterSettingType }): V1ExtensionAdapterSettingType => setting.type ?? 'text'
function numberIssue(setting: SettingRules, value: number) {
  if (setting.min !== undefined && value < setting.min) return `${setting.label} is at least ${setting.min}.`
  if (setting.max !== undefined && value > setting.max) return `${setting.label} is at most ${setting.max}.`
  if (setting.step !== undefined) {
    const steps = (value - (setting.min ?? 0)) / setting.step
    if (Math.abs(steps - Math.round(steps)) > 1e-9) return `${setting.label} goes in steps of ${setting.step}.`
  }
  return undefined
}
/** Reads an address the Owner typed: a URL, or a bare `host[:port]`. Undefined when it isn't one. */
export function readSettingAddress(value: string) {
  const typed = value.trim()
  if (!typed || /\s/.test(typed)) return undefined
  const url = URL.parse(typed.includes('://') ? typed : `tcp://${typed}`)
  if (!url || !url.hostname || url.username || url.password || url.hash) return undefined
  return { url, scheme: typed.includes('://') ? url.protocol.slice(0, -1) : undefined }
}
/** The value Studio starts a setting with, as text, or an empty string. */
export function adapterSettingDefault(setting: SettingRules) {
  if (adapterSettingType(setting) === 'toggle') return String(setting.default ?? false)
  return setting.default === undefined ? '' : String(setting.default)
}
/**
 * Checks one non-empty value against its setting's type. Returns why it's wrong, or undefined. Values travel as
 * text: a number as decimal digits, a toggle as `true` or `false`.
 */
export function adapterSettingValueIssue(setting: SettingRules, value: string) {
  if (value.length > (setting.maxLength ?? 256) || !v1ExtensionAdapterSettingValueSchema.safeParse(value).success) {
    return `${setting.label} is too long or has characters Haku can’t store.`
  }
  switch (adapterSettingType(setting)) {
    case 'choice': return setting.options?.some(option => option.value === value) ? undefined : `Choose one of the options for ${setting.label}.`
    case 'number': return /^-?\d+(\.\d+)?$/.test(value) ? numberIssue(setting, Number(value)) : `${setting.label} is a number.`
    case 'toggle': return value === 'true' || value === 'false' ? undefined : `${setting.label} is on or off.`
    case 'address': return readSettingAddress(value) ? undefined : `Enter ${setting.label} as an address, such as 192.168.1.20:8080 or https://nas.local.`
    default: return undefined
  }
}
/** A checked value as a runtime module sees it: a number for `number`, a boolean for `toggle`, text otherwise. */
export function parseAdapterSettingValue(setting: { type?: V1ExtensionAdapterSettingType }, value: string) {
  const type = adapterSettingType(setting)
  return type === 'number' ? Number(value) : type === 'toggle' ? value === 'true' : value
}
const distinctKeys = (settings: { key: string }[]) => new Set(settings.map(setting => setting.key)).size === settings.length
/** One value an Owner enters for a linked adapter, as the manifest's `adapter.settings` declares it. */
export const v1ExtensionAdapterSettingValueSchema = z.string().max(512).refine(value => !/[\p{Cc}\p{Cs}]/u.test(value))
export type V1ExtensionAdapterSetting = z.infer<ReturnType<typeof v1ExtensionAdapterSettingSchema>>
const artifact = z.strictObject({
  path: z.string().max(180).regex(/^(?:[a-z0-9][a-z0-9_-]*\/)*[a-z0-9][a-z0-9_.-]*\.json$/),
  sha256: extensionDigestSchema,
})
export const v1ExtensionManifestSchema = z.strictObject({
  formatVersion: z.literal(1),
  id: extensionIdSchema,
  title: extensionLabelSchema,
  repository: extensionRepositorySchema,
  version: extensionVersionSchema,
  compatibility: z.strictObject({ serverMajor: z.literal(1) }),
  widgets: z.array(artifact).max(8),
  /** Capability definitions (ADR-031) the extension adds; each name starts with the extension id. */
  capabilities: z.array(artifact).max(8).optional(),
  connector: artifact.optional(),
  /**
   * What an external adapter linked to this extension receives in `hello`: the household location, and the values of
   * the settings the Owner fills in when adding the connection, such as a service's API key. Secret values are stored
   * encrypted, like a connection's token, and never shown again.
   */
  adapter: z.strictObject({
    household: z.boolean().optional(),
    settings: z.array(v1ExtensionAdapterSettingSchema()).max(8).optional(),
  }).refine(adapter => distinctKeys(adapter.settings ?? []), { path: ['settings'], message: 'Give each setting a distinct key.' }).optional(),
  /** A module Haku runs in its sandbox (ADR-041) instead of an external adapter, and what it may reach. */
  runtime: v1ExtensionRuntimeSchema.optional(),
}).superRefine((manifest, context) => {
  const { runtime } = manifest
  if (!runtime) return
  const settings = new Map((manifest.adapter?.settings ?? []).map(setting => [setting.key, setting]))
  const issue = (path: (string | number)[], message: string) => context.addIssue({ code: 'custom', path: ['runtime', ...path], message })
  runtime.local.forEach((device, index) => {
    const setting = settings.get(device.setting)
    if (!setting) issue(['local', index, 'setting'], `Declare ${device.setting} in adapter.settings, where the Owner types the address.`)
    else if (setting.secret) issue(['local', index, 'setting'], `${device.setting} holds an address, so it can't be secret.`)
    else if (!['text', 'address'].includes(adapterSettingType(setting))) issue(['local', index, 'setting'], `${device.setting} holds an address, so make it an address setting.`)
  })
  for (const key of Object.keys(runtime.sendTo)) {
    if (!settings.get(key)?.secret) issue(['sendTo', key], `${key} is not a secret setting in adapter.settings.`)
  }
  if (runtime.location && !manifest.adapter?.household) issue(['location'], 'Set adapter.household to ask for the household location.')
  if (!runtime.location && manifest.adapter?.household) issue(['location'], 'Say how precise the household location must be, and why.')
  const sendTo = Object.entries(runtime.sendTo).map(([key, list]) => [key, list, ['sendTo', key]] as [string, string[], (string | number)[]])
  for (const found of runtimeIssues(runtime.network, runtime.local, sendTo)) issue(found.path, found.message)
  const declared = (manifest.adapter?.settings ?? []).map(setting => ({ key: setting.key, secret: setting.secret, sendTo: runtime.sendTo[setting.key] }))
  for (const found of runtimeOAuthIssues(runtime.oauth, runtime.network, declared)) issue(found.path, found.message)
})
export const v1ExtensionCatalogSchema = z.strictObject({
  formatVersion: z.literal(1),
  repositories: z.array(z.strictObject({
    repository: extensionRepositorySchema,
    title: extensionLabelSchema,
    version: extensionVersionSchema,
  })).max(100),
})

const pointer = z.array(z.union([z.string().min(1).max(80), z.int().min(0).max(100)])).max(12)
const valueFields = {
  label: extensionLabelSchema,
  value: pointer,
  unit: extensionLabelSchema.max(32).optional(),
  conversion: z.enum(['identity', 'bytesToGiB', 'millisecondsToSeconds']).default('identity'),
}
export const v1JsonConnectorSchema = z.strictObject({
  formatVersion: z.literal(1),
  kind: z.literal('http-json'),
  capability: z.literal('sensor.number.v1'),
  pollSeconds: z.int().min(5).max(30),
  mapping: z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('single'), key: extensionIdSchema, ...valueFields }),
    z.strictObject({ type: z.literal('list'), list: pointer, key: pointer.min(1), labelField: pointer.min(1).optional(), ...valueFields }),
  ]),
})
export type V1ExtensionManifest = z.infer<typeof v1ExtensionManifestSchema>
export type V1JsonConnector = z.infer<typeof v1JsonConnectorSchema>
