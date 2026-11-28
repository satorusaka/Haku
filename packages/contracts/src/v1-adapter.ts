import { z } from 'zod'

export const adapterV1Subprotocol = 'haku.adapter.v1'
export const adapterV1FrameBytes = 256 * 1024
export const adapterV1BatchSize = 100
export const adapterV1MaxResources = 2000

const text = (maximum: number) => z.string().min(1).max(maximum).refine(value => !/[\p{Cc}\p{Cs}]/u.test(value))
const encoder = new TextEncoder()
export const adapterV1ResourceKeySchema = text(128).refine(value => encoder.encode(value).length <= 128)
const capabilityId = z.string().regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)*\.v[1-9][0-9]*$/).max(100)
export const adapterV1CapabilitySchema = z.enum(['light.power.v1', 'sensor.number.v1'])
const distinct = (ids: string[]) => new Set(ids).size === ids.length
export const adapterV1ResourceSchema = z.strictObject({
  key: adapterV1ResourceKeySchema,
  label: text(120),
  capabilities: z.array(adapterV1CapabilitySchema).min(1).max(16).refine(distinct),
})
const resourceBatch = z.array(adapterV1ResourceSchema).max(adapterV1BatchSize)

const frame = z.strictObject({ v: z.literal(1), generation: z.uuid().toLowerCase(), seq: z.int().positive() })
const heartbeat = frame.extend({ type: z.enum(['ping', 'pong']), nonce: z.uuid() })
const light = z.strictObject({ isOn: z.boolean() })
// A light reports its power and, when the provider knows it, its brightness as a 0-100 level (ADR-024).
const lightReport = light.extend({ level: z.int().min(0).max(100).optional() })
export const adapterV1InvocationSchema = z.strictObject({
  invocationId: z.uuid(), key: adapterV1ResourceKeySchema, capability: z.literal('light.power.v1'),
  action: z.literal('setPower'), args: light, expiresAt: z.iso.datetime(),
})
const sensor = z.strictObject({ value: z.number(), unit: text(32).optional() })
const key = z.strictObject({ key: adapterV1ResourceKeySchema })
const observation = key.extend({ reportedAt: z.iso.datetime(), availability: z.enum(['ready', 'unavailable']) })
const observed = (report: { availability: 'ready' | 'unavailable'; value: unknown }) =>
  (report.availability === 'unavailable') === (report.value === null)
const observations = z.discriminatedUnion('capability', [
  observation.extend({ capability: z.literal('light.power.v1'), value: lightReport.nullable() }).refine(observed),
  observation.extend({ capability: z.literal('sensor.number.v1'), value: sensor.nullable() }).refine(observed),
])
const changeEvent = frame.extend({
  type: z.literal('event'), key: adapterV1ResourceKeySchema, eventId: z.uuid(), occurredAt: z.iso.datetime(), name: z.literal('changed'),
})
export const adapterV1EventSchema = z.discriminatedUnion('capability', [
  changeEvent.extend({ capability: z.literal('light.power.v1'), value: lightReport }),
  changeEvent.extend({ capability: z.literal('sensor.number.v1'), value: sensor }),
])

export const adapterV1FromAdapterSchema = z.discriminatedUnion('type', [
  frame.extend({
    type: z.literal('ready'), major: z.literal(1), adapterName: text(120), adapterVersion: text(64),
    providerInstanceId: z.uuid().toLowerCase(),
    capabilities: z.array(capabilityId).max(64).refine(distinct),
  }),
  frame.extend({ type: z.literal('catalog'), snapshotId: z.uuid(), batch: z.int().nonnegative(), final: z.boolean(), resources: resourceBatch }),
  frame.extend({
    type: z.literal('resources.changed'), upserts: resourceBatch, retiredKeys: z.array(adapterV1ResourceKeySchema).max(adapterV1BatchSize),
  }).refine(delta => delta.upserts.length + delta.retiredKeys.length <= adapterV1BatchSize),
  frame.extend({ type: z.literal('observations'), observations: z.array(observations).max(adapterV1BatchSize) }),
  frame.extend({ type: z.literal('baseline.end'), snapshotId: z.uuid() }),
  adapterV1EventSchema,
  frame.extend({ type: z.literal('result'), invocationId: z.uuid(), outcome: z.enum(['accepted', 'declined', 'unknown']) }),
  heartbeat,
])

export const adapterV1FromHakuSchema = z.discriminatedUnion('type', [
  frame.extend({ type: z.literal('hello'), integrationId: z.uuid(), supportedMajors: z.tuple([z.literal(1)]) }),
  frame.extend({
    type: z.literal('invoke'), ...adapterV1InvocationSchema.shape,
  }),
  heartbeat,
])

export type AdapterV1FromAdapter = z.infer<typeof adapterV1FromAdapterSchema>
export type AdapterV1FromHaku = z.infer<typeof adapterV1FromHakuSchema>
export type AdapterV1Resource = z.infer<typeof adapterV1ResourceSchema>
export type AdapterV1Invocation = z.infer<typeof adapterV1InvocationSchema>
