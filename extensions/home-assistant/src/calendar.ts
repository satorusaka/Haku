import { dateOnly, reportText } from './state.ts'
import type { Zone } from './state.ts'

/** An event of `calendar.get_events`. */
export type CalendarItem = { start: string; end: string; summary?: unknown; uid?: unknown; recurrence_id?: unknown; location?: unknown }
const dayMs = 24 * 60 * 60 * 1000

/**
 * Home Assistant calendar events as calendar.events.v1: those not yet over in the next `days`, earliest first, at most
 * 40. All-day events arrive as dates and start and end at midnight in the household's Home Assistant time zone.
 */
export function calendarReport(listed: readonly CalendarItem[], label: string, zone: Zone, now: number, days: number) {
  const events = []
  for (const item of listed) {
    const allDay = dateOnly.test(item.start) && dateOnly.test(item.end)
    const start = allDay ? zone.midnight(item.start) : Date.parse(item.start)
    const end = allDay ? zone.midnight(item.end) : Date.parse(item.end)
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
