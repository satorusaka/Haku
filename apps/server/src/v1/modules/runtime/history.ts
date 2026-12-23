// Bounded provider history for widgets (HAK-211, Widget Framework doc 16). A report is fetched once per resource and
// profile and shared by every reader until its own freshUntil. When a refresh fails, readers keep the last good report,
// whose freshUntil already says it is stale: a cached report never becomes fresher by being served again.
import { historyCaps, historyDerived, historyKinds, historyPreviousOf, historyPreviousPeriod, historyResolutions, historyTime, historyWindows } from '@haku/contracts/widgets'
import type { HistoryIssue, HistoryPrevious, HistoryReport, HistoryRequest } from '@haku/contracts/widgets'
import { z } from 'zod'
import { V1Problem } from '../../problem.ts'

export const historyQuery = z.strictObject({
  kind: z.enum(historyKinds),
  window: z.enum(historyWindows),
  resolution: z.enum(historyResolutions),
  maxItems: z.coerce.number().int().min(1).max(Math.max(...Object.values(historyCaps))),
  /** Also read the previous period, so the summary states the value against it (HAK-485). */
  compare: z.literal('previous').optional(),
})

export type HistoryOutcome = { report: HistoryReport; issue?: undefined } | { report?: undefined; issue: HistoryIssue }
/** Asks a resource's live connection for a report. Undefined when the connection can't be reached at that generation. */
/** `at`: read the window as it stood at that instant, for the previous period (HAK-485); now when left out. */
export type HistorySource = (integrationId: string, generation: string, key: string, request: HistoryRequest, zone: string, at?: number) =>
  Promise<HistoryOutcome | undefined>

/** How each refusal reads over HTTP: a request the extension can't serve is the widget's to fix, the rest are not. */
const statusOf: Record<string, number> = {
  HISTORY_KIND: 422, HISTORY_WINDOW: 422, HISTORY_RESOLUTION: 422, HISTORY_CAP: 422,
  HISTORY_NONE: 404, HISTORY_INVALID: 502, HISTORY_UNAVAILABLE: 503,
}
const maxEntries = 500

export function createHistoryCache() {
  /** `previous`: the previous period's summary for the report generated at `for`, read once per report (HAK-485). */
  type Entry = { report?: HistoryReport; pending?: Promise<HistoryOutcome | undefined>; previous?: { for: string; value: Promise<HistoryPrevious | null> } }
  const entries = new Map<string, Entry>()

  function problem(outcome: HistoryOutcome | undefined) {
    const issue = outcome?.issue ?? { code: 'HISTORY_UNAVAILABLE', path: '', message: 'The extension is not connected.' }
    return new V1Problem(statusOf[issue.code] ?? 502, issue.code, issue.message)
  }

  /** The report as served: with the summary the host derives, so text can show the latest, low, high or total. */
  const summarised = (report: HistoryReport) => ({ ...report, summary: historyDerived(report, Date.now()) })

  /**
   * With `compare`, the report also carries the previous period (HAK-485): the same profile read as it stood one window
   * earlier, cut at the same point, so the summary can state the change. A previous period that can't be read leaves the
   * comparison null; it never fails the report.
   */
  async function withPrevious(entry: Entry, report: HistoryReport, request: HistoryRequest, zone: string | undefined,
    fetch: (at?: number) => Promise<HistoryOutcome | undefined>) {
    if (!zone) return report
    if (entry.previous?.for !== report.generatedAt) {
      const { at } = historyPreviousPeriod(request.window, report.window, report.asOf, zone)
      entry.previous = { for: report.generatedAt, value: fetch(at).then(outcome => outcome?.report ? historyPreviousOf(outcome.report, at, Date.now()) : null, () => null) }
    }
    const previous = await entry.previous.value
    return previous ? { ...report, previous } : report
  }

  return {
    /** `zone` and a `fetch` that takes `at` let a request with `compare: 'previous'` read the previous period too. */
    async get(resourceId: string, query: HistoryRequest & { compare?: 'previous' }, fetch: (at?: number) => Promise<HistoryOutcome | undefined>, zone?: string) {
      const { compare, ...request } = query
      const served = async (report: HistoryReport) => summarised(compare ? await withPrevious(entry!, report, request, zone, fetch) : report)
      const id = `${resourceId}|${request.kind}|${request.window}|${request.resolution}|${request.maxItems}`
      let entry = entries.get(id)
      if (entry?.report && Date.now() < historyTime(entry.report.freshUntil)!) return served(entry.report)
      if (!entry) {
        entry = {}
        entries.set(id, entry)
        while (entries.size > maxEntries) entries.delete(entries.keys().next().value!)
      }
      const current = entry
      current.pending ??= fetch().finally(() => { current.pending = undefined })
      const outcome = await current.pending
      if (outcome?.report) {
        // Late answers must not replace a newer generation of the same report.
        if (!current.report || outcome.report.generatedAt >= current.report.generatedAt) current.report = outcome.report
        return served(current.report)
      }
      // A request the extension can't serve fails outright; a passing failure keeps the last good report.
      if (current.report && (!outcome || outcome.issue.code === 'HISTORY_UNAVAILABLE' || outcome.issue.code === 'HISTORY_INVALID')) return served(current.report)
      if (!current.report) entries.delete(id)
      throw problem(outcome)
    },
  }
}
