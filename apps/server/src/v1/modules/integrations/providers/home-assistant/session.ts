import { createHash, randomUUID } from 'node:crypto'
import { providerBatchSize, providerInvocationSchema, providerMaxResources, providerResourceSchema, homeAssistantKindOf, materialForMdi, readHomeAssistantSettings, v2WeatherConditions } from '@haku/contracts'
import type { ProviderFrame, ProviderInvocation, ProviderResource } from '@haku/contracts'
import { eventDays, overlaps } from '@haku/contracts/v3'
import type { CalendarIssue, CalendarRangeEvent, CalendarRangeReport, CivilRange } from '@haku/contracts/v3'
import { z, ZodError } from 'zod'
import type { HistoryRequest } from '@haku/contracts/v3'
import { historyCapabilitiesOf, historyDelta, historyEnvelope, historySample, historyState, homeAssistantHistory } from './history.ts'
import type { RuntimeHistoryOutcome } from '@haku/extension-host/history'
import { HaRejected, HaSocket } from '../../../../../platform/home-assistant-socket.ts'
import { ProviderProtocolError } from '../../provider-ingress.ts'
import { dialHomeAssistantSocket, resolveHomeAssistantHttp } from '../../endpoint-policy.ts'
import { readHttpImage } from '../../bounded-http.ts'
import { HomeAssistantSignInRejected, homeAssistantAccessTokens, keepAliveMs } from './oauth.ts'
import { controlAvailable, controlCapabilities, controlDomains, controlIcon, controlLevel, lightDims, controlMode, controlNumber, controlPower, controlPress, controlReport, controlService, groupMembers } from './controls.ts'
import type { ProviderEvent, ProviderSessionOutcome } from '../../provider-events.ts'
import { coverActs, coverPosition as cover, coverReport, coverService } from './covers.ts'
import { fanControl, fanControlReport, fanControlService } from './fans.ts'
import { lightControl, lightControlReport, lightControlService, lightWarms, lightWarmth, lightWarmthReport } from './lights.ts'
import { deviceParts, modeIcons, partReport, partService, type ClimateTarget, type DevicePart, type ModeIcons } from './parts.ts'
import { isSensor, isSensorCapability, sensorCapabilities, sensorIcon, sensorNumber, sensorReport, sensorState } from './sensors.ts'

/** The same shape as the runtime's CalendarRangeOutcome; a transport doesn't import the runtime. */
type CalendarRangeOutcome = { report: CalendarRangeReport; issue?: undefined } | { report?: undefined; issue: CalendarIssue }

const light = 'light.power.v1'
const media = 'media.playback.v1'
const calendar = 'calendar.events.v1'
/** Exact civil dates on request (HAK-327, doc 25). Never pushed: a host asks for the dates a placed widget shows. */
const calendarRange = 'calendar.range.v1'
const climate = 'climate.control.v1'
const weather = 'weather.forecast.v1'
/** The Home Assistant entity domains Haku maps, and the capability each reports. */
const domains: Readonly<Record<string, string>> = { light, media_player: media, calendar, climate, weather, cover }
/** Capabilities whose report Haku fetches from a service (an event list, a forecast) rather than reading it from the state. */
const fetched = new Set([calendar, weather])
const startupDeadlineMs = 8000
const refreshIntervalMs = 20000
const numericReportIntervalMs = 2000
const calendarIntervalMs = 5 * 60 * 1000
const dayMs = 24 * 60 * 60 * 1000
const calendarRequestMs = 3000
const maximumHomeAssistantEntries = 2 * providerMaxResources
const maximumInvocations = 8
const maximumPendingEvents = 256
const requestDeadlineMs = 4000
// How long an entity Home Assistant removed may stay away, as it does while its integration reloads, before the catalog is
// read again and the entity's resource retired (HAK-528).
const reloadGraceMs = 2 * 60 * 1000
const preDispatchRejections = new Set(['unauthorized', 'not_found', 'invalid_format'])
const haId = z.string().regex(/^[0-9a-fA-F]{32}$/).toLowerCase()
const providerUser = z.object({ id: haId.transform(id => `${id.slice(0, 8)}-${id.slice(8, 12)}-${id.slice(12, 16)}-${id.slice(16, 20)}-${id.slice(20)}`).pipe(z.uuid()) })
const entityId = z.string().max(255).regex(/^[a-z0-9_]+\.[a-z0-9_]+$/)
const registryEntry = z.object({
  id: haId, entity_id: entityId, disabled_by: z.string().nullable(),
  entity_category: z.string().nullish(), hidden_by: z.string().nullish(),
  // Where the entity sits, for the Settings tab's areas, labels and names (HAK-390). An entity without its own area takes its device's.
  area_id: z.string().max(255).nullish().catch(undefined), device_id: z.string().max(255).nullish().catch(undefined),
  labels: z.array(z.string().max(255)).max(64).nullish().catch(undefined),
})
const registrySchema = z.array(registryEntry).max(maximumHomeAssistantEntries)
const namedSchema = (id: 'area_id' | 'label_id') => z.array(z.object({ [id]: z.string().min(1).max(64), name: z.string().trim().min(1).max(120) })
  .transform(item => ({ id: item[id] as string, name: item.name }))).max(maximumHomeAssistantEntries)
const deviceSchema = z.array(z.object({ id: z.string().max(255), area_id: z.string().max(255).nullish() })).max(maximumHomeAssistantEntries)
const precisionSchema = z.int().nonnegative()
const displayRegistrySchema = z.object({
  entities: z.array(z.object({ ei: entityId, dp: precisionSchema.optional().catch(undefined) })).max(maximumHomeAssistantEntries),
})
const sensorOptionsSchema = z.object({ options: z.object({ sensor: z.object({
  display_precision: precisionSchema.nullish().catch(undefined), suggested_display_precision: precisionSchema.nullish().catch(undefined),
}).optional() }).nullish() })
const registryEvent = z.object({
  event_type: z.literal('entity_registry_updated'),
  data: z.object({ action: z.enum(['create', 'update', 'remove']), entity_id: entityId, changes: z.record(z.string(), z.unknown()).optional() }),
})
const state = z.object({
  entity_id: entityId,
  // Home Assistant counts Unicode code points, which can take two UTF-16 units each.
  state: z.string().max(510),
  last_updated: z.iso.datetime({ offset: true }),
  // When the state last changed, as opposed to an attribute: a cover's "Open · 12 min".
  last_changed: z.iso.datetime({ offset: true }).optional().catch(undefined),
  attributes: z.object({
    friendly_name: z.unknown().optional(), icon: z.unknown().optional(), brightness: z.unknown().optional(), supported_features: z.unknown().optional(),
    media_title: z.unknown().optional(), media_artist: z.unknown().optional(), media_album_name: z.unknown().optional(),
    source: z.unknown().optional(), app_name: z.unknown().optional(), entity_picture: z.unknown().optional(),
    media_duration: z.unknown().optional(), media_position: z.unknown().optional(), media_position_updated_at: z.unknown().optional(),
    volume_level: z.unknown().optional(), is_volume_muted: z.unknown().optional(),
    shuffle: z.unknown().optional(), repeat: z.unknown().optional(), source_list: z.unknown().optional(),
    oscillating: z.unknown().optional(), direction: z.unknown().optional(), percentage_step: z.unknown().optional(),
    hvac_modes: z.unknown().optional(), hvac_action: z.unknown().optional(), current_temperature: z.unknown().optional(),
    temperature: z.unknown().optional(), min_temp: z.unknown().optional(), max_temp: z.unknown().optional(),
    target_temp_step: z.unknown().optional(), fan_mode: z.unknown().optional(), fan_modes: z.unknown().optional(),
    swing_mode: z.unknown().optional(), swing_modes: z.unknown().optional(),
    preset_mode: z.unknown().optional(), preset_modes: z.unknown().optional(),
    swing_horizontal_mode: z.unknown().optional(), swing_horizontal_modes: z.unknown().optional(),
    temperature_unit: z.unknown().optional(), humidity: z.unknown().optional(), apparent_temperature: z.unknown().optional(),
    wind_speed: z.unknown().optional(), wind_speed_unit: z.unknown().optional(), wind_bearing: z.unknown().optional(), uv_index: z.unknown().optional(),
    // Generic controls (ADR-033).
    supported_color_modes: z.unknown().optional(), color_mode: z.unknown().optional(), color_temp_kelvin: z.unknown().optional(),
    min_color_temp_kelvin: z.unknown().optional(), max_color_temp_kelvin: z.unknown().optional(), effect: z.unknown().optional(),
    effect_list: z.unknown().optional(), entity_id: z.unknown().optional(), percentage: z.unknown().optional(), current_position: z.unknown().optional(),
    min: z.unknown().optional(), max: z.unknown().optional(), step: z.unknown().optional(),
    unit_of_measurement: z.unknown().optional(), options: z.unknown().optional(),
    state_class: z.unknown().optional(), device_class: z.unknown().optional(),
  }),
})
const statesSchema = z.array(state).max(maximumHomeAssistantEntries)
const stateEvent = z.object({
  event_type: z.literal('state_changed'),
  data: z.object({ entity_id: entityId, new_state: state.nullable(), old_state: state.nullable().optional() }),
})
type HomeAssistantState = z.infer<typeof state>
type QueuedState = { state: HomeAssistantState | null; refreshed: boolean }
type Observation = Extract<ProviderFrame, { type: 'observations' }>['observations'][number]
type HomeAssistantResource = {
  descriptor: ProviderResource; capability: string; observedAt: string; eventAt: string; available: boolean
  /** The parts the entity offers, each a resource of its own (ADR-036). Kept while the entity is unavailable. */
  parts: DevicePart[]
  state: HomeAssistantState; events?: { value: ReturnType<typeof calendarReport> | ReturnType<typeof weatherReport>; json: string }
  nextNumericAt?: number
}
type ChangeEvent = Omit<Extract<ProviderEvent, { type: 'event' }>, 'seq'>
type InvocationOutcome = Extract<ProviderEvent, { type: 'result' }>['outcome']

function capabilityOf(id: string) {
  const domain = id.slice(0, id.indexOf('.'))
  return Object.hasOwn(domains, domain) ? domains[domain] : undefined
}

/** Whether Haku maps the entity's domain at all: a domain with its own capability, or one with generic controls (ADR-033). */
function mapped(id: string) {
  return isSensor(id) || capabilityOf(id) !== undefined || controlDomains.has(id.slice(0, id.indexOf('.')))
}

/**
 * Every capability an entity reports, its primary one first. A light reports light.control.v1 first (ADR-033
 * amendment, lights), then light.power.v1 for the widgets placed before ADR-033, then the generic controls
 * (control.level.v1 only when it dims).
 */
