import { z } from 'zod'

// What a runtime module may do (ADR-041, HAK-204). Shared by the extension manifest's `runtime` block and the server's
// development registry, so both check the same rules.

export const runtimeHostSchema = z.string().min(1).max(253)
  .regex(/^(?=.*[a-z])[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/)
export const runtimeSettingKeySchema = z.string().regex(/^[a-z][A-Za-z0-9]{0,31}$/)
export const runtimeProtocols = ['http', 'https', 'ws', 'wss', 'mqtt', 'mqtts', 'tcp', 'udp'] as const
const purpose = z.string().min(1).max(200)

/** An MQTT topic filter: `+` fills one whole level, `#` only the last. */
export function validTopicFilter(filter: string) {
  const levels = filter.split('/')
  return levels.every((level, index) => level === '#' ? index === levels.length - 1 : level === '+' || !/[+#]/.test(level))
}

export const runtimeNetworkSchema = z.array(z.strictObject({ host: runtimeHostSchema, purpose })).max(32)
export const runtimeLocalSchema = z.array(z.strictObject({
  /** The setting where the Owner types the device's address. */
  setting: runtimeSettingKeySchema,
  protocols: z.array(z.enum(runtimeProtocols)).min(1),
  /** Ports the module may use on the device besides the one the Owner typed, such as 3493 for NUT or 161 for SNMP. */
  ports: z.array(z.int().min(1).max(65_535)).max(8).default([]),
  /** MQTT topic filters the module may subscribe and publish to. */
  topics: z.array(z.string().min(1).max(256).regex(/^[^\u0000]+$/)).max(32).default([]),
  purpose,
})).max(8)
export const runtimeRefreshSecondsSchema = z.int().min(15).max(86_400)
export const runtimeStorageBytesSchema = z.int().min(0).max(16 * 1024 * 1024)

type Issue = { path: (string | number)[]; message: string }
/** The checks both shapes share: MQTT topics, and secrets sent only to declared destinations. */
export function runtimeIssues(
  network: { host: string }[], local: z.infer<typeof runtimeLocalSchema>, sendTo: [key: string, destinations: string[], path: (string | number)[]][],
) {
  const issues: Issue[] = []
  local.forEach((device, index) => {
    const mqtt = device.protocols.some(protocol => protocol === 'mqtt' || protocol === 'mqtts')
    if (device.topics.length && !mqtt) issues.push({ path: ['local', index, 'topics'], message: 'Only an mqtt device has topics.' })
    if (mqtt && !device.topics.length) issues.push({ path: ['local', index, 'topics'], message: 'An mqtt device declares its topics.' })
    device.topics.forEach((topic, at) => {
      if (!validTopicFilter(topic)) issues.push({ path: ['local', index, 'topics', at], message: `${topic} is not a valid topic filter.` })
    })
  })
  const destinations = new Set([...network.map(entry => entry.host), ...local.map(device => `local:${device.setting}`)])
  for (const [, list, path] of sendTo) {
    for (const destination of list) {
      if (!destinations.has(destination)) issues.push({ path, message: `${destination} is not a declared host or device.` })
    }
  }
  return issues
}

/**
 * The manifest's `runtime` block: the extension ships a module that Haku runs in its sandbox. Settings come from
 * `adapter.settings`; `sendTo` names where each secret setting may go, and `location` asks for the household location.
 */
export const v1ExtensionRuntimeSchema = z.strictObject({
  module: z.strictObject({
    path: z.string().max(180).regex(/^(?:[a-z0-9][a-z0-9_-]*\/)*[a-z0-9][a-z0-9_.-]*\.m?js$/),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
  }),
  refreshSeconds: runtimeRefreshSecondsSchema.default(30),
  network: runtimeNetworkSchema.default([]),
  local: runtimeLocalSchema.default([]),
  location: z.strictObject({ precision: z.enum(['coarse', 'precise']), purpose }).optional(),
  sendTo: z.record(runtimeSettingKeySchema, z.array(z.string().min(1).max(253)).max(8)).default({}),
  storageBytes: runtimeStorageBytesSchema.default(1024 * 1024),
  actions: z.boolean().default(false),
})
export type V1ExtensionRuntime = z.infer<typeof v1ExtensionRuntimeSchema>
