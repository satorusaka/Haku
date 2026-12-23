// A module's events for exact dates (HAK-553), as Haku accepts them for calendar widgets. Shared by the server, the
// testing kit and `haku dev`, so all three refuse the same answers.
import { createHash } from 'node:crypto'
import { civilDateOf, eventDays, isCivilDate, overlaps } from '@haku/contracts/widgets'
import type { CalendarIssue, CalendarRangeEvent, CalendarRangeReport, CivilRange } from '@haku/contracts/widgets'

export type CalendarDatesOutcome = { report: CalendarRangeReport; issue?: undefined } | { report?: undefined; issue: CalendarIssue }

const text = (value: unknown, max: number) => typeof value === 'string' ? value.trim().slice(0, max) || null : null
const instant = (value: unknown) => typeof value === 'string' ? Date.parse(value) : NaN

/**
 * One event as calendar.range.v1 has it, or undefined when its times don't make sense. An all-day event arrives as
 * instants at the household's midnights, or with its dates in `startDate` and `endDate`; a range report keeps dates.
 */
export function rangeEvent(value: unknown, zone: string): CalendarRangeEvent | undefined {
  const given = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>
  if (!Number.isFinite(instant(given.start)) || !Number.isFinite(instant(given.end))) return undefined
  const allDay = given.allDay === true
  const date = (named: unknown, at: unknown) => typeof named === 'string' && isCivilDate(named) ? named : civilDateOf(at as string, zone)
  const start = allDay ? date(given.startDate, given.start) : new Date(given.start as string).toISOString()
  const end = allDay ? date(given.endDate, given.end) : new Date(given.end as string).toISOString()
  if (allDay ? end <= start : end < start) return undefined
  const title = text(given.title, 80) ?? 'Busy'
  const id = typeof given.id === 'string' && given.id && given.id.length <= 32 ? given.id
    : createHash('sha256').update([given.id ?? title, start, end].join('\u0000')).digest('hex').slice(0, 24)
  return { id, title, start, end, allDay, location: text(given.location, 48), calendarIndex: 0 }
}

/**
 * The report for what a module's `calendar` handler returned: a list of events, or `ctx.readCalendar`'s answer as it
 * is. Events outside the dates are left out, since a service may send whole months. One whose times make no sense
 * refuses the answer. Null, or a calendar the service refused, means it can't be read now.
 */
export function shapeCalendarRange(value: unknown, { label, range, maxItems, zone, now }: {
  label: string; range: CivilRange; maxItems: number; zone: string; now: number
}): CalendarDatesOutcome {
  if (value == null || (typeof value === 'object' && (value as { ok?: unknown }).ok === false)) {
    return { issue: { code: 'CALENDAR_UNAVAILABLE', path: '', message: 'The calendar can’t be read right now.' } }
  }
  const listed = (value as { events?: unknown }).events
  if (!Array.isArray(listed)) return { issue: { code: 'CALENDAR_INVALID', path: '/events', message: 'calendar must return { events: [...] } or null.' } }
  const events = new Map<string, CalendarRangeEvent>()
  for (const [index, item] of listed.entries()) {
    const event = rangeEvent(item, zone)
    if (!event) return { issue: { code: 'CALENDAR_INVALID', path: `/events/${index}`, message: 'Give every event a start and an end, the end not before the start.' } }
    if (overlaps(eventDays(event, zone), range)) events.set(event.id, event)
  }
  const day = (event: CalendarRangeEvent) => civilDateOf(event.start, zone)
  const sorted = [...events.values()].sort((a, b) => day(a).localeCompare(day(b)) || Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start) || a.id.localeCompare(b.id))
  return { report: {
    zone, range, coverage: [range], truncated: (value as { truncated?: unknown }).truncated === true || sorted.length > maxItems, maxItems,
    asOf: new Date(now).toISOString(), calendars: [{ name: text(label, 64) ?? 'Calendar' }], events: sorted.slice(0, maxItems),
  } }
}
