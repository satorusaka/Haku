import { z } from 'zod'
import { v1ConfigurationSchema } from './v1-publication.ts'
import { v1WidgetPackageSchema } from './v1-widgets.ts'

export const v1SnapshotMaxBytes = 512 * 1024
const id = z.uuid()
const key = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/)
const receivedAt = z.iso.datetime().nullable()
const value = z.union([
  z.strictObject({ isOn: z.boolean() }),
  z.strictObject({ value: z.number(), unit: z.string().max(32).optional() }),
])
const inputState = z.discriminatedUnion('availability', [
  z.strictObject({ availability: z.enum(['ready', 'stale']), value, receivedAt: z.iso.datetime() }),
  z.strictObject({ availability: z.literal('unavailable'), value: z.null(), receivedAt }),
])
const widgetState = z.strictObject({
  instanceId: id,
  inputs: z.record(key, inputState).refine(inputs => Object.keys(inputs).length <= 32),
  grantedActions: z.array(z.strictObject({ inputKey: key, action: z.literal('setPower') })).max(16),
})
const version = z.strictObject({
  id,
  definitionId: id,
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  package: v1WidgetPackageSchema,
  createdAt: z.iso.datetime(),
})
const navigation = z.strictObject({ revisionId: id, navigationId: id, pageId: z.string().min(1).max(128), expiresAt: z.iso.datetime() })

export const v1RuntimeSnapshotSchema = z.strictObject({
  revisionId: id,
  projectionVersion: z.int().nonnegative(),
  configuration: v1ConfigurationSchema,
  definitions: z.array(version).max(100),
  widgets: z.array(widgetState).max(100),
  navigation: navigation.nullable(),
})
export type V1RuntimeSnapshot = z.infer<typeof v1RuntimeSnapshotSchema>
export type V1RuntimeWidgetState = z.infer<typeof widgetState>
export type V1RuntimeInputState = z.infer<typeof inputState>
