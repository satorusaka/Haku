// Home Assistant for Haku (HAK-568), over its WebSocket API. Haku says which resources are in use, and only those
// entities are followed. The other files here say what an entity means to Haku.
import { defineRuntimeModule } from 'haku-sdk/runtime'
import type { RuntimeCalendarAnswer, RuntimeConnectionEvent, RuntimeHistory, RuntimeReport, RuntimeSettingOption } from 'haku-sdk/runtime'
import { calendarReport } from './calendar.ts'
import type { CalendarItem } from './calendar.ts'
import { hvacModes } from './climate.ts'
import { controlPower, controlReport, controlService, groupMembers } from './controls.ts'
import {
  available, capabilitiesOf, climateTarget, describe, describePart, entityLabel, entityReport, fetched, mapped, memberCapabilities, serviceFor, tasks, weather,
} from './entity.ts'
import type { EntityResource, Members } from './entity.ts'
import { createFeed } from './feed.ts'
import type { FeedMessage } from './feed.ts'
import { bucketWidth, deltasFrom, envelopeFrom, historyRow, intervalsFrom, iso, kindOf as historyKinds, samplesFrom } from './history.ts'
import type { StatisticRow } from './history.ts'
import { ask, authenticate, baseOf, canSignIn, connect, HomeAssistantError, listed, refused, whatAnswers } from './home.ts'
import type { Context } from './home.ts'
import { deviceParts, modeIcons, partReport, partService } from './parts.ts'
import type { DevicePart, ModeIcons } from './parts.ts'
import { isSensor, isSensorCapability, sensorState } from './sensors.ts'
import { calendarDays, kindOf, picked } from './settings.ts'
import type { Settings } from './settings.ts'
import type { HomeAssistantState, ServiceCall, Zone } from './state.ts'
import { createTaskLists } from './tasks.ts'
import type { TodoItem } from './tasks.ts'
import { weatherReport } from './weather.ts'
import type { ForecastEntry } from './weather.ts'

/** The most resources Haku lists for a connection. Sensors past it are left out first. */
const mostResources = 10_000
/** A home with at most this many entities has its states kept from the list, so the first reading has every value. */
const smallHome = 2000
/** Home Assistant didn't do anything for a command it refused this way. */
const notDone = new Set(['unauthorized', 'not_found', 'invalid_format'])
/** What an entry's change in the registry has to touch for the list to change with it. */
const listFields = ['entity_id', 'disabled_by', 'hidden_by', 'entity_category', 'device_class', 'area_id', 'device_id', 'labels', 'name', 'icon', 'options']
const dayMs = 24 * 60 * 60 * 1000

type Entry = {
  id: string; entity_id: string; disabled_by: string | null; entity_category?: string | null; hidden_by?: string | null
  area_id?: string | null; device_id?: string | null; labels?: string[]
}
/** Home Assistant sends `parent_device_id` from 2026.9. */
type Device = { id: string; area_id: string | null; parent_device_id?: string | null }
/** An entity Haku lists. */
type Known = {
  entity: string
  resource: EntityResource
  /** Its parts, each a resource of its own (ADR-036). They stay while it is unavailable. */
  parts: DevicePart[]
  area?: string
  /** A group's members, by entity. */
  members?: string[]
  /** About how long its state is, in characters. */
  size: number
}

const feed = createFeed()
const lists = createTaskLists()
/** What Haku lists, by entity, and each entity by its registry id, which is its key. */
let known = new Map<string, Known>()
let byKey = new Map<string, Known>()
/** The keys in use, and the used groups each entity belongs to. */
let used = new Set<string>()
let groups = new Map<string, Set<Known>>()
let precisions = new Map<string, number>()
let icons: ModeIcons = {}
let directory: { areas: Named[]; labels: Named[]; entities: (Named & { entity: string })[] } = { areas: [], labels: [], entities: [] }
type Named = { id: string; name: string }
let place = { timeZone: 'UTC', unit: '°C', name: null as string | null }
let connected = false
/** How many resources are listed. */
let total = 0
let registryEvents: number | undefined
/** Each climate unit's last mode that wasn't off, so switching it on brings that back. */
const lastModes = new Map<string, string>()
const busy = new Set<string>()