function capabilitiesOf(value: HomeAssistantState, previous?: string): string[] {
  const own = ownCapabilitiesOf(value, previous)
  // HAK-328: numeric sensors, binary sensors and covers also offer recorder history, read on request.
  return [...own, ...historyCapabilitiesOf(value, own)]
}

function ownCapabilitiesOf(value: HomeAssistantState, previous?: string): string[] {
  if (isSensor(value.entity_id)) return sensorCapabilities(value, previous)
  const own = capabilityOf(value.entity_id)
  if (own === light) return [lightControl, light, ...(lightWarms(value) ? [lightWarmth] : []), ...controlCapabilities(value)]
  // A fan reports fan.control.v1 first (ADR-033 amendment, fans), then the generic controls Switches and Sliders bind to.
  if (value.entity_id.startsWith('fan.')) return [fanControl, ...controlCapabilities(value)]
  // A cover reports cover.position.v1 first, then the generic controls the Sliders and Switches placed before it bind to.
  if (own === cover) return coverActs(value) ? [cover, ...controlCapabilities(value)] : []
  if (own === calendar) return [calendar, calendarRange]
  return own ? [own] : controlCapabilities(value)
}

function reportsPower(value: HomeAssistantState | null) {
  return value?.state === 'on' || value?.state === 'off'
}

/** Whether an entity's state can be reported: a light that is on or off, or any other entity Home Assistant can reach. */
function available(value: HomeAssistantState | null) {
  if (!value) return false
  if (capabilityOf(value.entity_id) === light) return reportsPower(value)
  if (!capabilityOf(value.entity_id)) return controlAvailable(value)
  return value.state !== 'unavailable' && value.state !== 'unknown'
}

function registryPrecision(value: unknown) {
  const options = sensorOptionsSchema.safeParse(value).data?.options?.sensor
  return options?.display_precision ?? options?.suggested_display_precision ?? undefined
}

function reportedTime(value: string) {
  const milliseconds = new Date(value).toISOString().slice(0, -1)
  const fraction = value.match(/\.(\d+)/)?.[1] ?? ''
  return milliseconds + fraction.padEnd(6, '0').slice(3, 6) + 'Z'
}

/** Home Assistant reports brightness as 0-255 while a dimmable light is on; Haku reports it as a 0-100 level (ADR-024). */
function lightReport(value: HomeAssistantState): { isOn: boolean; level?: number } {
  const isOn = value.state === 'on'
  const brightness = value.attributes.brightness
  if (isOn && typeof brightness === 'number' && Number.isFinite(brightness) && brightness >= 0 && brightness <= 255) {
    return { isOn, level: Math.round(brightness / 255 * 100) }
  }
  // Off, a light that dims reads level 0, as light.control.v1 does, so its brightness slider can turn it on (HAK-276).
  return !isOn && lightDims(value) ? { isOn, level: 0 } : { isOn }
}

/** Provider text as a report allows it: control characters become spaces, and it is cut to whole characters. */
export function reportText(value: unknown, maximum: number) {
  if (typeof value !== 'string') return null
  let text = ''
  for (const character of value.replace(/[\p{Cc}\p{Cs}]/gu, ' ').trim()) {
    if (text.length + character.length > maximum) break
    text += character
  }
  return text || null
}

const seconds = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 604800 ? value : null
const isoTime = (value: unknown) => typeof value === 'string' && value.length <= 64 && Number.isFinite(Date.parse(value))
  ? new Date(value).toISOString() : null

// Home Assistant media_player supported_features bits.
const mediaFeatures = { pause: 1, seek: 2, setVolume: 4, previous: 16, next: 32, play: 16384 } as const
// Home Assistant's TURN_ON (128) and TURN_OFF (256): Haku offers power only when the player has both.
const mediaPowerBits = 128 | 256

// SELECT_SOURCE, SHUFFLE_SET and REPEAT_SET.
const mediaSourceBit = 2048
const mediaShuffleBit = 32768
const mediaRepeatBit = 262144
const repeatModes = ['off', 'all', 'one'] as const
/** The most inputs a report lists. */
export const maximumMediaSources = 16

function mediaFeatureSet(value: HomeAssistantState) {
  const features = value.attributes.supported_features
  const bits = typeof features === 'number' && Number.isSafeInteger(features) && features >= 0 ? features : 0
  return {
    ...Object.fromEntries(Object.entries(mediaFeatures).map(([action, bit]) => [action, (bits & bit) !== 0])) as Record<keyof typeof mediaFeatures, boolean>,
    setPower: (bits & mediaPowerBits) === mediaPowerBits,
    shuffle: (bits & mediaShuffleBit) !== 0,
    repeat: (bits & mediaRepeatBit) !== 0,
    source: (bits & mediaSourceBit) !== 0 && mediaSources(value).length > 0,
  }
}

/** The inputs a player lists (source_list), as text that fits a report, at most 16. */
export function mediaSources(value: HomeAssistantState) {
  const listed = Array.isArray(value.attributes.source_list) ? value.attributes.source_list : []
  const sources: string[] = []
  for (const item of listed) {
    if (typeof item !== 'string' || !item.trim() || item.length > 120 || /[\p{Cc}\p{Cs}]/u.test(item) || sources.includes(item)) continue
    sources.push(item)
    if (sources.length === maximumMediaSources) break
  }
  return sources
}

/**
 * Shuffle, repeat and source for a media player (media.playback.v1 setShuffle, setRepeat and setSource) as Home
 * Assistant services, or undefined when the player doesn't take the action or the arguments don't fit. A source must
 * be one the player lists.
 */
export function mediaOptionService(action: string, args: Record<string, unknown>, value: HomeAssistantState) {
  const keys = Object.keys(args)
  const supports = mediaFeatureSet(value)
  if (action === 'setShuffle') {
    return supports.shuffle && keys.length === 1 && typeof args.shuffle === 'boolean'
      ? { domain: 'media_player', service: 'shuffle_set', service_data: { shuffle: args.shuffle } } : undefined
  }
  if (action === 'setRepeat') {
    return supports.repeat && keys.length === 1 && repeatModes.includes(args.repeat as typeof repeatModes[number])
      ? { domain: 'media_player', service: 'repeat_set', service_data: { repeat: args.repeat } } : undefined
  }
  if (action === 'setSource') {
    return supports.source && keys.length === 1 && typeof args.source === 'string' && mediaSources(value).includes(args.source)
      ? { domain: 'media_player', service: 'select_source', service_data: { source: args.source } } : undefined
  }
  return undefined
}

function mediaState(value: HomeAssistantState) {
  return value.state === 'playing' || value.state === 'buffering' ? 'playing' : value.state === 'paused' ? 'paused' : 'idle'
}

/**
 * The cover art reference: Home Assistant's own image proxy for the player, which serves both local and remote
 * pictures, with a cache key that changes with the picture. It never carries Home Assistant's access token; the server
 * fetches the picture with the connection's credential (HAK-132).
 */
function artworkReference(entity: string, value: unknown) {
  if (typeof value !== 'string' || !value || value.length > 4096) return null
  let cache: string | null = null
  try { cache = new URL(value, 'http://home-assistant.invalid').searchParams.get('cache') }
  catch { return null }
  if (!cache || !/^[A-Za-z0-9_-]{1,64}$/.test(cache)) cache = createHash('sha256').update(value).digest('hex').slice(0, 32)
  return `/api/media_player_proxy/${entity}?cache=${cache}`
}

const artworkLimitBytes = 5 * 1024 * 1024

/** A Home Assistant media player as media.playback.v1. An idle player reports no track. */
export function mediaReport(value: HomeAssistantState) {
  const { attributes } = value
  const state = mediaState(value)
  const volume = attributes.volume_level
  const track = state !== 'idle'
  const positionAt = track ? isoTime(attributes.media_position_updated_at) : null
  const position = positionAt ? seconds(attributes.media_position) : null
  return {
    state,
    isOn: value.state !== 'off' && value.state !== 'standby',
    title: track ? reportText(attributes.media_title, 256) : null,
    artist: track ? reportText(attributes.media_artist, 256) : null,
    album: track ? reportText(attributes.media_album_name, 256) : null,
    source: reportText(attributes.source, 120),
    sources: mediaSources(value),
    app: reportText(attributes.app_name, 120),
    shuffle: typeof attributes.shuffle === 'boolean' ? attributes.shuffle : null,
    repeat: repeatModes.includes(attributes.repeat as typeof repeatModes[number]) ? attributes.repeat as typeof repeatModes[number] : null,
    repeatModes: mediaFeatureSet(value).repeat ? [...repeatModes] : [],
    artwork: track ? artworkReference(value.entity_id, attributes.entity_picture) : null,
    duration: track ? seconds(attributes.media_duration) : null,
    position,
    positionAt: position === null ? null : positionAt,
    volume: typeof volume === 'number' && volume >= 0 && volume <= 1 ? Math.round(volume * 100) : null,
    supports: mediaFeatureSet(value),
  }
}

/** The offset of a time zone from UTC at an instant, in milliseconds. */
function zoneOffset(at: number, timeZone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(at).map(part => [part.type, Number(part.value)]))
  return Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) - Math.floor(at / 1000) * 1000
}

/** Midnight at the start of a date in a time zone, as an instant. */
function midnight(date: string, timeZone: string) {
  const utc = Date.parse(date + 'T00:00:00Z')
  let at = utc
  for (let pass = 0; pass < 2; pass++) at = utc - zoneOffset(at, timeZone)
  return at
}

const calendarEvent = z.object({ summary: z.unknown().optional(), start: z.string().max(64), end: z.string().max(64) })
const calendarResponse = z.object({ response: z.record(z.string(), z.object({ events: z.array(calendarEvent).max(1000) })) })
const dateOnly = /^\d{4}-\d{2}-\d{2}$/

/**
 * Home Assistant calendar events as calendar.events.v1: those not yet over in the next 7 days, earliest first, at most 40. All-day events
 * arrive as dates and start and end at midnight in the household's Home Assistant time zone.
 */
export function calendarReport(result: unknown, entity: string, label: string, timeZone: string, now = Date.now(), days = 7) {
  const listed = calendarResponse.parse(result).response[entity]?.events ?? []
  const events = []
  for (const item of listed) {
    const allDay = dateOnly.test(item.start) && dateOnly.test(item.end)
    const start = allDay ? midnight(item.start, timeZone) : Date.parse(item.start)
    const end = allDay ? midnight(item.end, timeZone) : Date.parse(item.end)
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= now || end < start || start >= now + days * dayMs) continue
    events.push({ title: reportText(item.summary, 200) ?? 'Busy', start, end, allDay })
  }
  events.sort((left, right) => left.start - right.start || left.end - right.end)
  return {
    events: events.slice(0, 40).map(event => ({
      ...event, start: new Date(event.start).toISOString(), end: new Date(event.end).toISOString(), calendar: reportText(label, 120),
    })),
  }
}

