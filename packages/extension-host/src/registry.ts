import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import {
  runtimeEventsSchema, runtimeHistorySchema, runtimeIssues, runtimeLiveSchema, runtimeLocalSchema, v1ExtensionConnectionSettingTypes, v1ExtensionSettingFieldSchema, connectionSettingsMax, runtimeOAuthIssues, runtimeOAuthSchema, runtimeNetworkSchema, runtimePhotosSchema, runtimePicturesSchema, runtimeRefreshSecondsSchema, runtimeSettingKeySchema, runtimeStorageBytesSchema,
} from '@haku/contracts'
import type { V1ExtensionManifest } from '@haku/contracts'
import { z } from 'zod'

/**
 * What a runtime module may do (ADR-041), in the server's own shape. An installed extension's manifest `runtime` block
 * becomes one with `runtimeDeclarationFromManifest`; the development registry writes it directly.
 */
export const runtimeDeclarationSchema = z.strictObject({
  refreshSeconds: runtimeRefreshSecondsSchema.default(30),
  /** Values arrive over the module's connections, so they are fresh while those are up and are not refreshed on a timer (HAK-562).
   * With `used`, only those of resources in use: Haku calls `follow` with their keys (HAK-564). */
  live: runtimeLiveSchema.default(false),
  network: runtimeNetworkSchema.default([]),
  local: runtimeLocalSchema.default([]),
  household: z.enum(['none', 'coarse', 'precise']).default('none'),
  settings: z.array(z.strictObject({
    key: runtimeSettingKeySchema,
    /** With `multiple`, `search` and `fields`, the shape its value reaches the module in: see `parseConnectionSettingValue`. */
    type: z.enum(v1ExtensionConnectionSettingTypes).default('text'),
    multiple: z.boolean().optional(),
    search: z.boolean().optional(),
    fields: z.array(v1ExtensionSettingFieldSchema).optional(),
    secret: z.boolean().default(false),
    /** Public hosts from `network`, or `local:<setting>` for a local device, that may receive this secret. */
    sendTo: z.array(z.string().min(1).max(253)).max(8).default([]),
  })).max(connectionSettingsMax).default([]),
  storageBytes: runtimeStorageBytesSchema.default(1024 * 1024),
  actions: z.boolean().default(false),
  /** The secret setting that holds the API key the connection signs in with (HAK-540). */
  apiKey: runtimeSettingKeySchema.optional(),
  /** OAuth 2 sign-in (HAK-212). The client settings are among `settings`. */
  oauth: runtimeOAuthSchema.optional(),
  /** Bounded history the module can fetch from its provider (HAK-211). */
  history: runtimeHistorySchema.default([]),
  /** Whether the module answers for any calendar dates (HAK-553). */
  calendar: z.boolean().default(false),
  /** Host event kinds the module may raise (HAK-264). */
  events: runtimeEventsSchema.default([]),
  /** Photos the module offers (HAK-542). */
  photos: runtimePhotosSchema.optional(),
  /** Pictures from any public website (HAK-614). */
  pictures: runtimePicturesSchema.optional(),
}).superRefine((runtime, context) => {
  runtime.settings.forEach((setting, index) => {
    if (!setting.secret && setting.sendTo.length) context.addIssue({ code: 'custom', path: ['settings', index, 'sendTo'], message: 'Only a secret setting has sendTo.' })
  })
  if (runtime.apiKey && !runtime.settings.some(setting => setting.key === runtime.apiKey && setting.secret)) {
    context.addIssue({ code: 'custom', path: ['apiKey'], message: `${runtime.apiKey} is not a secret setting.` })
  }
  const sendTo = runtime.settings.map((setting, index) => [setting.key, setting.sendTo, ['settings', index, 'sendTo']] as [string, string[], (string | number)[]])
  for (const issue of runtimeIssues(runtime.network, runtime.local, sendTo)) context.addIssue({ code: 'custom', ...issue })
  for (const issue of runtimeOAuthIssues(runtime.oauth, runtime.network, runtime.local, runtime.settings)) context.addIssue({ code: 'custom', ...issue })
})
export type RuntimeDeclaration = z.infer<typeof runtimeDeclarationSchema>

const registrySchema = z.strictObject({
  modules: z.record(z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/), z.strictObject({
    /** A script that sets `globalThis.__module` to an object with `catalog`, `refresh` and optionally `invoke`. */
    module: z.string().min(1),
    runtime: runtimeDeclarationSchema,
    /** SHA-256 fingerprints of self-signed certificates the Owner trusts, by origin. */
    trustedCertificates: z.record(z.string(), z.string().regex(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/)).default({}),
  })).refine(modules => Object.keys(modules).length <= 32),
})

export type RuntimeModuleDefinition = { name: string; code: string; runtime: RuntimeDeclaration; trustedCertificates: Record<string, string> }
export type RuntimeModuleRegistry = ReadonlyMap<string, RuntimeModuleDefinition>

/** The declaration an installed extension's manifest makes, with its settings taken from `connection.settings`. */
export function runtimeDeclarationFromManifest(manifest: V1ExtensionManifest): RuntimeDeclaration | undefined {
  const { runtime } = manifest
  if (!runtime) return undefined
  return runtimeDeclarationSchema.parse({
    refreshSeconds: runtime.refreshSeconds, live: runtime.live, network: runtime.network, local: runtime.local,
    household: runtime.location?.precision ?? 'none',
    settings: (manifest.connection?.settings ?? []).map(setting => ({ key: setting.key, type: setting.type ?? 'text', multiple: setting.multiple, search: setting.search, fields: setting.fields, secret: setting.secret, sendTo: runtime.sendTo[setting.key] ?? [] })),
    storageBytes: runtime.storageBytes, actions: runtime.actions, apiKey: manifest.connection?.apiKey?.setting, oauth: runtime.oauth, history: runtime.history, calendar: runtime.calendar, events: runtime.events, photos: runtime.photos, pictures: runtime.pictures,
  })
}

/** The endpoint of a connection that runs a registered module. */
export const runtimeEndpointProtocol = 'haku-runtime:'
export const isRuntimeEndpoint = (endpoint: string) => URL.parse(endpoint)?.protocol === runtimeEndpointProtocol

/**
 * Reads the development registry: a JSON file naming runtime modules and what each may do. A temporary stand-in for
 * the extension manifest's `runtime` block, so the runtime can be built and tried before SDK Milestone 1.
 * Module paths are relative to the file. Throws with the reason when the file is invalid.
 */
export function loadRuntimeModuleRegistry(path: string): RuntimeModuleRegistry {
  const parsed = registrySchema.safeParse(JSON.parse(readFileSync(path, 'utf8')))
  if (!parsed.success) throw new Error(`HAKU_EXTENSION_RUNTIME_DEV: ${z.prettifyError(parsed.error)}`)
  const modules = new Map<string, RuntimeModuleDefinition>()
  for (const [name, entry] of Object.entries(parsed.data.modules)) {
    const code = readFileSync(resolve(dirname(path), entry.module), 'utf8')
    if (Buffer.byteLength(code) > 1024 * 1024) throw new Error(`HAKU_EXTENSION_RUNTIME_DEV: the ${name} module is over 1 MiB.`)
    modules.set(name, { name, code, runtime: entry.runtime, trustedCertificates: entry.trustedCertificates })
  }
  return modules
}
