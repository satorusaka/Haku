import { z } from 'zod'

export const extensionRepositorySchema = z.string().max(140)
  .regex(/^[a-z0-9](?:[a-z0-9-]{0,38})\/[a-z0-9][a-z0-9_.-]{0,99}$/)
export const extensionVersionSchema = z.string().max(64)
  .regex(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[a-z0-9]+(?:[.-][a-z0-9]+)*)?$/)
export const extensionDigestSchema = z.string().regex(/^[a-f0-9]{64}$/)
export const extensionIdSchema = z.string().max(80).regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)+$/)
export const extensionLabelSchema = z.string().min(1).max(120).refine(text => !/[\p{Cc}\p{Cs}]/u.test(text))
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