const rangeEvent = calendarEvent.extend({ uid: z.unknown().optional(), recurrence_id: z.unknown().optional(), location: z.unknown().optional() })
const rangeResponse = z.object({ response: z.record(z.string(), z.object({ events: z.array(rangeEvent).max(1000) })) })
const offsetInstant = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/

/**
 * A Home Assistant calendar's events for exact civil dates as calendar.range.v1 (HAK-327, doc 25): every event that
 * touches the range in the household zone, earliest first, at most `maxItems`. Home Assistant answers the whole range,
 * so coverage is the range; past the cap the report says it was truncated. All-day events keep their civil dates (the
 * end is exclusive in both). An event's ID is stable across refreshes: its UID and recurrence, or its title and times.
 */
export function calendarRangeReport(result: unknown, entity: string, label: string, range: CivilRange, maxItems: number, zone: string, now = Date.now()): CalendarRangeReport {
  const listed = rangeResponse.parse(result).response[entity]?.events ?? []
  const events: CalendarRangeEvent[] = []
  const seen = new Set<string>()
  for (const item of listed) {
    const allDay = dateOnly.test(item.start) && dateOnly.test(item.end)
    if (!allDay && (!offsetInstant.test(item.start) || !offsetInstant.test(item.end))) continue
    if (allDay ? item.end <= item.start : Date.parse(item.end) < Date.parse(item.start)) continue
    const title = reportText(item.summary, 80) ?? 'Busy'
    const source = typeof item.uid === 'string' ? [item.uid, String(item.recurrence_id ?? ''), item.start] : [title, item.start, item.end]
    const id = createHash('sha256').update(source.join('\u0000')).digest('hex').slice(0, 24)
    if (seen.has(id)) continue
    const event = { id, title, start: item.start, end: item.end, allDay, location: reportText(item.location, 48), calendarIndex: 0 }
    if (!overlaps(eventDays(event, zone), range)) continue
    seen.add(id)
    events.push(event)
  }
  const first = (event: CalendarRangeEvent) => event.allDay ? midnight(event.start, zone) : Date.parse(event.start)
  events.sort((left, right) => first(left) - first(right) || left.id.localeCompare(right.id))
  return {
    zone, range, coverage: [range], truncated: events.length > maxItems, maxItems, asOf: new Date(now).toISOString(),
    calendars: [{ name: reportText(label, 64) ?? 'Calendar' }], events: events.slice(0, maxItems),
  }
}

const hvacModes = ['off', 'heat', 'cool', 'heat_cool', 'auto', 'dry', 'fan_only'] as const
const hvacActions = ['off', 'heating', 'cooling', 'drying', 'idle', 'fan', 'preheating', 'defrosting'] as const
const temperature = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= -100 && value <= 200 ? value : null
const names = (value: unknown, allowed?: readonly string[]) => Array.isArray(value)
  ? [...new Set(value.map(item => reportText(item, 32)).filter((item): item is string => item !== null && (!allowed || allowed.includes(item))))].slice(0, 12)
  : []

/**
 * A Home Assistant climate entity as climate.control.v1 (HAK-144). The entity's state is its HVAC mode, so "off" is power off;
 * hvac_action says what it is doing now. Temperatures are in the household's unit.
 */
export function climateReport(value: HomeAssistantState, unit = '°C') {
  const { attributes } = value
  const mode = (hvacModes as readonly string[]).includes(value.state) ? value.state : null
  const action = typeof attributes.hvac_action === 'string' && (hvacActions as readonly string[]).includes(attributes.hvac_action) ? attributes.hvac_action : null
  const min = temperature(attributes.min_temp) ?? 7
  const max = Math.max(temperature(attributes.max_temp) ?? 35, min)
  const step = typeof attributes.target_temp_step === 'number' && attributes.target_temp_step >= 0.01 && attributes.target_temp_step <= 10
    ? attributes.target_temp_step : unit === '°F' ? 1 : 0.5
  return {
    isOn: mode !== null && mode !== 'off', mode, modes: names(attributes.hvac_modes, hvacModes).slice(0, 8), action,
    current: temperature(attributes.current_temperature), target: temperature(attributes.temperature), unit, min, max, step,
    fanMode: reportText(attributes.fan_mode, 32), fanModes: names(attributes.fan_modes),
    swing: reportText(attributes.swing_mode, 32), swingModes: names(attributes.swing_modes),
    swingHorizontal: reportText(attributes.swing_horizontal_mode, 32), swingHorizontalModes: names(attributes.swing_horizontal_modes),
  }
}

/**
 * Power for a climate unit. When the unit lists off as a mode, power works through modes, since many units accept
 * climate.turn_on and turn_off without acting on them: off sets off, and on brings back the last mode that wasn't off,
 * else cool, else the first mode that isn't off. A unit without an off mode uses turn_on and turn_off.
 */
export function climatePower(isOn: boolean, current: HomeAssistantState, lastMode?: string) {
  const modes = names(current.attributes.hvac_modes, hvacModes)
  if (!modes.includes('off')) return { domain: 'climate', service: isOn ? 'turn_on' : 'turn_off' }
  if (!isOn) return { domain: 'climate', service: 'set_hvac_mode', service_data: { hvac_mode: 'off' } }
  const on = modes.filter(mode => mode !== 'off')
  const mode = current.state !== 'off' && on.includes(current.state) ? current.state
    : lastMode && on.includes(lastMode) ? lastMode : on.includes('cool') ? 'cool' : on[0]
  return mode ? { domain: 'climate', service: 'set_hvac_mode', service_data: { hvac_mode: mode } } : { domain: 'climate', service: 'turn_on' }
}

const haConditions: Readonly<Record<string, (typeof v2WeatherConditions)[number]>> = {
  ...Object.fromEntries(v2WeatherConditions.map(condition => [condition, condition])), partlycloudy: 'partly-cloudy', 'windy-variant': 'windy',
}
const weatherCondition = (value: unknown) => typeof value === 'string' && Object.hasOwn(haConditions, value) ? haConditions[value]! : null
const forecastEntry = z.object({
  datetime: z.string().max(64), condition: z.unknown().optional(), temperature: z.unknown().optional(),
  templow: z.unknown().optional(), precipitation_probability: z.unknown().optional(),
})
const forecastResponse = z.object({ response: z.record(z.string(), z.object({ forecast: z.array(forecastEntry).max(500) })) })
const windUnits = ['km/h', 'm/s', 'mph', 'kn'] as const
const compass = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'] as const
const ranged = (value: unknown, min: number, max: number) =>
  typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? Math.round(value * 10) / 10 : null
/** Wind now (HAK-457): HA's speed in its own unit, the bearing in degrees (a compass word when HA gives one) and the 8-point direction. */
function wind(attributes: Record<string, unknown>) {
  const unit = attributes.wind_speed_unit === 'kt' ? 'kn' : attributes.wind_speed_unit
  const word = typeof attributes.wind_bearing === 'string' ? attributes.wind_bearing.toUpperCase() : undefined
  const named = word ? ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'].indexOf(word) : -1
  const bearing = named >= 0 ? named * 22.5 : ranged(attributes.wind_bearing, 0, 360)
  return {
    windSpeed: ranged(attributes.wind_speed, 0, 500),
    windUnit: windUnits.includes(unit as never) ? unit as typeof windUnits[number] : null,
    windBearing: bearing,
    windDirection: bearing === null ? null : compass[Math.round(bearing / 45) % 8]!,
  }
}
const percent = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100 ? Math.round(value) : null

/** The day a time falls on in a time zone, as YYYY-MM-DD. */
function dayIn(at: number, timeZone: string) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)
}

/**
 * A Home Assistant weather entity as weather.forecast.v1. The state is the condition now; hourly and daily come from
 * weather.get_forecasts (either may be missing when the integration doesn't offer it). High and low are today's, in the
 * household's time zone; hourly keeps the hours not yet over, at most 12; daily is today and up to 9 days after. location is the household's location name in
 * Home Assistant, when it has one.
 */
const wetConditions = new Set(['rainy', 'pouring', 'lightning-rainy', 'snowy-rainy'])

export function weatherReport(value: HomeAssistantState, hourlyResult: unknown, dailyResult: unknown, unit = '°C', timeZone = 'UTC', now = Date.now(), location: string | null = null) {
  const entity = value.entity_id
  const list = (result: unknown) => {
    const parsed = forecastResponse.safeParse(result)
    return parsed.success ? parsed.data.response[entity]?.forecast ?? [] : []
  }
  const today = dayIn(now, timeZone)
  const days = list(dailyResult).filter(entry => Number.isFinite(Date.parse(entry.datetime)))
  const day = days.find(entry => dayIn(Date.parse(entry.datetime), timeZone) === today)
  // Today and the days after it, one entry a day, each timed at midday where the household is so it names its own day
  // on any display clock nearby.
  const seen = new Set<string>()
  const daily = days
    .map(entry => ({ ...entry, on: dayIn(Date.parse(entry.datetime), timeZone) }))
    .filter(entry => entry.on >= today && !seen.has(entry.on) && seen.add(entry.on))
    .sort((left, right) => left.on.localeCompare(right.on))
    .slice(0, 10)
    .map(entry => ({
      time: new Date(midnight(entry.on, timeZone) + 12 * 60 * 60 * 1000).toISOString(), condition: weatherCondition(entry.condition),
      high: temperature(entry.temperature), low: temperature(entry.templow), precipitation: percent(entry.precipitation_probability),
    }))
  const hourly = list(hourlyResult)
    .map(entry => ({ ...entry, at: Date.parse(entry.datetime) }))
    .filter(entry => Number.isFinite(entry.at) && entry.at + 60 * 60 * 1000 > now)
    .sort((left, right) => left.at - right.at)
    .slice(0, 12)
    .map(entry => ({
      time: new Date(entry.at).toISOString(), condition: weatherCondition(entry.condition),
      temperature: temperature(entry.temperature), precipitation: percent(entry.precipitation_probability),
    }))
  const own = value.attributes.temperature_unit
  const condition = weatherCondition(value.state)
  // When rain is next likely: the first hour ahead with a wet condition or a 50% chance, unless it is already raining.
  const wet = (hour: { condition: string | null; precipitation?: number | null }) =>
    wetConditions.has(hour.condition ?? '') || (hour.precipitation ?? 0) >= 50
  const rain = wet({ condition }) ? undefined : hourly.find(hour => Date.parse(hour.time) >= now && wet(hour))
  return {
    location, condition, temperature: temperature(value.attributes.temperature),
    unit: own === '°C' || own === '°F' ? own : unit,
    high: day ? temperature(day.temperature) : null, low: day ? temperature(day.templow) : null,
    humidity: percent(value.attributes.humidity), feelsLike: temperature(value.attributes.apparent_temperature),
    ...wind(value.attributes), uvIndex: ranged(value.attributes.uv_index, 0, 30), hourly, daily, rainAt: rain?.time ?? null,
  }
}