const zoneOf = (ctx: Context, zone: string): Zone => ({ date: at => ctx.time.date(at, zone), midnight: date => Date.parse(ctx.time.midnight(date, zone)) })
const partKey = (item: Known, part: DevicePart) => `${item.resource.key}#${part.name}`
const resourcesOf = (item: Known) => [item.resource, ...item.parts.map(part => describePart(item.resource, part))]

/** The cover's address, with the token Home Assistant put in it for this player. Haku fetches it and never shows the address. */
function picture(ctx: Context, { attributes }: HomeAssistantState) {
  const path = [attributes.entity_picture, attributes.entity_picture_local].find(value => typeof value === 'string' && value.startsWith('/api/media_player_proxy/'))
  const address = path === undefined ? '' : baseOf(ctx.settings) + path
  return address && address.length <= 1024 ? address : null
}

function noted(state: HomeAssistantState) {
  if (state.entity_id.startsWith('climate.') && state.state !== 'off' && (hvacModes as readonly string[]).includes(state.state)) lastModes.set(state.entity_id, state.state)
}

/** Every listed member counts, those that switch and are on count as on, and up to 32 are named. */
function membersOf(item: Known): Members | undefined {
  if (!item.members) return undefined
  const items: Members['items'] = []
  let on = 0
  for (const entity of item.members) {
    const member = known.get(entity)
    const state = feed.states.get(entity)
    if (!member?.resource.capabilities.includes(controlPower) || !state || !available(state)) continue
    const isOn = controlReport(controlPower, state)?.isOn === true
    if (isOn) on++
    if (items.length < 32) items.push({ key: member.resource.key, label: member.resource.label, isOn })
  }
  return { total: Math.min(10_000, item.members.length), on, items }
}

async function calendarNow(ctx: Context, item: Known) {
  const now = ctx.now()
  const days = calendarDays(ctx.settings)
  const events = await eventsBetween(ctx, item.entity, new Date(now).toISOString(), new Date(now + days * dayMs).toISOString())
  return calendarReport(events, item.resource.label, zoneOf(ctx, place.timeZone), now, days)
}
const eventsBetween = (ctx: Context, entity: string, start: string, end: string) => listed<CalendarItem>(ctx, {
  type: 'call_service', domain: 'calendar', service: 'get_events', target: { entity_id: entity },
  service_data: { start_date_time: start, end_date_time: end }, return_response: true,
}, `result.response.${entity}.events`, ['start', 'end', 'summary', 'uid', 'recurrence_id', 'location'], 3000)

/** The weather now, with its forecasts. One the weather service doesn't offer is left out. */
async function weatherNow(ctx: Context, state: HomeAssistantState) {
  const forecast = (type: 'hourly' | 'daily') => listed<ForecastEntry>(ctx, {
    type: 'call_service', domain: 'weather', service: 'get_forecasts', target: { entity_id: state.entity_id }, service_data: { type }, return_response: true,
  }, `result.response.${state.entity_id}.forecast`, ['datetime', 'condition', 'temperature', 'templow', 'precipitation_probability'], 3000).catch(() => [])
  const [hourly, daily] = await Promise.all([forecast('hourly'), forecast('daily')])
  return weatherReport(state, hourly, daily, place.unit, zoneOf(ctx, place.timeZone), ctx.now(), place.name)
}

/** What an entity reports for the keys asked for. Nothing yet for one Home Assistant hasn't said the state of. */
async function reportsOf(ctx: Context, item: Known, keys: ReadonlySet<string>): Promise<RuntimeReport[]> {
  const state = feed.states.get(item.entity)
  if (!state && !feed.missing(item.entity)) return []
  const { key } = item.resource
  const capability = item.resource.capabilities[0]!
  if (fetched.has(capability)) {
    const value = !keys.has(key) || !state || !available(state) ? null
      : await (capability === weather ? weatherNow(ctx, state) : capability === tasks ? lists.read(ctx, item.entity) : calendarNow(ctx, item)).catch(() => null)
    return keys.has(key) ? [{ key, capability, value }] : []
  }
  const members = membersOf(item)
  const own = keys.has(key) ? item.resource.capabilities.filter(name => !Object.hasOwn(historyKinds, name)) : []
  const target = state && climateTarget(state, place.unit)
  return [
    ...own.map(name => ({
      key, capability: name,
      value: state ? entityReport(name, state, { unit: place.unit, precision: precisions.get(item.entity), members, picture: value => picture(ctx, value) }) : null,
    })),
    ...item.parts.filter(part => keys.has(partKey(item, part))).map(part => ({
      key: partKey(item, part), capability: part.capability, value: state && available(state) ? partReport(part.name, state, target, icons) : null,
    })),
  ]
}

