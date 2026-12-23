// Calendar range reports for widget format 1 (HAK-322, Widget Framework docs 14 and 25). A host asks for the civil dates a
// placed widget shows (calendarRequestRange); the server asks the resource's connection once per resource, range and
// cap, checks the report, and shares it with every reader for five minutes. A failed refresh keeps the last good report.
import { asHolidays, calendarCaps, checkCalendarRange, daysBetween, isCivilDate, mergeCalendarRanges, paintCalendarRange } from '@haku/contracts/widgets'
import type { CalendarColor, CalendarIssue, CalendarRangeReport, CivilRange } from '@haku/contracts/widgets'
import { z } from 'zod'
import { V1Problem } from '../../problem.ts'

const civil = z.string().refine(isCivilDate, 'A civil date such as 2026-12-17.')
export const calendarRangeQuery = z.strictObject({
  start: civil,
  end: civil,
  maxItems: z.coerce.number().int().min(1).max(calendarCaps.events),
}).refine(query => query.start < query.end && daysBetween(query.start, query.end) <= calendarCaps.days, {
  message: `Ask for 1 to ${calendarCaps.days} days.`, path: ['end'],
})
export type CalendarRangeQuery = z.infer<typeof calendarRangeQuery>

/** The longest calendar path segment: the router's maxParamLength (app.ts). */
export const maxCalendarPath = 16_000

/**
 * An input's bound calendars in binding order, as the path names them: resource IDs joined by commas (HAK-353). There is
 * no calendar limit (P-HAK-17); the path's length (the router's maxParamLength) bounds it at about 400.
 */
export const calendarIds = z.string().max(maxCalendarPath).transform(value => value.split(','))
  .pipe(z.array(z.uuid().toLowerCase()).min(1))
  .refine(ids => new Set(ids).size === ids.length, 'Name each calendar once.')

export type CalendarRangeOutcome = { report: CalendarRangeReport; issue?: undefined } | { report?: undefined; issue: CalendarIssue }
/** Asks a resource's live connection for a range. Undefined when the connection can't be reached at that generation. */
export type CalendarRangeSource = (integrationId: string, generation: string, key: string, range: CivilRange, maxItems: number, zone: string) =>
  Promise<CalendarRangeOutcome | undefined>

const freshMs = 5 * 60 * 1000
const maxEntries = 500

export function createCalendarRangeCache(now = () => Date.now()) {
  type Entry = { report?: CalendarRangeReport; at?: number; pending?: Promise<CalendarRangeOutcome | undefined> }
  const entries = new Map<string, Entry>()

  function problem(outcome: CalendarRangeOutcome | undefined) {
    const issue = outcome?.issue ?? { code: 'CALENDAR_UNAVAILABLE', path: '', message: 'The calendar is not connected.' }
    return new V1Problem(issue.code === 'CALENDAR_UNAVAILABLE' ? 503 : 502, issue.code, issue.message)
  }

  return {
    async get(resourceId: string, query: CalendarRangeQuery, fetch: () => Promise<CalendarRangeOutcome | undefined>) {
      const id = `${resourceId}|${query.start}|${query.end}|${query.maxItems}`
      let entry = entries.get(id)
      if (entry?.report && now() - entry.at! < freshMs) return entry.report
      if (!entry) {
        entry = {}
        entries.set(id, entry)
        while (entries.size > maxEntries) entries.delete(entries.keys().next().value!)
      }
      const current = entry
      current.pending ??= fetch().then(outcome => {
        if (!outcome?.report) return outcome
        // Never pass on a report that would need guessing: the same checks the renderer and the lab use.
        const { report, issues } = checkCalendarRange(outcome.report)
        if (!report) return { issue: { code: 'CALENDAR_INVALID', path: issues[0]?.path ?? '', message: issues[0]?.message ?? 'Invalid report.' } }
        const fits = report.range.start === query.start && report.range.end === query.end && report.maxItems <= query.maxItems
        return fits ? { report } : { issue: { code: 'CALENDAR_INVALID', path: '/range', message: 'The report answers another range.' } }
      }).finally(() => { current.pending = undefined })
      const outcome = await current.pending
      if (outcome?.report) {
        current.report = outcome.report
        current.at = now()
        return current.report
      }
      if (current.report) return current.report
      entries.delete(id)
      throw problem(outcome)
    },
  }
}

/**
 * One input's calendars read as one report (HAK-353). One calendar answers as it is, failures included. Several are
 * each read on their own (and cached on their own) and merged by `mergeCalendarRanges` in binding order, each named by
 * its resource's label: one that fails leaves its days unknown, and only when every one fails does the read fail.
 * Either way each calendar takes its resource's colour (HAK-371), applied after the cache so a new colour shows at once.
 */
export async function readCalendarRanges(calendars: readonly { name: string; color?: CalendarColor; holiday?: boolean; read: () => Promise<CalendarRangeReport> }[],
  query: CalendarRangeQuery, zone: string): Promise<CalendarRangeReport> {
  if (calendars.length === 1) {
    const painted = paintCalendarRange(await calendars[0]!.read(), [calendars[0]!.color])
    return calendars[0]!.holiday ? asHolidays(painted) : painted
  }
  const outcomes = await Promise.all(calendars.map(calendar => calendar.read().then(report => ({ report }), (error: unknown) => ({ error }))))
  const merged = mergeCalendarRanges(calendars.map((calendar, index) => {
    const outcome = outcomes[index]!
    return { name: calendar.name, color: calendar.color, holiday: calendar.holiday, ...('report' in outcome ? { report: outcome.report } : {}) }
  }), { range: { start: query.start, end: query.end }, maxItems: query.maxItems, zone })
  if (merged) return merged
  throw (outcomes[0] as { error: unknown }).error
}
