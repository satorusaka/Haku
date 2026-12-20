import { z } from 'zod'
import { v2ActionNameSchema, v2CapabilityNameSchema } from './v2-capabilities.ts'
import { iconNameSchema } from './icons.ts'

export const adapterV1Subprotocol = 'haku.adapter.v1'
export const adapterV1FrameBytes = 256 * 1024
export const adapterV1BatchSize = 100
export const adapterV1MaxResources = 2000

const text = (maximum: number) => z.string().min(1).max(maximum).refine(value => !/[\p{Cc}\p{Cs}]/u.test(value))
const encoder = new TextEncoder()
export const adapterV1ResourceKeySchema = text(128).refine(value => encoder.encode(value).length <= 128)
const capabilityId = z.string().regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)*\.v[1-9][0-9]*$/).max(100)
/** The standard capabilities every Haku server supports. */
export const adapterV1CapabilitySchema = z.enum(['light.power.v1', 'light.control.v1', 'light.warmth.v1', 'fan.control.v1', 'control.power.v1', 'control.level.v1', 'control.number.v1', 'control.press.v1', 'control.mode.v1', 'cover.position.v1', 'sensor.number.v1', 'sensor.state.v1', 'media.playback.v1', 'calendar.events.v1', 'climate.control.v1', 'weather.forecast.v1'])
/**
 * Any capability name: a standard one or one an installed extension defines (ADR-031). The server checks resources,
 * reports and arguments against the capabilities it supports for the connection.
 */
export const adapterV1CapabilityNameSchema = v2CapabilityNameSchema
const distinct = (ids: string[]) => new Set(ids).size === ids.length
export const adapterV1ResourceSchema = z.strictObject({
  key: adapterV1ResourceKeySchema,
  label: text(120),
  capabilities: z.array(adapterV1CapabilityNameSchema).min(1).max(16).refine(distinct),
  /** The icon the integration suggests for the resource, from the Haku icon set. Widgets with an icon setting start with it. */
  icon: iconNameSchema.optional(),
  /**
   * The provider's own icon when Haku has no Material Symbols drawing for it, such as Home Assistant's `mdi:ray-vertex`
   * (HAK-301). `icon` then holds Haku's suggestion; Studio can name the one the provider shows.
   */
  requestedIcon: z.string().regex(/^[a-z0-9]+:[a-z0-9]+(?:[-_][a-z0-9]+)*$/).max(128).optional(),
  /**
   * The provider's own colour for a calendar, as `#rrggbb`, such as a Google calendar's background colour (HAK-371).
   * Haku shows the nearest calendar colour until the Owner picks one in Studio. Ignored for other resources.
   */
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  /**
   * What kind of device the provider says it is, in its own words, such as Home Assistant's `battery`, `temperature` or
   * `energy` device class (HAK-491). Studio lists resources that suit a widget preset first by it.
   */
  deviceClass: z.string().regex(/^[a-z0-9_]{1,32}$/).optional(),
  /** The device this resource is a part of, by the device's key: a climate unit's fan mode, a player's volume (ADR-036). */
  partOf: adapterV1ResourceKeySchema.optional(),
  /**
   * Where the resource sits in pickers, lowest first, when the adapter's order means something, such as bus stops
   * nearest first. Resources without one follow, by label.
   */
  order: z.int().min(0).max(adapterV1MaxResources - 1).optional(),
}).refine(resource => resource.partOf !== resource.key, { path: ['partOf'], message: 'A resource is not a part of itself.' })
const resourceBatch = z.array(adapterV1ResourceSchema).max(adapterV1BatchSize)

