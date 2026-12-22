// The states Home Assistant pushes for the entities in use, with `subscribe_entities`: each entity's whole state first,
// then only what changed.
import { ask, HomeAssistantError } from './home.ts'
import type { Context } from './home.ts'
import type { HomeAssistantState } from './state.ts'

/** A state as the feed sends it. Times are in seconds, and `lu` is left out when it is the same as `lc`. */
type Compact = { s?: string; a?: Record<string, unknown>; lc?: number; lu?: number }
export type FeedMessage = { a?: Record<string, Compact>; c?: Record<string, { '+'?: Compact; '-'?: { a?: string[] } }>; r?: string[] }

/** The most a subscription may hold. Its first message carries every state whole, and Haku takes messages of up to 256 KiB. */
const most = { entities: 300, characters: 80_000 }
/** How many more subscriptions than needed there may be before they are made afresh. */
const spare = 8
/** What Haku reads from an entity's attributes. The rest is not kept: with everything in use there are thousands of states. */
const kept = new Set([
  'friendly_name', 'icon', 'device_class', 'state_class', 'unit_of_measurement', 'supported_features', 'options', 'entity_id',
  'brightness', 'color_mode', 'supported_color_modes', 'color_temp_kelvin', 'min_color_temp_kelvin', 'max_color_temp_kelvin', 'effect', 'effect_list',
  'media_title', 'media_artist', 'media_album_name', 'media_duration', 'media_position', 'media_position_updated_at', 'source', 'source_list', 'app_name',
  'entity_picture', 'entity_picture_local', 'volume_level', 'is_volume_muted', 'shuffle', 'repeat',
  'percentage', 'percentage_step', 'oscillating', 'direction', 'current_position', 'min', 'max', 'step',
  'hvac_modes', 'hvac_action', 'current_temperature', 'temperature', 'min_temp', 'max_temp', 'target_temp_step', 'fan_mode', 'fan_modes',
  'preset_mode', 'preset_modes', 'swing_mode', 'swing_modes', 'swing_horizontal_mode', 'swing_horizontal_modes',
  'temperature_unit', 'humidity', 'apparent_temperature', 'wind_speed', 'wind_speed_unit', 'wind_bearing', 'uv_index',
])
const keep = (attributes: Record<string, unknown>) => Object.fromEntries(Object.entries(attributes).filter(([name]) => kept.has(name)))
export const trimmed = (state: HomeAssistantState): HomeAssistantState => ({ ...state, attributes: keep(state.attributes) })
const time = (seconds: number) => new Date(seconds * 1000).toISOString()

/** The state after a change, or undefined when nothing Haku reads is different. */
function changed(before: HomeAssistantState, { '+': added = {}, '-': removed }: { '+'?: Compact; '-'?: { a?: string[] } }): HomeAssistantState | undefined {
  const attributes = keep(added.a ?? {})
  const gone = (removed?.a ?? []).filter(name => name in before.attributes)
  const at = added.lc ?? added.lu
  if (added.s === undefined && added.lc === undefined && !Object.keys(attributes).length && !gone.length) return undefined
  const after = {
    ...before, state: added.s ?? before.state, attributes: { ...before.attributes, ...attributes },
    ...at === undefined ? {} : { last_updated: time(at) }, ...added.lc === undefined ? {} : { last_changed: time(added.lc) },
  }
  for (const name of gone) delete after.attributes[name]
  return after
}

type Subscription = { entities: ReadonlySet<string>; heard: boolean }

export function createFeed() {
  const states = new Map<string, HomeAssistantState>()
  const subscriptions = new Map<number, Subscription>()
  /** Subscriptions whose first message came before the answer that says they are made. */
  const early = new Set<number>()
  /** Subscriptions that ended, which may still have messages on the way. */
  const ended = new Set<number>()
  const covered = () => new Set([...subscriptions.values()].flatMap(({ entities }) => [...entities]))

  async function subscribe(ctx: Context, entities: string[], sizeOf: (entity: string) => number) {
    while (entities.length) {
      const chunk: string[] = []
      let characters = 0
      while (entities.length && chunk.length < most.entities && (!chunk.length || characters + sizeOf(entities[0]!) <= most.characters)) {
        characters += sizeOf(entities[0]!)
        chunk.push(entities.shift()!)
      }
      const { id } = await ask(ctx, { type: 'subscribe_entities', entity_ids: chunk })
      subscriptions.set(id, { entities: new Set(chunk), heard: early.delete(id) })
    }
  }
  async function unsubscribe(ctx: Context, id: number) {
    subscriptions.delete(id)
    ended.add(id)
    await ask(ctx, { type: 'unsubscribe_events', subscription: id }).catch(error => { if (!(error instanceof HomeAssistantError)) throw error })
  }

  return {
    states,
    /** Follows exactly these entities from now on. `sizeOf` says how many characters an entity's state takes. */
    async follow(ctx: Context, wanted: ReadonlySet<string>, sizeOf: (entity: string) => number) {
      for (const [id, { entities }] of [...subscriptions]) if (![...entities].some(entity => wanted.has(entity))) await unsubscribe(ctx, id)
      const before = covered()
      const missing = [...wanted].filter(entity => !before.has(entity))
      if (missing.length && subscriptions.size > wanted.size / most.entities + spare) {
        const old = [...subscriptions.keys()]
        await subscribe(ctx, [...wanted], sizeOf)
        for (const id of old) await unsubscribe(ctx, id)
      } else await subscribe(ctx, missing, sizeOf)
      const now = covered()
      for (const entity of states.keys()) if (!now.has(entity)) states.delete(entity)
    },
    /** Keeps a state from Home Assistant's list, unless the feed says it already. */
    offer(state: HomeAssistantState) {
      if (![...subscriptions.values()].some(({ entities }) => entities.has(state.entity_id))) states.set(state.entity_id, trimmed(state))
    },
    /** Whether Home Assistant said it has no state for an entity that is followed. */
    missing: (entity: string) => !states.has(entity) && [...subscriptions.values()].some(({ entities, heard }) => heard && entities.has(entity)),
    /** Takes a message of the feed. Hears each entity whose state is new, or gone. */
    take(id: number, { a = {}, c = {}, r = [] }: FeedMessage, hear: (entity: string, state: HomeAssistantState | undefined) => void) {
      if (ended.has(id)) return
      const subscription = subscriptions.get(id)
      if (!subscription) early.add(id)
      const first = !subscription?.heard
      if (subscription) subscription.heard = true
      for (const [entity, { s = 'unknown', a: attributes = {}, lc = 0, lu = lc }] of Object.entries(a)) {
        const state = { entity_id: entity, state: s, attributes: keep(attributes), last_updated: time(lu), last_changed: time(lc) }
        const before = states.get(entity)
        states.set(entity, state)
        // The first message repeats what was just listed.
        if (!before || Date.parse(before.last_updated) !== Date.parse(state.last_updated) || before.state !== state.state) hear(entity, state)
      }
      for (const [entity, change] of Object.entries(c)) {
        const before = states.get(entity)
        const after = before && changed(before, change)
        if (!after) continue
        states.set(entity, after)
        hear(entity, after)
      }
      for (const entity of r) {
        states.delete(entity)
        hear(entity, undefined)
      }
      if (first && subscription) for (const entity of subscription.entities) if (!states.has(entity)) hear(entity, undefined)
    },
    /** The connection dropped, or messages were lost: nothing said so far holds. */
    forget() {
      states.clear()
      subscriptions.clear()
      early.clear()
      ended.clear()
    },
  }
}
