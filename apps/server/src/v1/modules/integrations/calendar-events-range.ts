import { createHash } from 'node:crypto'
import { civilDateOf, eventDays, overlaps } from '@haku/contracts/v3'
import type { CalendarRangeEvent, CalendarRangeReport, CivilRange } from '@haku/contracts/v3'

/** The capabilities a calendar from an external adapter or extension serves: its events, and those events by date. */
export const calendarEvents = 'calendar.events.v1'
export const calendarRange = 'calendar.range.v1'
/** calendar.events.v1 carries at most this many events. */
const eventsCap = 40

type ReportedEvent = { title?: unknown; start?: unknown; end?: unknown; allDay?: unknown; location?: unknown }

/**
 * Adds calendar.range.v1 to a calendar that reports calendar.events.v1, so v3 calendar widgets can show it. Adapters
 * speak only calendar.events.v1; Home Assistant answers ranges itself.
 */
export function withCalendarRange<T extends { capabilities: string[] }>(resource: T): T {
  return resource.capabilities.includes(calendarEvents) && !resource.capabilities.includes(calendarRange)
    ? { ...resource, capabilities: [...resource.capabilities, calendarRange] } : resource
}

/**
 * A calendar.range.v1 report from a calendar's latest calendar.events.v1 report (events not yet over, earliest first).
 * It knows today onwards: earlier days are outside its coverage. When the report is full, the days from its last event
 * on are unknown too, and the report says it was cut short.
 */
export function rangeFromEvents(value: unknown, label: string, range: CivilRange, maxItems: number, zone: string, now = Date.now()): CalendarRangeReport {
  const listed: ReportedEvent[] = Array.isArray((value as { events?: unknown } | null)?.events) ? (value as { events: ReportedEvent[] }).events : []
  const events: CalendarRangeEvent[] = []
  for (const item of listed) {
    if (typeof item.start !== 'string' || typeof item.end !== 'string' || !Number.isFinite(Date.parse(item.start)) || !Number.isFinite(Date.parse(item.end))) continue
    const allDay = item.allDay === true
    const title = typeof item.title === 'string' && item.title.trim() ? item.title.trim().slice(0, 80) : 'Busy'
    // An all-day event arrives as instants at the household's midnights; the range report keeps civil dates.
    const start = allDay ? civilDateOf(item.start, zone) : new Date(item.start).toISOString()
    const end = allDay ? civilDateOf(item.end, zone) : new Date(item.end).toISOString()
    if (allDay ? end <= start : Date.parse(end) < Date.parse(start)) continue
    const id = createHash('sha256').update([title, start, end].join('\u0000')).digest('hex').slice(0, 24)
    const event = { id, title, start, end, allDay, location: typeof item.location === 'string' ? item.location.slice(0, 48) : null, calendarIndex: 0 }
    if (overlaps(eventDays(event, zone), range) && !events.some(other => other.id === id)) events.push(event)
  }
  const full = listed.length >= eventsCap
  const today = civilDateOf(now, zone)
  const last = full ? listed.at(-1)?.start : undefined
  const known = { start: today > range.start ? today : range.start,
    end: typeof last === 'string' && Number.isFinite(Date.parse(last)) ? minDate(civilDateOf(last, zone), range.end) : range.end }
  return {
    zone, range, coverage: known.start < known.end ? [known] : [], truncated: full || events.length > maxItems, maxItems,
    asOf: new Date(now).toISOString(), calendars: [{ name: label.slice(0, 64) || 'Calendar' }], events: events.slice(0, maxItems),
  }
}

const minDate = (a: string, b: string) => a < b ? a : b
