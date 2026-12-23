import { civilDateOf, eventDays, overlaps } from '@haku/contracts/widgets'
import type { CalendarRangeEvent, CalendarRangeReport, CivilRange } from '@haku/contracts/widgets'
import { rangeEvent } from '@haku/extension-host/calendar-dates'

/** The capabilities a calendar from an extension serves: its events, and those events by date. */
export const calendarEvents = 'calendar.events.v1'
export const calendarRange = 'calendar.range.v1'
/** calendar.events.v1 carries at most this many events. */
const eventsCap = 40

type ReportedEvent = { start?: unknown }

/**
 * Adds calendar.range.v1 to a calendar that reports calendar.events.v1, so calendar widgets can show it. An extension
 * reports only calendar.events.v1; Haku asks its `calendar` handler for the range, or reads it from those events.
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
    const event = rangeEvent(item, zone)
    if (!event) continue
    if (overlaps(eventDays(event, zone), range) && !events.some(other => other.id === event.id)) events.push(event)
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
