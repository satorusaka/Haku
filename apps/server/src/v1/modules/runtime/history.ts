// Bounded provider history for widgets (HAK-211, Widget Framework doc 16). A report is fetched once per resource and
// profile and shared by every reader until its own freshUntil. When a refresh fails, readers keep the last good report,
// whose freshUntil already says it is stale: a cached report never becomes fresher by being served again.
import { historyCaps, historyDerived, historyKinds, historyResolutions, historyTime, historyWindows } from '@haku/contracts/v3'
import type { HistoryIssue, HistoryReport, HistoryRequest } from '@haku/contracts/v3'
import { z } from 'zod'
import { V1Problem } from '../../problem.ts'

export const historyQuery = z.strictObject({
  kind: z.enum(historyKinds),
  window: z.enum(historyWindows),
  resolution: z.enum(historyResolutions),
  maxItems: z.coerce.number().int().min(1).max(Math.max(...Object.values(historyCaps))),
})

export type HistoryOutcome = { report: HistoryReport; issue?: undefined } | { report?: undefined; issue: HistoryIssue }
/** Asks a resource's live connection for a report. Undefined when the connection can't be reached at that generation. */
export type HistorySource = (integrationId: string, generation: string, key: string, request: HistoryRequest, zone: string) =>
  Promise<HistoryOutcome | undefined>

/** How each refusal reads over HTTP: a request the extension can't serve is the widget's to fix, the rest are not. */
const statusOf: Record<string, number> = {
  HISTORY_KIND: 422, HISTORY_WINDOW: 422, HISTORY_RESOLUTION: 422, HISTORY_CAP: 422,
  HISTORY_NONE: 404, HISTORY_INVALID: 502, HISTORY_UNAVAILABLE: 503,
}
const maxEntries = 500

export function createHistoryCache() {
  type Entry = { report?: HistoryReport; pending?: Promise<HistoryOutcome | undefined> }
  const entries = new Map<string, Entry>()

  function problem(outcome: HistoryOutcome | undefined) {
    const issue = outcome?.issue ?? { code: 'HISTORY_UNAVAILABLE', path: '', message: 'The extension is not connected.' }
    return new V1Problem(statusOf[issue.code] ?? 502, issue.code, issue.message)
  }

  /** The report as served: with the summary the host derives, so text can show the latest, low, high or total. */
  const served = (report: HistoryReport) => ({ ...report, summary: historyDerived(report, Date.now()) })

  return {
    async get(resourceId: string, request: HistoryRequest, fetch: () => Promise<HistoryOutcome | undefined>) {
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
