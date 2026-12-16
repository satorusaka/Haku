// Calendar range reports for widget format 3 (HAK-322, Widget Framework docs 14 and 25). A host asks for the civil dates a
// placed widget shows (calendarRequestRange); the server asks the resource's connection once per resource, range and
// cap, checks the report, and shares it with every reader for five minutes. A failed refresh keeps the last good report.
import { calendarCaps, checkCalendarRange, daysBetween, isCivilDate } from '@haku/contracts/v3'
import type { CalendarIssue, CalendarRangeReport, CivilRange } from '@haku/contracts/v3'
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