/** A group's members as its reports carry them (ADR-033 amendment, groups). */
type Members = { total: number; on: number; items: { key: string; label: string; isOn: boolean }[] }
/** The capabilities whose reports carry a group's members. */
const memberCapabilities = new Set([controlPower, controlLevel, lightControl, fanControl])

function observation(key: string, value: HomeAssistantState, unit?: string, capability = capabilitiesOf(value)[0]!, precision?: number,
  members?: Members, at?: string): Observation {
  const observed = observationOf(key, value, unit, capability, precision)
  if (at && at > observed.reportedAt) observed.reportedAt = at
  if (members && observed.value && memberCapabilities.has(capability)) observed.value = { ...observed.value, members }
  return observed
}

function observationOf(key: string, value: HomeAssistantState, unit: string | undefined, capability: string, precision?: number): Observation {
  const reportedAt = reportedTime(value.last_updated)
  if (isSensorCapability(capability)) {
    const report = sensorReport(capability, value, precision)
    return report ? { key, capability, reportedAt, availability: 'ready', value: report }
      : { key, capability, reportedAt, availability: 'unavailable', value: null }
  }
  if (!available(value)) return { key, capability, reportedAt, availability: 'unavailable', value: null }
  if (capability.startsWith('control.')) {
    const report = controlReport(capability, value)
    return report ? { key, capability, reportedAt, availability: 'ready', value: report as Observation['value'] & object }
      : { key, capability, reportedAt, availability: 'unavailable', value: null }
  }
  if (capability === lightWarmth) {
    const report = lightWarmthReport(value)
    return report ? { key, capability, reportedAt, availability: 'ready', value: report }
      : { key, capability, reportedAt, availability: 'unavailable', value: null }
  }
  if (capability === fanControl) {
    const report = fanControlReport(value)
    return report ? { key, capability, reportedAt, availability: 'ready', value: report }
      : { key, capability, reportedAt, availability: 'unavailable', value: null }
  }
  if (capability === lightControl) {
    const report = lightControlReport(value)
    return report ? { key, capability, reportedAt, availability: 'ready', value: report }
      : { key, capability, reportedAt, availability: 'unavailable', value: null }
  }
  if (capability === cover) {
    const report = coverReport(value)
    return report ? { key, capability, reportedAt, availability: 'ready', value: report }
      : { key, capability, reportedAt, availability: 'unavailable', value: null }
  }
  const report = capability === light ? lightReport(value) : capability === climate ? climateReport(value, unit) : mediaReport(value)
  return { key, capability, reportedAt, availability: 'ready', value: report }
}

const historyKinds = new Set<string>([historySample, historyEnvelope, historyDelta, historyState])

/** One observation for each capability the resource reports, with a group's members on those that carry them. */
function observations(key: string, value: HomeAssistantState, capabilities: readonly string[], unit?: string, precision?: number, members?: Members, at?: string) {
  // History capabilities are read on request (HAK-328); they have no live report.
  return capabilities.filter(capability => !historyKinds.has(capability)).map(capability => observation(key, value, unit, capability, precision, members, at))
}

/**
 * Whether a state change starts or stops something a display reacts to: a light switching, playback starting or
 * stopping, or a cover starting to open or close and getting there.
 */
function changeEvent(previous: HomeAssistantState | null | undefined, next: HomeAssistantState) {
  if (!previous || previous.entity_id !== next.entity_id || !available(previous) || !available(next)) return false
  const capability = capabilityOf(next.entity_id)
  if (capability === light || capability === climate || capability === cover) return previous.state !== next.state
  return capability === media && mediaState(previous) !== mediaState(next)
}

function entityLabel(item: HomeAssistantState, area?: string) {
  const label = providerResourceSchema.shape.label.safeParse(item.attributes.friendly_name)
  const name = label.success ? label.data : item.entity_id.slice(0, 120)
  if (!area || name.toLowerCase().startsWith(area.toLowerCase())) return name
  // "Area · name" (HAK-390), cut so the whole fits a label.
  return [...`${area} · ${name}`].slice(0, 120).join('').trimEnd()
}

/**
 * The resource as the catalog lists it: its name, capabilities and icon. The icon Home Assistant shows for the entity
 * (its `icon` attribute, set by the Owner or the integration) wins when it translates to Material Symbols (HAK-301);
 * otherwise Haku suggests one from the domain and device class and keeps the requested one for Studio to name.
 */
function describe(key: string, item: HomeAssistantState, capabilities: string[], area?: string): ProviderResource {
  const capability = capabilities[0]
  const requested = item.attributes.icon
  const translated = materialForMdi(requested)
  const icon = providerResourceSchema.shape.icon.safeParse(
    translated ?? (isSensorCapability(capability) ? sensorIcon(item, capability) : controlIcon(item)),
  )
  const untranslated = translated ? undefined : providerResourceSchema.shape.requestedIcon.safeParse(requested)
  // Home Assistant's device class (HAK-491), such as battery or energy, so Studio can suggest the entity for a preset.
  const deviceClass = providerResourceSchema.shape.deviceClass.safeParse(item.attributes.device_class)
  return {
    key, label: entityLabel(item, area), capabilities, ...(icon.success && icon.data ? { icon: icon.data } : {}),
    ...(untranslated?.success && untranslated.data ? { requestedIcon: untranslated.data } : {}),
    ...(deviceClass.success && deviceClass.data ? { deviceClass: deviceClass.data } : {}),
  }
}

/** A part's resource: the device's name and the part's, cut so the whole fits a label. */
function describePart(device: ProviderResource, part: DevicePart): ProviderResource {
  const suffix = ' · ' + part.label
  const name = [...device.label].slice(0, 120 - suffix.length).join('').trimEnd()
  return {
    key: device.key + '#' + part.name, label: name + suffix, capabilities: [part.capability], partOf: device.key,
    ...(device.icon ? { icon: device.icon } : {}),
  }
}

/** The climate unit's target as a part reports it. */
function climateTarget(value: HomeAssistantState, unit?: string): ClimateTarget | undefined {
  if (!value.entity_id.startsWith('climate.')) return undefined
  const report = climateReport(value, unit)
  return { value: report.target, min: report.min, max: report.max, step: report.step, unit: report.unit }
}

/** Each part's observation. A part is unavailable with its device, or when the device's state doesn't give its report. */
function partObservations(device: ProviderResource, parts: readonly DevicePart[], value: HomeAssistantState, unit?: string, icons?: ModeIcons): Observation[] {
  const reportedAt = reportedTime(value.last_updated)
  const target = climateTarget(value, unit)
  return parts.map(part => {
    const key = device.key + '#' + part.name
    const report = available(value) ? partReport(part.name, value, target, icons) : null
    return report ? { key, capability: part.capability, reportedAt, availability: 'ready', value: report as Observation['value'] & object }
      : { key, capability: part.capability, reportedAt, availability: 'unavailable', value: null }
  })
}

