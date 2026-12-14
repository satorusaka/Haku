import { z } from 'zod'
import { runtimeIssues, runtimeOAuthIssues, v1ExtensionRuntimeSchema } from './v1-extension-runtime.ts'

export const extensionRepositorySchema = z.string().max(140)
  .regex(/^[a-z0-9](?:[a-z0-9-]{0,38})\/[a-z0-9][a-z0-9_.-]{0,99}$/)
export const extensionVersionSchema = z.string().max(64)
  .regex(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[a-z0-9]+(?:[.-][a-z0-9]+)*)?$/)
export const extensionDigestSchema = z.string().regex(/^[a-f0-9]{64}$/)
export const extensionIdSchema = z.string().max(80).regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)+$/)
export const extensionLabelSchema = z.string().min(1).max(120).refine(text => !/[\p{Cc}\p{Cs}]/u.test(text))
function v1ExtensionAdapterSettingSchema() {
  return z.strictObject({
    key: z.string().regex(/^[a-z][A-Za-z0-9]{0,31}$/),
    label: extensionLabelSchema.max(64),
    /** Stored encrypted and never returned: a password field in Studio. */
    secret: z.boolean().default(false),
    required: z.boolean().default(true),
    maxLength: z.int().min(1).max(512).default(256),
  })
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