const frame = z.strictObject({ v: z.literal(1), generation: z.uuid().toLowerCase(), seq: z.int().positive() })
const heartbeat = frame.extend({ type: z.enum(['ping', 'pong']), nonce: z.uuid() })
/** An action's arguments: up to 8 scalars, checked against the capability's argument schema by the server. */
export const adapterV1ArgumentsSchema = z.record(
  z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,63}$/), z.union([z.string().max(4096), z.number(), z.boolean(), z.null()]),
).refine(args => Object.keys(args).length <= 8, 'An action takes at most 8 arguments.')
export const adapterV1InvocationSchema = z.strictObject({
  invocationId: z.uuid(), key: adapterV1ResourceKeySchema, capability: adapterV1CapabilityNameSchema,
  action: v2ActionNameSchema, args: adapterV1ArgumentsSchema, expiresAt: z.iso.datetime(),
})
/**
 * A report is a JSON object. Its shape follows the capability's report schema, which the server checks with the
 * size limit before accepting it: light.power.v1 reports isOn and an optional 0-100 level (ADR-024), light.control.v1 a light's power, level, warmth and effects, fan.control.v1 a fan's power, speed, preset, oscillation and direction, sensor.number.v1
 * a numeric reading, sensor.state.v1 a state and display label, media.playback.v1 the player's state and track, calendar.events.v1 upcoming events, cover.position.v1 a cover's state, position and supported actions, climate.control.v1 a thermostat's
 * power, mode, temperatures, fan and swing, and weather.forecast.v1 the weather now and hours ahead.
 */
const report = z.record(z.string().max(64), z.json())
const key = z.strictObject({ key: adapterV1ResourceKeySchema })
const observation = key.extend({
  reportedAt: z.iso.datetime(), availability: z.enum(['ready', 'unavailable']), capability: adapterV1CapabilityNameSchema,
  value: report.nullable(),
}).refine(item => (item.availability === 'unavailable') === (item.value === null))
export const adapterV1EventSchema = frame.extend({
  type: z.literal('event'), key: adapterV1ResourceKeySchema, eventId: z.uuid(), occurredAt: z.iso.datetime(), name: z.literal('changed'),
  capability: adapterV1CapabilityNameSchema, value: report,
})

export const adapterV1FromAdapterSchema = z.discriminatedUnion('type', [
  frame.extend({
    type: z.literal('ready'), major: z.literal(1), adapterName: text(120), adapterVersion: text(64),
    providerInstanceId: z.uuid().toLowerCase(),
    capabilities: z.array(capabilityId).max(64).refine(distinct),
    /** What the provider calls itself, such as a Home Assistant location's name. Studio names a new connection after it. */
    providerName: text(80).optional(),
  }),
  frame.extend({ type: z.literal('catalog'), snapshotId: z.uuid(), batch: z.int().nonnegative(), final: z.boolean(), resources: resourceBatch }),
  frame.extend({
    type: z.literal('resources.changed'), upserts: resourceBatch, retiredKeys: z.array(adapterV1ResourceKeySchema).max(adapterV1BatchSize),
  }).refine(delta => delta.upserts.length + delta.retiredKeys.length <= adapterV1BatchSize),
  frame.extend({ type: z.literal('observations'), observations: z.array(observation).max(adapterV1BatchSize) }),
  frame.extend({ type: z.literal('baseline.end'), snapshotId: z.uuid() }),
  adapterV1EventSchema,
  frame.extend({ type: z.literal('result'), invocationId: z.uuid(), outcome: z.enum(['accepted', 'declined', 'unknown']) }),
  heartbeat,
])

/** The household's location, sent to an adapter whose extension asks for it; null while the Owner hasn't set one. */
export const adapterV1HouseholdSchema = z.strictObject({
  latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180), timeZone: z.string().min(1).max(64),
}).nullable()
export const adapterV1FromHakuSchema = z.discriminatedUnion('type', [
  frame.extend({
    type: z.literal('hello'), integrationId: z.uuid(), supportedMajors: z.tuple([z.literal(1)]),
    /** Only for a connection linked to an extension whose manifest asks for the household location. */
    household: adapterV1HouseholdSchema.optional(),
    /** Only for a connection linked to an extension that declares adapter settings: the Owner's values, by key. */
    settings: z.record(z.string().regex(/^[a-z][A-Za-z0-9]{0,31}$/), z.string().max(512))
      .refine(values => Object.keys(values).length <= 8).optional(),
  }),
  frame.extend({
    type: z.literal('invoke'), ...adapterV1InvocationSchema.shape,
  }),
  heartbeat,
])

export type AdapterV1FromAdapter = z.infer<typeof adapterV1FromAdapterSchema>
export type AdapterV1FromHaku = z.infer<typeof adapterV1FromHakuSchema>
export type AdapterV1Resource = z.infer<typeof adapterV1ResourceSchema>
export type AdapterV1Invocation = z.infer<typeof adapterV1InvocationSchema>