/** Reads entities a few at a time: calendars and forecasts are asked for, and only so many questions can wait. */
async function reports(ctx: Context, items: Iterable<Known>, keys: ReadonlySet<string>) {
  const all = [...items]
  const found: RuntimeReport[] = []
  while (all.length) found.push(...(await Promise.all(all.splice(0, 6).map(item => reportsOf(ctx, item, keys)))).flat())
  return found
}

/** Follows the entities in use, and the members of the groups among them. */
async function followInUse(ctx: Context) {
  const items = new Set([...used].flatMap(key => byKey.get(key.split('#')[0]!) ?? []))
  const wanted = new Set([...items].map(({ entity }) => entity))
  groups = new Map()
  for (const item of items) for (const member of item.members ?? []) {
    if (!known.has(member)) continue
    wanted.add(member)
    groups.set(member, (groups.get(member) ?? new Set()).add(item))
  }
  await feed.follow(ctx, wanted, entity => known.get(entity)?.size ?? 0)
  await followLists(ctx)
}

/** Follows the tasks of the to-do lists in use that Home Assistant can reach. A list's state is only how many tasks are left. */
const followLists = (ctx: Context) => lists.follow(ctx, new Set(listsInUse().filter(({ entity }) => {
  const state = feed.states.get(entity)
  return state && available(state)
}).map(({ entity }) => entity)))
const listsInUse = () => [...used].flatMap(key => byKey.get(key) ?? []).filter(({ resource }) => resource.capabilities[0] === tasks)

/** Whether the Owner brings an entity in (HAK-390): leaving it out wins, and bringing it in skips the other choices. */
function chooser(settings: Settings, areaOf: (entry: Entry) => string | undefined) {
  const [areas, labels, include, exclude] = [settings.areas, settings.labels, settings.include, settings.exclude].map(picked) as [Set<string>, Set<string>, Set<string>, Set<string>]
  return (entry: Entry, state: HomeAssistantState, capability: string) => {
    if (exclude.has(entry.id)) return false
    if (include.has(entry.id)) return true
    const kind = kindOf(entry.entity_id)
    if (kind && settings[kind] === false) return false
    if (settings.bringIn === 'areas' && !areas.has(areaOf(entry) ?? '')) return false
    if (settings.bringIn === 'labels' && !entry.labels?.some(label => labels.has(label))) return false
    if (!isSensorCapability(capability)) return true
    // Hidden, diagnostic and config sensors come in when the Owner asks. A diagnostic battery always does.
    if (entry.hidden_by != null && !settings.hidden) return false
    return entry.entity_category == null || settings.diagnostic === true || (entry.entity_category === 'diagnostic' && state.attributes.device_class === 'battery')
  }
}

/** Lists the entity again when its new state changes its name, icon, parts or what it can do. */
async function relabel(ctx: Context, item: Known, state: HomeAssistantState) {
  const capabilities = capabilitiesOf(state, item.resource.capabilities[0])
  if (!capabilities.length && isSensor(item.entity)) {
    await ctx.resources.reload()
    return
  }
  const before = new Map(resourcesOf(item).map(resource => [resource.key, JSON.stringify(resource)]))
  const count = before.size
  item.resource = { ...describe(item.resource.key, state, capabilities.length ? capabilities : item.resource.capabilities, item.area), ...item.resource.timed ? { timed: true } : {} }
  // An unavailable entity's state may leave out what it lists, so its parts stay until it is back.
  if (!isSensor(item.entity) && available(state)) {
    item.parts = deviceParts(state)
    const members = groupMembers(state)
    if (members?.join() !== item.members?.join()) {
      item.members = members
      await followInUse(ctx)
    }
  }
  const changed = resourcesOf(item).filter(resource => before.get(resource.key) !== JSON.stringify(resource))
  for (const { key } of resourcesOf(item)) before.delete(key)
  total += resourcesOf(item).length - count
  // A home over the limit is listed again, which leaves out a sensor to make room.
  if (total > mostResources) return ctx.resources.reload()
  if (changed.length) await ctx.resources.upsert(changed)
  if (before.size) await ctx.resources.retire([...before.keys()])
}