export async function connectHomeAssistant(
  connection: { generation: string; endpoint: string; credential: string; settings?: Record<string, string> },
  onUpdate: (update: ProviderEvent, signal: AbortSignal) => Promise<void>,
  socketOptions?: Parameters<typeof dialHomeAssistantSocket>[1],
) {
  const { endpoint, credential, generation } = connection
  // The Owner's choices from the Settings tab (HAK-390): what to bring in, names, and how far calendars read ahead.
  const options = readHomeAssistantSettings(connection.settings)
  // Each resource's area name, when the Owner names resources "Area · name".
  const areaLabels = new Map<string, string>()
  // Areas, labels and entities as Home Assistant last listed them, for the Settings tab's searches.
  let directory: { areas: { id: string; name: string }[]; labels: { id: string; name: string }[]; entities: { id: string; entity: string; name: string }[] } | undefined
  // A sign-in's refresh token becomes an access token first, at this address only. A refused one throws
  // HomeAssistantSignInRejected, which the caller reports as invalid credentials.
  const tokens = homeAssistantAccessTokens(endpoint, credential, socketOptions)
  const accessToken = await tokens.current(undefined, true)
  const channel = new HaSocket(await dialHomeAssistantSocket(endpoint, socketOptions), accessToken)
  const lifetime = new AbortController()
  // Home Assistant drops a refresh token unused for 90 days, and the WebSocket doesn't count as use, so a session that
  // stays up renews now and then. A revoked sign-in ends the session as invalid credentials.
  const keepAlive = tokens.signIn ? setInterval(() => {
    tokens.current(lifetime.signal, true).catch(error => { if (error instanceof HomeAssistantSignInRejected) close('invalidCredentials') })
  }, keepAliveMs) : undefined
  keepAlive?.unref()
  const known = new Map<string, HomeAssistantResource>()
  // Entities Home Assistant removed while connected, each with the deadline for coming back (HAK-528).
  const away = new Map<string, NodeJS.Timeout>()
  const removing = new Set<string>()
  const readable = new Set<string>()
  const pending = new Map<string, QueuedState>()
  const startingSensors = new Map<string, QueuedState>()
  const numericReports = new Map<string, QueuedState>()
  const stateTransitions: [string, QueuedState][] = []
  const sensorPrecisions = new Map<string, number>()
  const registryUpdates = new Set<string>()
  // Each climate unit's last mode that wasn't off, so power on can bring it back (kept while the session runs).
  const lastModes = new Map<string, string>()
  const rememberMode = (entity: string, state: HomeAssistantState) => {
    if (entity.startsWith('climate.') && state.state !== 'off' && (hvacModes as readonly string[]).includes(state.state)) lastModes.set(entity, state.state)
  }
  // Groups (ADR-033 amendment, groups): each group's member entities, and the groups each entity belongs to, so a
  // member's change reports its groups again with their counts.
  const groupMembersOf = new Map<string, string[]>()
  const groupsOf = new Map<string, Set<string>>()
  const indexGroup = (entity: string, state: HomeAssistantState | null) => {
    for (const member of groupMembersOf.get(entity) ?? []) groupsOf.get(member)?.delete(entity)
    groupMembersOf.delete(entity)
    const members = state && known.has(entity) ? groupMembers(state) : undefined
    if (!members) return
    groupMembersOf.set(entity, members)
    for (const member of members) groupsOf.set(member, (groupsOf.get(member) ?? new Set()).add(entity))
  }
  /**
   * A group's members report: every listed member counts in the total; those Haku maps and can switch count as on
   * when they are, and up to 32 of them are listed with their key, name and power.
   */
  const membersReport = (entity: string): Members | undefined => {
    const members = groupMembersOf.get(entity)
    if (!members) return undefined
    let on = 0
    const items: Members['items'] = []
    for (const member of members) {
      const resource = known.get(member)
      if (!resource || !resource.descriptor.capabilities.includes(controlPower) || !resource.available) continue
      const isOn = controlReport(controlPower, resource.state)?.isOn === true
      if (isOn) on += 1
      if (items.length < 32) items.push({ key: resource.descriptor.key, label: resource.descriptor.label, isOn })
    }
    return { total: Math.min(10000, members.length), on, items }
  }
  /** Every report of an entity, with a group's members, at `at` when a member's change is later than the group's own. */
  const entityObservations = (entity: string, resource: HomeAssistantResource, value: HomeAssistantState, at?: string) =>
    observations(resource.descriptor.key, value, resource.descriptor.capabilities, temperatureUnit, sensorPrecisions.get(entity), membersReport(entity), at)
  const pendingEvents: ChangeEvent[] = []
  const invoking = new Set<string>()
  const fetching = new Set<string>()
  let timeZone = 'UTC'
  let temperatureUnit = '°C'
  /** Home Assistant's own icons for mode options, read once per connection (HAK-301). */
  let haModeIcons: ModeIcons = {}
  let locationName: string | null = null
  let calendarTimer: NodeJS.Timeout | undefined
  let status: ProviderSessionOutcome | undefined
  let live = false
  let flushing = false
  let refreshingPrecision = false
  let registryMembershipChanged = false
  let resourceCount = 0
  let resourcesOmitted = 0
  let seq = 0
  let refreshTimer: NodeJS.Timeout | undefined
  let numericTimer: NodeJS.Timeout | undefined
  let numericTimerAt = Infinity
  const startupTimer = setTimeout(() => close('offline'), startupDeadlineMs)

  function stopWork() {
    lifetime.abort()
    pending.clear()
    startingSensors.clear()
    numericReports.clear()
    registryUpdates.clear()
    for (const timer of away.values()) clearTimeout(timer)
    away.clear()
    removing.clear()
    stateTransitions.length = 0
    pendingEvents.length = 0
    clearTimeout(startupTimer)
    clearInterval(keepAlive)
    clearInterval(refreshTimer)
    clearInterval(calendarTimer)
    clearTimeout(numericTimer)
  }

  function close(outcome: ProviderSessionOutcome) {
    if (status) return
    status = outcome
    stopWork()
    channel.close()
  }

  const closed = new Promise<ProviderSessionOutcome>(resolve => {
    channel.onClosed = () => {
      if (!status) {
        status = 'offline'
        stopWork()
      }
      resolve(status)
    }
  })
  const envelope = () => ({ seq: ++seq })
  async function emit(update: ProviderEvent) {
    if (status) return
    await onUpdate(update, lifetime.signal)
  }

  async function emitObservations(reports: Observation[], baseline: boolean) {
    for (let start = 0; start < reports.length && !status; start += providerBatchSize) {
      await emit({ ...envelope(), type: 'observations', baseline, observations: reports.slice(start, start + providerBatchSize) })
    }
  }

  async function flushStates() {
    flushing = true
    try {
      while ((pending.size || pendingEvents.length || stateTransitions.length) && !status) {
        const batch = [...stateTransitions.splice(0), ...pending]
        pending.clear()
        const reports: Observation[] = []
        const updates = new Map<string, ProviderResource>()
        const retiredKeys: string[] = []
        const events = pendingEvents.splice(0)
        // Groups whose members changed in this batch, with the latest member time, reported again after it.
        const regroup = new Map<string, string>()
        for (const [entity, { state: next, refreshed }] of batch) {
          if (next) for (const group of groupsOf.get(entity) ?? []) {
            const at = reportedTime(next.last_updated)
            if (!regroup.has(group) || at > regroup.get(group)!) regroup.set(group, at)
          }
          if ((!readable.has(entity) && next) || (known.has(entity) && !next)) {
            // Reconcile state membership with a fresh registry and state snapshot.
            close('offline')
            return
          }
          const resource = known.get(entity)
          if (!resource || !next) continue
          const sensor = isSensor(entity)
          const reportedAt = reportedTime(next.last_updated)
          if (sensor && (reportedAt < resource.observedAt || (reportedAt === resource.observedAt && !refreshed))) continue
          const capabilities = capabilitiesOf(next, resource.capability)
          if (sensor && !capabilities.length) { close('offline'); return }
          const described = describe(resource.descriptor.key, next, capabilities.length ? capabilities : resource.descriptor.capabilities, areaLabels.get(entity))
          const renamed = described.label !== resource.descriptor.label || described.icon !== resource.descriptor.icon
            || described.requestedIcon !== resource.descriptor.requestedIcon || described.deviceClass !== resource.descriptor.deviceClass
          if (renamed || described.capabilities.join() !== resource.descriptor.capabilities.join()) {
            resource.descriptor = described
            updates.set(described.key, described)
          }
          if (isSensorCapability(capabilities[0])) resource.capability = capabilities[0]
          // An unavailable entity's state may leave out what it lists, so its parts stay until it's back (ADR-036).
          if (!sensor && available(next)) {
            const parts = deviceParts(next)
            const now = new Set(parts.map(part => part.name))
            const before = new Set(resource.parts.map(part => part.name))
            for (const part of resource.parts) if (!now.has(part.name)) retiredKeys.push(resource.descriptor.key + '#' + part.name)
            for (const part of parts) if (renamed || !before.has(part.name)) {
              const describedPart = describePart(resource.descriptor, part)
              updates.set(describedPart.key, describedPart)
            }
            resourceCount += parts.length - resource.parts.length
            resource.parts = parts
          }
          if (fetched.has(resource.capability)) {
            // A calendar's state only says whether an event is on now, and a weather entity's has no forecast. Their
            // report is fetched again when the state changes and every five minutes.
            const wasAvailable = resource.available
            resource.state = next
            resource.available = available(next)
            if (!resource.available) {
              if (wasAvailable) reports.push(unavailableFetched(resource))
            } else if (!refreshed || !wasAvailable || !resource.events) {
              void refreshFetched(entity)
            } else {
              // Between fetches, the regular state refresh reports the last list again so it does not go stale.
              resource.observedAt = reportedTime(new Date().toISOString())
              reports.push({
                key: resource.descriptor.key, capability: resource.capability, reportedAt: resource.observedAt, availability: 'ready', value: resource.events.value,
              })
            }
            continue
          }
          if (reportedAt < resource.observedAt || (reportedAt === resource.observedAt && !refreshed)) continue
          resource.observedAt = reportedAt
          resource.state = next
          resource.available = available(next)
          rememberMode(entity, next)
          indexGroup(entity, next)
          if (resource.capability === sensorNumber) resource.nextNumericAt = performance.now() + numericReportIntervalMs
          reports.push(...entityObservations(entity, resource, next), ...partObservations(resource.descriptor, resource.parts, next, temperatureUnit, haModeIcons))
        }
        for (const [group, at] of regroup) {
          const resource = known.get(group)
          if (resource?.available && groupMembersOf.has(group)) reports.push(...entityObservations(group, resource, resource.state, at))
        }
        // A newly offered device part has the same priority over sensors as it does in the startup catalog.
        const evicted = new Set<string>()
        if (resourceCount > providerMaxResources) {
          for (const [entity, resource] of [...known].reverse()) {
            if (!isSensor(entity)) continue
            known.delete(entity)
            sensorPrecisions.delete(entity)
            numericReports.delete(entity)
            evicted.add(resource.descriptor.key)
            resourcesOmitted += 1
            if (--resourceCount <= providerMaxResources) break
          }
          if (resourceCount > providerMaxResources) { close('overloaded'); return }
          retiredKeys.push(...evicted)
          for (const key of evicted) updates.delete(key)
        }
        for (let start = 0; start < retiredKeys.length && !status; start += providerBatchSize) {
          await emit({
            ...envelope(), type: 'resources.changed', upserts: [], retiredKeys: retiredKeys.slice(start, start + providerBatchSize),
            ...(evicted.size ? { resourcesOmitted } : {}),
          })
        }
        const upserts = [...updates.values()]
        for (let start = 0; start < upserts.length && !status; start += providerBatchSize) {
          await emit({ ...envelope(), type: 'resources.changed', upserts: upserts.slice(start, start + providerBatchSize), retiredKeys: [] })
        }
        await emitObservations(evicted.size ? reports.filter(report => !evicted.has(report.key)) : reports, false)
        for (const event of events) await emit({ ...event, ...envelope() })
      }
    } catch {
      close('offline')
    } finally {
      flushing = false
    }
  }

  function scheduleNumericReports(due: number) {
    if (status || due >= numericTimerAt) return
    clearTimeout(numericTimer)
    numericTimerAt = due
    numericTimer = setTimeout(() => {
      numericTimerAt = Infinity
      const now = performance.now()
      let nextDue = Infinity
      for (const [entity, item] of numericReports) {
        const resource = known.get(entity)
        if (!resource) { numericReports.delete(entity); continue }
        const time = resource.nextNumericAt ?? 0
        if (time > now) { nextDue = Math.min(nextDue, time); continue }
        numericReports.delete(entity)
        queueState(entity, item.state, item.refreshed)
      }
      scheduleNumericReports(nextDue)
      if (!flushing) void flushStates()
    }, Math.max(1, Math.ceil(due - performance.now())))
  }

  function queueState(entity: string, next: HomeAssistantState | null, refreshed = false) {
    const sensor = isSensor(entity)
    const resource = known.get(entity)
    if (sensor && live && !resource && readable.has(entity)) return
    if (sensor && !live) {
      const prior = startingSensors.get(entity)?.state
      if ((!prior || !next || reportedTime(next.last_updated) >= reportedTime(prior.last_updated)) &&
          (startingSensors.has(entity) || startingSensors.size < maximumHomeAssistantEntries)) startingSensors.set(entity, { state: next, refreshed })
      return
    }
    const prior = pending.get(entity) ?? numericReports.get(entity)
    if (prior?.state && next && reportedTime(next.last_updated) < reportedTime(prior.state.last_updated)) return
    const update = { state: next, refreshed }
    const due = resource?.nextNumericAt
    if (resource?.capability === sensorNumber && due !== undefined && due > performance.now() &&
        next && sensorCapabilities(next, sensorNumber)[0] === sensorNumber) {
      pending.delete(entity)
      numericReports.set(entity, update)
      scheduleNumericReports(due)
      return
    }
    numericReports.delete(entity)
    if (!pending.has(entity) && pending.size >= providerMaxResources) {
      close('overloaded')
      return
    }
    pending.set(entity, update)
  }

  channel.onEvent = incoming => {
    if (status) return
    if (incoming && typeof incoming === 'object' && 'event_type' in incoming && incoming.event_type === 'entity_registry_updated') {
      const registry = registryEvent.safeParse(incoming)
      if (registry.success) onRegistryUpdate(registry.data.data)
      return
    }
    const event = stateEvent.safeParse(incoming)
    if (!event.success) return
    const { entity_id: entity, old_state: previous, new_state: next } = event.data.data
    if (!mapped(entity) || (next && next.entity_id !== entity)) return
    if (live && !next && known.has(entity)) {
      // Reloading an integration removes its entities and adds them back. Reading the catalog again now would retire
      // them, and they would come back under new resource ids with every widget on them unavailable. While the entity is
      // still registered, its resource stays and reads as unavailable; only one that stays away is reconciled, and
      // retired then. A renamed, deleted or disabled entity is reconciled at once.
      if (away.has(entity) || removing.has(entity)) return
      removing.add(entity)
      const removed = known.get(entity)!
      void channel.request({ type: 'config/entity_registry/get', entity_id: entity }).then(entry => {
        if (status || !removing.delete(entity) || known.get(entity) !== removed) return
        const registered = z.object({ entity_id: z.literal(entity), disabled_by: z.unknown() }).safeParse(entry)
        if (!registered.success || registered.data.disabled_by != null) { close('offline'); return }
        away.set(entity, setTimeout(() => close('offline'), reloadGraceMs))
        queueState(entity, { ...removed.state, state: 'unavailable', last_updated: new Date().toISOString() })
        if (!flushing) void flushStates()
      }, () => close('offline'))
      return
    }
    if (next) removing.delete(entity)
    if (next && away.has(entity)) {
      clearTimeout(away.get(entity))
      away.delete(entity)
    }
    const resource = known.get(entity)
    if (live && next && resource?.capability === sensorState && sensorCapabilities(next)[0] === sensorState &&
        previous?.state !== next.state && stateTransitions.length < maximumPendingEvents) {
      // Keep short pulses even when a resource or observation batch is being written.
      stateTransitions.push([entity, { state: next, refreshed: false }])
    } else queueState(entity, next)
    if (live && resource && next) {
      const at = reportedTime(next.last_updated)
      if (at > resource.eventAt) {
        resource.eventAt = at
        if (changeEvent(previous, next)) {
          if (pendingEvents.length >= maximumPendingEvents) { close('overloaded'); return }
          const { value } = observation(resource.descriptor.key, next, temperatureUnit)
          pendingEvents.push({
            type: 'event', name: 'changed', capability: resource.capability, key: resource.descriptor.key,
            eventId: randomUUID(), occurredAt: at, value: value!,
          })
        }
      }
    }
    if (live && !flushing) void flushStates()
  }

  function unavailableFetched(resource: HomeAssistantResource): Observation {
    resource.events = undefined
    resource.observedAt = reportedTime(new Date().toISOString())
    return { key: resource.descriptor.key, capability: resource.capability, reportedAt: resource.observedAt, availability: 'unavailable', value: null }
  }

  /** A weather entity's hourly and daily forecasts. A forecast the integration doesn't offer is left out, not an error. */
  async function fetchWeather(entity: string, resource: HomeAssistantResource): Promise<Observation> {
    const forecast = (type: 'hourly' | 'daily') => channel.request({
      type: 'call_service', domain: 'weather', service: 'get_forecasts', target: { entity_id: entity }, service_data: { type }, return_response: true,
    }, calendarRequestMs).catch(() => null)
    const [hourly, daily] = await Promise.all([forecast('hourly'), forecast('daily')])
    const value = weatherReport(resource.state, hourly, daily, temperatureUnit, timeZone, Date.now(), locationName)
    resource.events = { value, json: JSON.stringify(value) }
    resource.observedAt = reportedTime(new Date().toISOString())
    return { key: resource.descriptor.key, capability: weather, reportedAt: resource.observedAt, availability: 'ready', value }
  }

  function fetchReport(entity: string, resource: HomeAssistantResource) {
    return resource.capability === weather ? fetchWeather(entity, resource) : fetchCalendar(entity, resource)
  }

  /** Lists a calendar's events for the next 7 days. A calendar that can't list them reports as unavailable until the next try. */
  async function fetchCalendar(entity: string, resource: HomeAssistantResource): Promise<Observation> {
    try {
      const start = Date.now()
      const result = await channel.request({
        type: 'call_service', domain: 'calendar', service: 'get_events', target: { entity_id: entity },
        service_data: { start_date_time: new Date(start).toISOString(), end_date_time: new Date(start + options.calendarDays * dayMs).toISOString() },
        return_response: true,
      }, calendarRequestMs)
      const value = calendarReport(result, entity, resource.descriptor.label, timeZone, Date.now(), options.calendarDays)
      resource.events = { value, json: JSON.stringify(value) }
      resource.observedAt = reportedTime(new Date().toISOString())
      return { key: resource.descriptor.key, capability: calendar, reportedAt: resource.observedAt, availability: 'ready', value }
    } catch {
      return unavailableFetched(resource)
    }
  }

  async function refreshFetched(entity: string) {
    const resource = known.get(entity)
    if (!resource || !live || status || fetching.has(entity)) return
    fetching.add(entity)
    try {
      const before = resource.events?.json
      const report = await fetchReport(entity, resource)
      if (status) return
      await emitObservations([report], false)
      if (report.value && before !== undefined && before !== resource.events?.json) {
        await emit({
          ...envelope(), type: 'event', name: 'changed', capability: resource.capability, key: report.key,
          eventId: randomUUID(), occurredAt: report.reportedAt, value: report.value,
        })
      }
    } catch {
      close('offline')
    } finally {
      fetching.delete(entity)
    }
  }

  async function refreshStates() {
    try {
      const entities = statesSchema.parse(await channel.request({ type: 'get_states' })).filter(item => mapped(item.entity_id))
      if (status) return
      // An entity that is away may or may not be listed again yet; any other change in membership is reconciled.
      const listed = new Set(entities.map(item => item.entity_id))
      if (entities.some(item => !readable.has(item.entity_id)) || [...readable].some(entity => !listed.has(entity) && !away.has(entity) && !removing.has(entity))) {
        close('offline')
        return
      }
      for (const item of entities) {
        if (away.has(item.entity_id)) {
          clearTimeout(away.get(item.entity_id))
          away.delete(item.entity_id)
        }
        if (known.has(item.entity_id)) queueState(item.entity_id, item, true)
        if (status) return
      }
      if (!flushing) void flushStates()
    } catch {
      close('offline')
    }
  }

  async function initializeSensorPrecisions(entities: string[]) {
    if (!entities.length) return
    // One bulk read on current Home Assistant, with a bounded fallback for registry entries without dp.
    const deadline = performance.now() + 2500
    const request = (body: Parameters<HaSocket['request']>[0]) => {
      const remaining = Math.floor(deadline - performance.now())
      return remaining > 0 && !status ? channel.request(body, Math.min(remaining, 900)).catch(() => undefined) : Promise.resolve(undefined)
    }
    const compact = displayRegistrySchema.safeParse(await request({ type: 'config/entity_registry/list_for_display' }))
    if (compact.success) {
      const requested = new Set(entities)
      for (const { ei, dp } of compact.data.entities) if (dp !== undefined && requested.has(ei)) sensorPrecisions.set(ei, dp)
    }
    const missing = entities.filter(entity => !sensorPrecisions.has(entity))
    for (let start = 0; start < missing.length && performance.now() < deadline && !status; start += providerBatchSize) {
      const ids = missing.slice(start, start + providerBatchSize)
      const entries = await request({ type: 'config/entity_registry/get_entries', entity_ids: ids })
      if (!entries || typeof entries !== 'object' || Array.isArray(entries)) {
        // Older servers can serve individual entries. Keep startup time and concurrent requests bounded.
        for (let index = start; index < missing.length && performance.now() < deadline && !status; index += 8) {
          await Promise.all(missing.slice(index, index + 8).map(async entity => {
            const digits = registryPrecision(await request({ type: 'config/entity_registry/get', entity_id: entity }))
            if (digits !== undefined) sensorPrecisions.set(entity, digits)
          }))
        }
        break
      }
      for (const id of ids) {
        const digits = registryPrecision((entries as Record<string, unknown>)[id])
        if (digits !== undefined) sensorPrecisions.set(id, digits)
      }
    }
  }

  async function refreshSensorPrecisions() {
    refreshingPrecision = true
    try {
      for (const entity of registryUpdates) {
        registryUpdates.delete(entity)
        const resource = known.get(entity)
        if (status || resource?.capability !== sensorNumber) continue
        const result = await channel.request({ type: 'config/entity_registry/get', entity_id: entity }).catch(() => undefined)
        if (!result || status || known.get(entity) !== resource) continue
        const digits = registryPrecision(result)
        if (digits === sensorPrecisions.get(entity)) continue
        if (digits === undefined) sensorPrecisions.delete(entity)
        else sensorPrecisions.set(entity, digits)
        queueState(entity, resource.state, true)
        if (!flushing) void flushStates()
      }
    } finally {
      refreshingPrecision = false
    }
  }

  function onRegistryUpdate({ action, entity_id: entity, changes }: z.infer<typeof registryEvent>['data']) {
    if (!isSensor(entity)) return
    const membership = action !== 'update' || Object.keys(changes ?? {}).some(field =>
      ['entity_id', 'disabled_by', 'entity_category', 'hidden_by', 'device_class'].includes(field))
    if (membership) {
      if (live) close('offline')
      else registryMembershipChanged = true
      return
    }
    if (known.get(entity)?.capability !== sensorNumber) return
    registryUpdates.add(entity)
    if (live && !refreshingPrecision) void refreshSensorPrecisions()
  }

  async function initialize() {
    try { await channel.authenticated }
    catch (error) { close(error instanceof HaRejected ? 'invalidCredentials' : 'offline'); return }

    try {
      // The configuration is read before ready, so the location's name can name a new connection.
      const [userResult, configResult] = await Promise.all([
        channel.request({ type: 'auth/current_user' }),
        channel.request({ type: 'get_config' }),
      ])
      const account = providerUser.parse(userResult)
      // While Home Assistant starts, its integrations are still loading and it lists only some of its entities. A catalog
      // taken then would retire the rest, so the connection waits and tries again once Home Assistant is running.
      const running = z.object({ state: z.string() }).safeParse(configResult)
      if (running.success && running.data.state !== 'RUNNING') { close('offline'); return }
      const place = z.object({ location_name: z.string().trim().min(1).max(80) }).safeParse(configResult)
      locationName = place.success ? place.data.location_name : null
      await emit({
        ...envelope(), type: 'ready',
        providerInstanceId: account.id, ...locationName ? { providerName: locationName } : {},
        capabilities: [historySample, historyEnvelope, historyDelta, historyState,
          light, lightControl, lightWarmth, fanControl, media, calendar, calendarRange, climate, weather, cover, controlPower, controlLevel, controlNumber, controlPress, controlMode, sensorNumber, sensorState],
      })
      if (status) return
      await channel.request({ type: 'subscribe_events', event_type: 'state_changed' })
      const [stateResult, registryResult, iconResult, areaResult, labelResult, deviceResult] = await Promise.all([
        channel.request({ type: 'get_states' }),
        channel.request({ type: 'config/entity_registry/list' }),
        // Home Assistant's icons for mode options (HAK-301). Optional: an older server without it keeps Haku's own.
        channel.request({ type: 'frontend/get_icons', category: 'entity_component' }, 1500).catch(() => undefined),
        // Areas, labels and devices for the Settings tab (HAK-390). Optional: without them, area and label choices find nothing.
        channel.request({ type: 'config/area_registry/list' }, 1500).catch(() => undefined),
        channel.request({ type: 'config/label_registry/list' }, 1500).catch(() => undefined),
        channel.request({ type: 'config/device_registry/list' }, 1500).catch(() => undefined),
      ])
      haModeIcons = modeIcons(iconResult)
      const zone = z.object({ time_zone: z.string().max(64) }).safeParse(configResult)
      try { if (zone.success) timeZone = new Intl.DateTimeFormat('en-US', { timeZone: zone.data.time_zone }).resolvedOptions().timeZone }
      catch { timeZone = 'UTC' }
      const units = z.object({ unit_system: z.object({ temperature: z.enum(['°C', '°F']) }) }).safeParse(configResult)
      if (units.success) temperatureUnit = units.data.unit_system.temperature
      const registry = new Map(registrySchema.parse(registryResult).map(entry => [entry.entity_id, entry]))
      const areas = namedSchema('area_id').safeParse(areaResult).data ?? []
      const labels = namedSchema('label_id').safeParse(labelResult).data ?? []
      const deviceAreas = new Map((deviceSchema.safeParse(deviceResult).data ?? []).flatMap(device => device.area_id ? [[device.id, device.area_id] as const] : []))
      const areaNames = new Map(areas.map(area => [area.id, area.name]))
      const areaOf = (entry: z.infer<typeof registryEntry>) => entry.area_id ?? (entry.device_id ? deviceAreas.get(entry.device_id) : undefined) ?? undefined
      const entities: NonNullable<typeof directory>['entities'] = []
      const reports: Observation[] = []
      const resourceKeys = new Set<string>()
      const calendars: string[] = []
      const groups: string[] = []
      const states = statesSchema.parse(stateResult).filter(item => mapped(item.entity_id))
      const sensors = states.filter(item => isSensor(item.entity_id)).sort((a, b) => a.entity_id.localeCompare(b.entity_id))
      for (const item of [...states.filter(item => !isSensor(item.entity_id)), ...sensors]) {
        if (readable.has(item.entity_id)) throw new ProviderProtocolError('Home Assistant state contains duplicate entities.')
        readable.add(item.entity_id)
        const capabilities = capabilitiesOf(item)
        const capability = capabilities[0]
        // A fixed cover or a date/timestamp sensor has no capability Haku displays.
        if (!capability) continue
        const entry = registry.get(item.entity_id)
        if (!entry || entry.disabled_by) continue
        if (entities.length < maximumHomeAssistantEntries) entities.push({ id: entry.id, entity: item.entity_id, name: entityLabel(item) })
        // What the Owner chose to bring in (HAK-390): leave out wins, also bring in skips the other filters.
        if (options.exclude.includes(entry.id)) continue
        const area = areaOf(entry)
        if (!options.include.includes(entry.id)) {
          const kind = homeAssistantKindOf(item.entity_id)
          if (kind && !options.kinds[kind]) continue
          if (options.bringIn === 'areas' && !(area && options.areas.includes(area))) continue
          if (options.bringIn === 'labels' && !entry.labels?.some(label => options.labels.includes(label))) continue
          // Hidden, diagnostic and config sensors come in when the Owner asks; a diagnostic battery always does. Controls
          // come in either way, as they always have, so no placed widget loses its device.
          if (isSensorCapability(capability)) {
            const battery = item.attributes.device_class === 'battery'
            if (entry.hidden_by != null && !options.hidden) continue
            if (entry.entity_category != null && !options.diagnostic && !(entry.entity_category === 'diagnostic' && battery)) continue
          }
        }
        if (isSensorCapability(capability) && resourceKeys.size >= providerMaxResources) { resourcesOmitted += 1; continue }
        if (options.names === 'area' && area && areaNames.has(area)) areaLabels.set(item.entity_id, areaNames.get(area)!)
        const key = entry.id
        if (resourceKeys.has(key) || resourceKeys.size >= providerMaxResources) {
          throw new ProviderProtocolError('Home Assistant entity catalog is invalid.')
        }
        resourceKeys.add(key)
        const descriptor = describe(key, item, capabilities, areaLabels.get(item.entity_id))
        const parts = deviceParts(item)
        for (const part of parts) {
          if (resourceKeys.size >= providerMaxResources) throw new ProviderProtocolError('Home Assistant entity catalog is invalid.')
          resourceKeys.add(key + '#' + part.name)
        }
        const at = reportedTime(item.last_updated)
        const resource = { descriptor, capability, observedAt: at, eventAt: at, available: available(item), parts, state: item }
        known.set(item.entity_id, resource)
        rememberMode(item.entity_id, item)
        if (isSensorCapability(capability)) continue
        // A group reports once every member is known, below.
        if (groupMembers(item)) groups.push(item.entity_id)
        else if (!fetched.has(capability)) reports.push(...observations(key, item, capabilities, temperatureUnit), ...partObservations(descriptor, parts, item, temperatureUnit, haModeIcons))
        else if (resource.available) calendars.push(item.entity_id)
        else reports.push(unavailableFetched(resource))
      }
      resourceCount = resourceKeys.size
      directory = { areas, labels, entities }
      for (const entity of groups) {
        const resource = known.get(entity)!
        indexGroup(entity, resource.state)
        reports.push(...entityObservations(entity, resource, resource.state), ...partObservations(resource.descriptor, resource.parts, resource.state, temperatureUnit, haModeIcons))
      }
      if (sensors.length) {
        const numericEntities = [...known].filter(([, resource]) => resource.capability === sensorNumber).map(([entity]) => entity)
        await Promise.all([
          initializeSensorPrecisions(numericEntities),
          channel.request({ type: 'subscribe_events', event_type: 'entity_registry_updated' }, 1800).catch(() => undefined),
        ])
        if (status) return
        for (const [entity, resource] of known) {
          if (isSensorCapability(resource.capability)) reports.push(
            observation(resource.descriptor.key, resource.state, temperatureUnit, resource.capability, sensorPrecisions.get(entity)),
          )
        }
      }
      for (const report of await Promise.all(calendars.map(entity => fetchReport(entity, known.get(entity)!)))) {
        if (status) return
        reports.push(report)
      }
      const snapshotId = randomUUID()
      await emit({
        type: 'catalog.complete', snapshotId, seq: ++seq,
        resources: [...known.values()].flatMap(resource => [resource.descriptor, ...resource.parts.map(part => describePart(resource.descriptor, part))]),
        resourcesOmitted,
      })
      const firstNumericUpdateAt = performance.now() + numericReportIntervalMs
      for (const resource of known.values()) if (resource.capability === sensorNumber) resource.nextNumericAt = firstNumericUpdateAt
      await emitObservations(reports, true)
      await emit({ ...envelope(), type: 'baseline.end', snapshotId })
      clearTimeout(startupTimer)
      if (status) return
      live = true
      if (registryMembershipChanged) { close('offline'); return }
      for (const [entity, item] of startingSensors) queueState(entity, item.state, item.refreshed)
      startingSensors.clear()
      if (registryUpdates.size) void refreshSensorPrecisions()
      refreshTimer = setInterval(() => void refreshStates(), refreshIntervalMs)
      calendarTimer = setInterval(() => {
        for (const [entity, resource] of known) if (fetched.has(resource.capability) && resource.available) void refreshFetched(entity)
      }, calendarIntervalMs)
      await flushStates()
    } catch (error) {
      close(error instanceof ProviderProtocolError || error instanceof ZodError || error instanceof HaRejected ? 'incompatible' : 'offline')
    }
  }

  function canInvoke(entity: string, resource: HomeAssistantResource) {
    const queued = pending.get(entity)
    return live && !status && channel.open && resource.available && (!queued || available(queued.state))
  }

  /** The Home Assistant service call for an action, or undefined when the entity doesn't offer it. */
  function serviceFor(invocation: ProviderInvocation, resource: HomeAssistantResource) {
    const { action, args } = invocation
    if (invocation.capability.startsWith('control.')) return controlService(invocation.capability, action, args, resource.state)
    if (invocation.capability === cover) return coverService(action, args, resource.state)
    if (invocation.capability === fanControl) return fanControlService(action, args, resource.state)
    if (invocation.capability === lightControl) return lightControlService(action, args, resource.state)
    if (invocation.capability === lightWarmth) return action === 'setWarmth' ? lightControlService(action, args, resource.state) : undefined
    if (invocation.capability === light) {
      if (action === 'setLevel') {
        // Brightness as a percentage; level 0 turns the light off, as Home Assistant and Apple Home treat it (HAK-99).
        const { level } = args
        if (typeof level !== 'number' || !Number.isInteger(level) || level < 0 || level > 100 || Object.keys(args).length !== 1) return undefined
        return level === 0 ? { domain: 'light', service: 'turn_off' } : { domain: 'light', service: 'turn_on', service_data: { brightness_pct: level } }
      }
      return action === 'setPower' && typeof args.isOn === 'boolean' && Object.keys(args).length === 1
        ? { domain: 'light', service: args.isOn ? 'turn_on' : 'turn_off' } : undefined
    }
    if (resource.capability === climate) return climateService(action, args, resource.state, lastModes.get(resource.state.entity_id))
    if (resource.capability === media && action === 'setPower') {
      return mediaFeatureSet(resource.state).setPower && typeof args.isOn === 'boolean' && Object.keys(args).length === 1
        ? { domain: 'media_player', service: args.isOn ? 'turn_on' : 'turn_off' } : undefined
    }
    if (resource.capability === media && (action === 'setShuffle' || action === 'setRepeat' || action === 'setSource')) {
      return mediaOptionService(action, args, resource.state)
    }
    if (resource.capability !== media || !Object.hasOwn(mediaFeatures, action) || !mediaFeatureSet(resource.state)[action as keyof typeof mediaFeatures]) {
      return undefined
    }
    if (action === 'setVolume') {
      const { volume } = args
      return typeof volume === 'number' && Number.isInteger(volume) && volume >= 0 && volume <= 100 && Object.keys(args).length === 1
        ? { domain: 'media_player', service: 'volume_set', service_data: { volume_level: volume / 100 } } : undefined
    }
    if (action === 'seek') {
      const { position } = args
      return typeof position === 'number' && Number.isFinite(position) && position >= 0 && position <= 604800 && Object.keys(args).length === 1
        ? { domain: 'media_player', service: 'media_seek', service_data: { seek_position: position } } : undefined
    }
    const services: Record<string, string> = { play: 'media_play', pause: 'media_pause', next: 'media_next_track', previous: 'media_previous_track' }
    return Object.keys(args).length === 0 ? { domain: 'media_player', service: services[action] } : undefined
  }

  /** climate.control.v1 actions as Home Assistant climate services; a mode, fan or swing must be one the entity lists. */
  function climateService(action: string, args: ProviderInvocation['args'], current: HomeAssistantState, lastMode?: string) {
    const keys = Object.keys(args)
    if (keys.length !== 1) return undefined
    const value = args[keys[0]!]
    const { attributes } = current
    if (action === 'setPower' && typeof value === 'boolean') return climatePower(value, current, lastMode)
    if (action === 'setTarget' && typeof value === 'number' && Number.isFinite(value)) {
      const report = climateReport(current, temperatureUnit)
      return value >= report.min && value <= report.max ? { domain: 'climate', service: 'set_temperature', service_data: { temperature: value } } : undefined
    }
    const choices: Record<string, [string, string, unknown]> = {
      setMode: ['set_hvac_mode', 'hvac_mode', attributes.hvac_modes], setFanMode: ['set_fan_mode', 'fan_mode', attributes.fan_modes],
      setSwing: ['set_swing_mode', 'swing_mode', attributes.swing_modes],
      setSwingHorizontal: ['set_swing_horizontal_mode', 'swing_horizontal_mode', attributes.swing_horizontal_modes],
    }
    if (!Object.hasOwn(choices, action) || typeof value !== 'string') return undefined
    const [service, field, offered] = choices[action]!
    return Array.isArray(offered) && offered.includes(value) ? { domain: 'climate', service, service_data: { [field]: value } } : undefined
  }

  async function callService(
    invocation: ProviderInvocation, entity: string, resource: HomeAssistantResource, call: NonNullable<ReturnType<typeof serviceFor>>,
  ): Promise<InvocationOutcome> {
    const deviceKey = resource.descriptor.key
    const remaining = () => Math.min(requestDeadlineMs, Date.parse(invocation.expiresAt) - Date.now())
    try {
      const entry = registryEntry.parse(await channel.request({ type: 'config/entity_registry/get', entity_id: entity }, remaining()))
      // This API can only act on an entity name. Refuse a removed, disabled or reassigned name.
      if (entry.id !== deviceKey || entry.entity_id !== entity || entry.disabled_by !== null) return 'declined'
    } catch {
      return 'declined'
    }

    const timeout = remaining()
    if (timeout <= 0 || !canInvoke(entity, resource)) return 'declined'
    try {
      await channel.request({ type: 'call_service', ...call, target: { entity_id: entity } }, timeout)
      return 'accepted'
    } catch (error) {
      return error instanceof HaRejected && error.code && preDispatchRejections.has(error.code) ? 'declined' : 'unknown'
    }
  }

  /**
   * Switches one member of a group (ADR-033 amendment, groups): the member must be listed by this group, mapped and
   * enabled, and switchable. The member's own service is called, under the group's command.
   */
  function invokeMember(invocation: ProviderInvocation, entity: string, resource: HomeAssistantResource) {
    const { member, isOn } = invocation.args
    if (!memberCapabilities.has(invocation.capability) || !resource.descriptor.capabilities.includes(invocation.capability)) return false
    if (Object.keys(invocation.args).length !== 2 || typeof member !== 'string' || typeof isOn !== 'boolean') return false
    const target = (groupMembersOf.get(entity) ?? []).find(item => known.get(item)?.descriptor.key === member)
    const memberResource = target === undefined ? undefined : known.get(target)
    if (!target || !memberResource || !memberResource.descriptor.capabilities.includes(controlPower)) return false
    const call = controlService(controlPower, 'setPower', { isOn }, memberResource.state)
    if (!call || !canInvoke(entity, resource) || !canInvoke(target, memberResource)) return false
    invoking.add(invocation.key)
    void callService(invocation, target, memberResource, call)
      .then(outcome => emit({ ...envelope(), type: 'result', invocationId: invocation.invocationId, outcome }))
      .catch(() => close('offline'))
      .finally(() => { invoking.delete(invocation.key) })
    return true
  }

  function invoke(input: ProviderInvocation) {
    if (!live || status || invoking.size >= maximumInvocations) return false
    const parsed = providerInvocationSchema.safeParse(input)
    if (!parsed.success) return false
    const invocation = parsed.data
    if (invoking.has(invocation.key) || Date.parse(invocation.expiresAt) <= Date.now()) return false
    // A part's key is its device's key, #, and the part's name (ADR-036).
    const mark = invocation.key.lastIndexOf('#')
    const deviceKey = mark < 0 ? invocation.key : invocation.key.slice(0, mark)
    const partName = mark < 0 ? undefined : invocation.key.slice(mark + 1)
    for (const [entity, resource] of known) {
      if (resource.descriptor.key !== deviceKey) continue
      if (partName === undefined && invocation.action === 'setMemberPower') return invokeMember(invocation, entity, resource)
      // Lights take setPower with a boolean isOn or setLevel with a 0-100 level; media players the actions their features allow; calendars none.
      const part = partName === undefined ? undefined : resource.parts.find(item => item.name === partName && item.capability === invocation.capability)
      const call = partName !== undefined
        ? part && partService(part.name, invocation.action, invocation.args, resource.state, climateTarget(resource.state, temperatureUnit))
        : resource.descriptor.capabilities.includes(invocation.capability) ? serviceFor(invocation, resource) : undefined
      if (!call || !canInvoke(entity, resource)) return false
      invoking.add(invocation.key)
      void callService(invocation, entity, resource, call)
        .then(outcome => emit({ ...envelope(), type: 'result', invocationId: invocation.invocationId, outcome }))
        .catch(() => close('offline'))
        .finally(() => { invoking.delete(invocation.key) })
      return true
    }
    return false
  }

  /**
   * Fetches a media player's cover art through Home Assistant's image proxy. Only the reference this player last
   * reported is fetched, so the credential can't be used to read anything else.
   */
  async function fetchArtwork(key: string, reference: string, signal: AbortSignal) {
    if (!live || status) return undefined
    const found = [...known].find(([, resource]) => resource.descriptor.key === key && resource.capability === media)
    if (!found) return undefined
    const [entity, resource] = found
    const match = /^\/api\/media_player_proxy\/([a-z0-9_]+\.[a-z0-9_]+)\?(cache=[A-Za-z0-9_-]{1,64})$/.exec(reference)
    if (!match || match[1] !== entity || mediaReport(resource.state).artwork !== reference) return undefined
    const { url, lookup } = await resolveHomeAssistantHttp(endpoint, '/api/media_player_proxy/' + entity, '?' + match[2], socketOptions)
    return readHttpImage(url, { limit: artworkLimitBytes, lookup, headers: { Authorization: 'Bearer ' + await tokens.current(signal) }, signal: AbortSignal.any([signal, lifetime.signal]) })
  }

  /** A calendar's events for exact civil dates (HAK-327). Answered live, never cached here: the server shares reports. */
  async function answerCalendarRange(key: string, range: CivilRange, maxItems: number, zone: string): Promise<CalendarRangeOutcome> {
    const found = live && !status ? [...known].find(([, resource]) => resource.descriptor.key === key && resource.capability === calendar) : undefined
    if (!found) return { issue: { code: 'CALENDAR_UNAVAILABLE', path: '', message: 'The calendar is not connected.' } }
    const [entity, resource] = found
    try {
      const result = await channel.request({
        type: 'call_service', domain: 'calendar', service: 'get_events', target: { entity_id: entity },
        service_data: { start_date_time: new Date(midnight(range.start, zone)).toISOString(), end_date_time: new Date(midnight(range.end, zone)).toISOString() },
        return_response: true,
      }, calendarRequestMs)
      return { report: calendarRangeReport(result, entity, resource.descriptor.label, range, maxItems, zone) }
    } catch {
      return { issue: { code: 'CALENDAR_UNAVAILABLE', path: '', message: 'Home Assistant did not list the events.' } }
    }
  }

  /** An entity's bounded history from the recorder (HAK-328). */
  async function answerHistory(key: string, request: HistoryRequest, zone: string, at?: number): Promise<RuntimeHistoryOutcome> {
    const found = live && !status ? [...known].find(([, resource]) => resource.descriptor.key === key) : undefined
    if (!found) return { issue: { code: 'HISTORY_UNAVAILABLE', path: '', message: 'Home Assistant is not connected.' } }
    const [entity, resource] = found
    const unit = typeof resource.state.attributes.unit_of_measurement === 'string' ? resource.state.attributes.unit_of_measurement.trim().slice(0, 16) : ''
    return homeAssistantHistory(body => channel.request(body, requestDeadlineMs),
      { id: entity, unit, capabilities: resource.descriptor.capabilities }, request, zone, at)
  }

  /**
   * Search results for the Settings tab's lists (HAK-390): areas and labels by name, entities by name or entity ID. An
   * empty search lists every area or label, and no entities.
   */
  async function searchOptions(key: string, query: string) {
    if (!directory) return undefined
    const text = query.trim().toLowerCase()
    const rank = (name: string) => name.toLowerCase().startsWith(text) ? 0 : 1
    const named = (items: { id: string; name: string }[]) => items
      .filter(item => item.name.toLowerCase().includes(text))
      .sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name))
      .slice(0, 50).map(item => ({ value: item.id, label: item.name }))
    if (key === 'areas') return named(directory.areas)
    if (key === 'labels') return named(directory.labels)
    if (key !== 'include' && key !== 'exclude') return []
    if (!text) return []
    return directory.entities
      .filter(item => item.name.toLowerCase().includes(text) || item.entity.includes(text))
      .sort((a, b) => rank(a.name) - rank(b.name) || a.name.localeCompare(b.name))
      .slice(0, 50).map(item => ({ value: item.id, label: item.name.slice(0, 120), detail: item.entity.slice(0, 120) }))
  }

  void initialize()
  return {
    closed, invoke, fetchArtwork, calendarRange: answerCalendarRange, history: answerHistory, close: () => close('stopped'),
    options: (key: string, query: string) => searchOptions(key, query),
  }
}
