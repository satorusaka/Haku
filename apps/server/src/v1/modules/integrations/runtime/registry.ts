import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { z } from 'zod'

const host = z.string().min(1).max(253).regex(/^(?=.*[a-z])[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/)
/** An MQTT topic filter: `+` fills one whole level, `#` only the last. */
export function validTopicFilter(filter: string) {
  const levels = filter.split('/')
  return levels.every((level, index) => level === '#' ? index === levels.length - 1 : level === '+' || !/[+#]/.test(level))
}
const settingKey = z.string().regex(/^[a-z][A-Za-z0-9]{0,31}$/)

/**
 * What a runtime module may do (ADR-041). The same shape as the `runtime` block planned for the v3 extension manifest
 * (HAK-204); until that lands it comes from the server's development registry.
 */
export const runtimeDeclarationSchema = z.strictObject({
  refreshSeconds: z.int().min(15).max(86_400).default(30),
  network: z.array(z.strictObject({ host, purpose: z.string().min(1).max(200) })).max(32).default([]),
  local: z.array(z.strictObject({
    setting: settingKey,
    protocols: z.array(z.enum(['http', 'https', 'ws', 'wss', 'mqtt', 'mqtts', 'tcp', 'udp'])).min(1),
    /** Ports the module may use on the device besides the one the Owner typed, such as 3493 for NUT or 161 for SNMP. */
    ports: z.array(z.int().min(1).max(65_535)).max(8).default([]),
    /** MQTT topic filters the module may subscribe and publish to. */
    topics: z.array(z.string().min(1).max(256).regex(/^[^\u0000]+$/)).max(32).default([]),
    purpose: z.string().min(1).max(200),
  })).max(8).default([]),
  household: z.enum(['none', 'coarse', 'precise']).default('none'),
  settings: z.array(z.strictObject({
    key: settingKey,
    secret: z.boolean().default(false),
    /** Public hosts from `network`, or `local:<setting>` for a local device, that may receive this secret. */
    sendTo: z.array(z.string().min(1).max(253)).max(8).default([]),
  })).max(8).default([]),
  storageBytes: z.int().min(0).max(16 * 1024 * 1024).default(1024 * 1024),
  actions: z.boolean().default(false),
}).superRefine((runtime, context) => {
  runtime.local.forEach((device, index) => {
    const mqtt = device.protocols.some(protocol => protocol === 'mqtt' || protocol === 'mqtts')
    if (device.topics.length && !mqtt) context.addIssue({ code: 'custom', path: ['local', index, 'topics'], message: 'Only an mqtt device has topics.' })
    if (mqtt && !device.topics.length) context.addIssue({ code: 'custom', path: ['local', index, 'topics'], message: 'An mqtt device declares its topics.' })
    device.topics.forEach((topic, at) => {
      if (!validTopicFilter(topic)) context.addIssue({ code: 'custom', path: ['local', index, 'topics', at], message: `${topic} is not a valid topic filter.` })
    })
  })
  const destinations = new Set([...runtime.network.map(entry => entry.host), ...runtime.local.map(device => `local:${device.setting}`)])
  runtime.settings.forEach((setting, index) => {
    if (!setting.secret && setting.sendTo.length) context.addIssue({ code: 'custom', path: ['settings', index, 'sendTo'], message: 'Only a secret setting has sendTo.' })
    for (const destination of setting.sendTo) {
      if (!destinations.has(destination)) context.addIssue({ code: 'custom', path: ['settings', index, 'sendTo'], message: `${destination} is not a declared host or device.` })
    }
  })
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

/** The endpoint an external connection uses to run a registered module instead of dialing an adapter. */
export const runtimeEndpointProtocol = 'haku-runtime:'
export const isRuntimeEndpoint = (endpoint: string) => URL.parse(endpoint)?.protocol === runtimeEndpointProtocol

/**
 * Reads the development registry: a JSON file naming runtime modules and what each may do. A temporary stand-in for
 * the v3 extension manifest's `runtime` block, so the runtime can be built and tried before SDK v3 Milestone 1.
 * Module paths are relative to the file. Throws with the reason when the file is invalid.
 */
export function loadRuntimeModuleRegistry(path: string): RuntimeModuleRegistry {
  const parsed = registrySchema.safeParse(JSON.parse(readFileSync(path, 'utf8')))
  if (!parsed.success) throw new Error(`HAKU_V1_EXTENSION_RUNTIME_DEV: ${z.prettifyError(parsed.error)}`)
  const modules = new Map<string, RuntimeModuleDefinition>()
  for (const [name, entry] of Object.entries(parsed.data.modules)) {
    const code = readFileSync(resolve(dirname(path), entry.module), 'utf8')
    if (Buffer.byteLength(code) > 1024 * 1024) throw new Error(`HAKU_V1_EXTENSION_RUNTIME_DEV: the ${name} module is over 1 MiB.`)
    modules.set(name, { name, code, runtime: entry.runtime, trustedCertificates: entry.trustedCertificates })
  }
  return modules
}
