import type { V1RuntimeInputState } from './v1-runtime.ts'

const unavailable: V1RuntimeInputState = { availability: 'unavailable', receivedAt: null, value: null }

/**
 * Multi-resource inputs (`multiple: { mode: 'combine' }`): the server merges the reports of an input's resources into one
 * report of the same capability, so the widget reads a single report and the snapshot is sized like one resource's.
 * Each combinable capability (v2CombinableCapabilities) has its rule here.
 */
export type V1CombineSource = { label: string; position: number; state: V1RuntimeInputState }

type Event = { title: string; start: string; end: string; allDay: boolean; calendar?: string | null; calendarIndex?: number }
const maxEvents = 40

function eventsOf(value: unknown): Event[] {
  const events = value && typeof value === 'object' ? (value as { events?: unknown }).events : undefined
  return Array.isArray(events) ? events as Event[] : []
}

/**
 * calendar.events.v1 from several calendars: events not yet over, earliest first, at most 40, each named by its calendar
 * and numbered by its place in the list (its colour on the display); `calendars` lists the names in that order. It is
 * fresh only while every calendar is; a stale calendar still adds the events it last reported. Null when none reported.
 */
export function v1MergeCalendars(sources: V1CombineSource[], now = Date.now()) {
  const ordered = [...sources].sort((left, right) => left.position - right.position)
  const merged: (Event & { at: number; until: number })[] = []
  let reported = false
  for (const source of ordered) {
    if (source.state.availability === 'unavailable' || source.state.value === null) continue
    reported = true
    for (const event of eventsOf(source.state.value)) {
      const at = Date.parse(event.start)
      const until = Date.parse(event.end)
      if (!Number.isFinite(at) || !Number.isFinite(until) || until <= now) continue
      merged.push({ ...event, calendar: source.label, calendarIndex: source.position, at, until })
    }
  }
  const fresh = ordered.length > 0 && ordered.every(source => source.state.availability === 'ready')
  if (!reported) return { value: null, fresh }
  merged.sort((left, right) => left.at - right.at || left.until - right.until || left.calendarIndex! - right.calendarIndex!)
  return {
    value: {
      events: merged.slice(0, maxEvents).map(({ at: _at, until: _until, ...event }) => event),
      calendars: ordered.map(source => source.label),
    },
    fresh,
  }
}

const rules: Record<string, (sources: V1CombineSource[], now: number) => { value: Record<string, unknown> | null; fresh: boolean }> = {
  'calendar.events.v1': v1MergeCalendars,
}

/** One input state from several resources' states, by the capability's rule; unavailable when nothing reported. */
export function v1CombineInputs(capability: string, sources: V1CombineSource[], now = Date.now()): V1RuntimeInputState {
  const rule = Object.hasOwn(rules, capability) ? rules[capability] : undefined
  if (!rule) return unavailable
  const { value, fresh } = rule(sources, now)
  if (value === null) return unavailable
  // The newest report among the sources, so a display's "updated" time moves when any of them does.
  const receivedAt = sources.map(source => source.state.receivedAt).filter((time): time is string => typeof time === 'string').sort().at(-1)
  return { availability: fresh ? 'ready' : 'stale', value, receivedAt: receivedAt ?? new Date(now).toISOString() } as V1RuntimeInputState
}