/** Calls a service on an entity, once its name is known to still belong to it. */
async function call(ctx: Context, item: Known, service: ServiceCall): Promise<'accepted' | 'declined'> {
  // Home Assistant only takes an entity's name here. A removed, disabled or reassigned one is refused.
  const entry: Entry | undefined = await ask(ctx, { type: 'config/entity_registry/get', entity_id: item.entity }, { timeoutMs: 2000 }).then(({ answer }) => answer.result, () => undefined)
  if (entry?.id !== item.resource.key || entry.entity_id !== item.entity || entry.disabled_by !== null) return 'declined'
  try {
    await ask(ctx, { type: 'call_service', ...service, target: { entity_id: item.entity } }, { timeoutMs: 4000 })
    return 'accepted'
  } catch (error) {
    if (error instanceof HomeAssistantError && notDone.has(error.code)) return 'declined'
    throw error
  }
}

/** Reads the home: what there is, what the Owner brings in, and how each entity is listed. */
async function list(ctx: Context) {
  const { settings } = ctx
  if (!connected) {
    await connect(ctx)
    connected = true
  }
  const config = (await ask(ctx, { type: 'get_config' })).answer.result
  // While Home Assistant starts, it lists only some of its entities. The others would retire.
  if (config.state !== undefined && config.state !== 'RUNNING') throw new Error('Home Assistant is still starting.')
  registryEvents ??= (await ask(ctx, { type: 'subscribe_events', event_type: 'entity_registry_updated' })).id
  const optional = <Item>(answer: Promise<Item[]>) => answer.catch(error => {
    if (error instanceof HomeAssistantError) return []
    throw error
  })
  const [entries, areas, labels, devices, shown, drawn] = await Promise.all([
    listed<Entry>(ctx, { type: 'config/entity_registry/list' }, 'result', ['id', 'entity_id', 'disabled_by', 'entity_category', 'hidden_by', 'area_id', 'device_id', 'labels']),
    optional(listed<{ area_id: string; name: string }>(ctx, { type: 'config/area_registry/list' }, 'result', ['area_id', 'name'])),
    optional(listed<{ label_id: string; name: string }>(ctx, { type: 'config/label_registry/list' }, 'result', ['label_id', 'name'])),
    optional(listed<Device>(ctx, { type: 'config/device_registry/list' }, 'result', ['id', 'area_id', 'parent_device_id'])),
    optional(listed<{ ei: string; dp?: number }>(ctx, { type: 'config/entity_registry/list_for_display' }, 'result.entities', ['ei', 'dp'])),
    // Home Assistant's own icons for mode options (HAK-301).
    ask(ctx, { type: 'frontend/get_icons', category: 'entity_component', integration: ['climate', 'fan'] }).then(({ answer }) => answer.result, () => undefined),
  ])
  icons = modeIcons(drawn)
  precisions = new Map(shown.flatMap(({ ei, dp }) => dp === undefined ? [] : [[ei, dp] as const]))
  let timeZone = String(config.time_zone)
  try { ctx.time.date(0, timeZone) } catch { timeZone = 'UTC' }
  const name = typeof config.location_name === 'string' ? config.location_name.trim().slice(0, 80) : ''
  place = { timeZone, unit: config.unit_system?.temperature === '°F' ? '°F' : '°C', name: name || null }

  const registered = new Map(entries.map(entry => [entry.entity_id, entry]))
  const areaNames = new Map(areas.map(area => [area.area_id, area.name.trim()]))
  const deviceAreas = new Map(devices.map(device => [device.id, device.area_id]))
  // A child device, such as one outlet of a power strip, is in its parent's area unless it has its own. A parent is never a child.
  for (const { id, area_id, parent_device_id } of devices) if (area_id == null && parent_device_id) deviceAreas.set(id, deviceAreas.get(parent_device_id) ?? null)
  const areaOf = (entry: Entry) => entry.area_id ?? deviceAreas.get(entry.device_id ?? '') ?? undefined
  const chosen = chooser(settings, areaOf)
  const devicesFound: Known[] = []
  const sensors: Known[] = []
  const entities: typeof directory.entities = []
  const add = (item: Known) => (isSensor(item.entity) ? sensors : devicesFound).push(item)
  const small = entries.length <= smallHome
  const seen = new Set<string>()
  // Last, so an entity that was just added is there.
  const answer = await ask<HomeAssistantState>(ctx, { type: 'get_states' }, { list: 'result', fields: ['entity_id', 'state', 'attributes', 'last_changed', 'last_updated'] })
  for await (const page of answer.pages()) for (const state of page) {
    const entry = registered.get(state.entity_id)
    if (!entry || entry.disabled_by || !mapped(state.entity_id)) continue
    seen.add(state.entity_id)
    const before = known.get(state.entity_id)
    const capabilities = capabilitiesOf(state, before?.resource.capabilities[0])
    const capability = capabilities[0]
    // A fixed cover or a date has nothing Haku shows.
    if (!capability) continue
    entities.push({ id: entry.id, entity: state.entity_id, name: entityLabel(state) })
    if (!chosen(entry, state, capability)) continue
    const area = settings.names === 'area' ? areaNames.get(areaOf(entry) ?? '') : undefined
    noted(state)
    if (small) feed.offer(state)
    add({
      entity: state.entity_id, area, size: JSON.stringify(state.attributes).length + 100, members: groupMembers(state),
      parts: before && before.resource.key === entry.id && !available(state) ? before.parts : deviceParts(state),
      resource: { ...describe(entry.id, state, capabilities, area), ...fetched.has(capability) ? { timed: true } : {} },
    })
  }
  // An integration that reloads takes its entities away for a moment. One that is still registered stays listed.
  for (const item of known.values()) {
    const entry = registered.get(item.entity)
    if (!seen.has(item.entity) && entry?.id === item.resource.key && !entry.disabled_by) add(item)
  }

  sensors.sort((a, b) => a.entity < b.entity ? -1 : 1)
  const all = new Map<string, Known>()
  let page: EntityResource[] = []
  let count = 0
  let left = 0
  for (const item of [...devicesFound, ...sensors]) {
    const resources = resourcesOf(item)
    if (count + resources.length > mostResources) {
      left++
      continue
    }
    count += resources.length
    all.set(item.entity, item)
    page.push(...resources)
    if (page.length < 500) continue
    await ctx.resources.upsert(page)
    page = []
  }
  if (left) ctx.log('warn', `Haku lists ${mostResources} resources, so ${left} entities were left out. Choose what to bring in under Settings.`)
  known = all
  total = count
  byKey = new Map([...all.values()].map(item => [item.resource.key, item]))
  directory = {
    areas: areas.map(area => ({ id: area.area_id, name: area.name })), labels: labels.map(label => ({ id: label.label_id, name: label.name })), entities,
  }
  return page
}

/** What Home Assistant said, one message at a time. Returns the entities to report, and reports of short pulses. */
async function hear(ctx: Context, event: RuntimeConnectionEvent, changed: Set<Known>, pulses: RuntimeReport[]) {
  if (event.type === 'open') {
    await authenticate(ctx)
    await ctx.resources.reload()
  }
  if (event.type === 'closed' || event.type === 'dropped') {
    feed.forget()
    lists.forget()
    changed.clear()
    pulses.length = 0
    if (event.type === 'closed') registryEvents = undefined
  }
  // Only a very long to-do list is pushed in one message this large. It is read again instead, a part at a time.
  if (event.type === 'skipped') for (const item of listsInUse()) changed.add(item)
  if (event.type !== 'message' || typeof event.data !== 'string') return
  const said = JSON.parse(event.data) as { type: string; id: number; event?: FeedMessage & { items?: TodoItem[]; event_type?: string; data?: { action: string; entity_id: string; changes?: object } } }
  // Home Assistant closes the connection after this. Haku opens it again, and it signs in with the new token.
  if (said.type === 'auth_invalid') await refused(ctx)
  if (said.type !== 'event' || !said.event) return
  if (said.event.event_type) {
    const { action, entity_id: entity, changes = {} } = said.event.data!
    if (mapped(entity) && (action !== 'update' || Object.keys(changes).some(field => listFields.includes(field)))) await ctx.resources.reload()
    return
  }
  if (said.event.items) {
    const item = known.get(lists.changed(said.id) ?? '')
    if (item) changed.add(item)
    return
  }
  const heard: [Known, HomeAssistantState | undefined][] = []
  feed.take(said.id, said.event, (entity, state) => {
    const item = known.get(entity)
    if (item) heard.push([item, state])
  })
  for (const [item, state] of heard) {
    if (state) {
      noted(state)
      await relabel(ctx, item, state)
    }
    changed.add(item)
    for (const group of groups.get(item.entity) ?? []) changed.add(group)
    // A door that opens and closes between two readings still shows as opened.
    if (item.resource.capabilities[0] === sensorState) pulses.push(...await reportsOf(ctx, item, used))
  }
}

export const { identify, catalog, refresh, follow, message, invoke, history, calendar, options } = defineRuntimeModule<Settings>({
  identify: whatAnswers,

  // Empty until the Owner signs in. The connection saves without it.
  catalog: async ctx => canSignIn(ctx) ? list(ctx) : [],

  async refresh(ctx, keys) {
    return reports(ctx, new Set(keys.flatMap(key => byKey.get(key.split('#')[0]!) ?? [])), new Set(keys))
  },

  async follow(ctx, keys) {
    used = new Set(keys)
    if (connected) await followInUse(ctx)
  },

  async message(ctx, events) {
    const changed = new Set<Known>()
    const pulses: RuntimeReport[] = []
    for (const event of events) await hear(ctx, event, changed, pulses)
    // One that came into reach is followed from now on. One that went is followed afresh when it is back.
    if (listsInUse().some(item => changed.has(item))) await followLists(ctx)
    return [...pulses, ...await reports(ctx, [...changed].filter(item => item.resource.capabilities[0] !== sensorState), used)]
  },

  async invoke(ctx, { key, capability, action, args }) {
    // Two tasks of a list can be ticked at once. Everything else takes one command at a time.
    const turn = capability === tasks ? `${key}#${args.item}` : key
    if (busy.has(turn)) return 'declined'
    const [id, partName] = key.split('#') as [string, string?]
    const item = byKey.get(id)
    const state = item && feed.states.get(item.entity)
    if (!item || !state || !available(state)) return 'declined'
    let target = item
    let service: ServiceCall | undefined
    if (partName !== undefined) {
      const part = item.parts.find(({ name, capability: own }) => name === partName && own === capability)
      service = part && partService(part.name, action, args, state, climateTarget(state, place.unit))
    } else if (!item.resource.capabilities.includes(capability)) return 'declined'
    else if (action === 'setMemberPower') {
      // One member of a group: the group has to list it, and it is switched by its own service.
      const { member, isOn } = args
      const found = memberCapabilities.has(capability) && Object.keys(args).length === 2 && typeof isOn === 'boolean'
        ? item.members?.map(entity => known.get(entity)).find(other => other?.resource.key === member) : undefined
      const memberState = found && feed.states.get(found.entity)
      if (!found?.resource.capabilities.includes(controlPower) || !memberState || !available(memberState)) return 'declined'
      target = found
      service = controlService(controlPower, 'setPower', { isOn }, memberState)
    } else if (capability === tasks) service = lists.service(state, action, args)
    else service = serviceFor({ capability, action, args }, state, place.unit, lastModes.get(item.entity))
    if (!service) return 'declined'
    busy.add(turn)
    try { return await call(ctx, target, service) } finally { busy.delete(turn) }
  },

  async history(ctx, { key, kind, window: span, resolution, maxItems }): Promise<RuntimeHistory | null> {
    const item = byKey.get(key)
    if (!item?.resource.capabilities.some(name => Object.hasOwn(historyKinds, name) && historyKinds[name as keyof typeof historyKinds] === kind)) return null
    const window = { start: Date.parse(span.start), end: Date.parse(span.end) }
    const observed = Math.min(ctx.now(), window.end)
    const range = { start_time: new Date(window.start).toISOString(), end_time: new Date(observed).toISOString() }
    const unitOf = feed.states.get(item.entity)?.attributes.unit_of_measurement
    const unit = typeof unitOf === 'string' ? unitOf.trim().slice(0, 16) : ''
    // The recorder answers for the whole window up to now. Time it holds nothing for shows as a gap.
    const known = { coverage: observed > window.start ? [{ start: span.start, end: iso(observed) }] : [], asOf: iso(observed) }
    if (kind === 'delta') {
      const period = resolution === 'day' || resolution === 'hour' ? resolution : '5minute'
      const rows = await listed<StatisticRow>(ctx, { type: 'recorder/statistics_during_period', ...range, statistic_ids: [item.entity], period, types: ['change'] },
        `result.${item.entity}`, ['start', 'end', 'change'])
      return { unit, buckets: deltasFrom(rows, window, observed).slice(-maxItems), ...known }
    }
    const rows = (await listed<{ s: string; lu?: number; lc?: number }>(ctx, {
      type: 'history/history_during_period', ...range, entity_ids: [item.entity], minimal_response: true, no_attributes: true,
      significant_changes_only: false, include_start_time_state: true,
    }, `result.${item.entity}`, ['s', 'lu', 'lc'])).map(row => historyRow(row, window.start))
    if (kind === 'state') return { unit: '', intervals: intervalsFrom(rows, window, observed).slice(-maxItems), ...known }
    if (kind === 'sample') return { unit, samples: samplesFrom(rows, window, observed, maxItems), ...known }
    return { unit, buckets: envelopeFrom(rows, window, observed, bucketWidth(window, resolution, maxItems)), ...known }
  },

  async calendar(ctx, { key, start, end, zone }): Promise<RuntimeCalendarAnswer | null> {
    const item = byKey.get(key)
    if (!item) return null
    const at = (time: string) => /^\d{4}-\d{2}-\d{2}$/.test(time) ? ctx.time.midnight(time, zone) : time
    const events = await eventsBetween(ctx, item.entity, at(start), at(end))
    return {
      // One entry without real times would have Haku refuse them all.
      events: events.filter(event => Date.parse(event.end) >= Date.parse(event.start)).map(event => {
        const allDay = event.start.length === 10 && event.end.length === 10
        return {
          id: typeof event.uid === 'string' ? [event.uid, event.recurrence_id ?? '', event.start].join('/') : [event.summary, event.start, event.end].join('/'),
          title: typeof event.summary === 'string' ? event.summary : '', start: at(event.start), end: at(event.end), allDay,
          ...allDay ? { startDate: event.start, endDate: event.end } : {}, location: typeof event.location === 'string' ? event.location : null,
        }
      }),
    }
  },

  /** Areas and labels by name, and entities by name or id. An empty search lists every area or label, and no entities. */
  options(_ctx, key, { query }): RuntimeSettingOption[] {
    const text = query.trim().toLowerCase()
    const found = <Item extends Named>(items: Item[], also: (item: Item) => boolean = () => false) => items
      .filter(item => item.name.toLowerCase().includes(text) || also(item))
      .sort((a, b) => Number(!a.name.toLowerCase().startsWith(text)) - Number(!b.name.toLowerCase().startsWith(text)) || (a.name < b.name ? -1 : 1))
      .slice(0, 50)
    if (key === 'areas' || key === 'labels') return found(directory[key]).map(({ id, name }) => ({ value: id, label: name }))
    if (!text) return []
    return found(directory.entities, ({ entity }) => entity.includes(text)).map(({ id, name, entity }) => ({ value: id, label: name.slice(0, 120), detail: entity.slice(0, 120) }))
  },
})
