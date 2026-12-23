// History for the built-in Home Assistant connection (HAK-328): asks the recorder and checks the report. The extension
// has the shaping (HAK-568).
import { historyCaps, historyWindowSpan, negotiateHistory } from '@haku/contracts/widgets'
import type { HistoryKind, HistoryRequest } from '@haku/contracts/widgets'
import { z } from 'zod'
import { shapeHistory, type RuntimeHistoryOutcome } from '@haku/extension-host/history'
import { bucketWidth, deltasFrom, envelopeFrom, historyRow, intervalsFrom, iso, kindOf, samplesFrom } from '../../../../../../../../extensions/home-assistant/src/history.ts'

/** What Home Assistant can answer per kind: every window, the resolutions its rows and statistics have. */
const offers: Record<HistoryKind, { kind: HistoryKind; windows: readonly string[]; resolutions: readonly string[]; maxItems: number }> = {
  sample: { kind: 'sample', windows: ['6h', '24h', '7d', 'localDay', 'local7d', 'local14d', 'localMonth'], resolutions: ['raw', 'minute'], maxItems: historyCaps.sample },
  envelope: { kind: 'envelope', windows: ['6h', '24h', '7d', 'localDay', 'local7d', 'local14d', 'localMonth'], resolutions: ['minute', 'hour', 'day'], maxItems: historyCaps.envelope },
  delta: { kind: 'delta', windows: ['6h', '24h', '7d', 'localDay', 'local7d', 'local14d', 'localMonth'], resolutions: ['minute', 'hour', 'day'], maxItems: historyCaps.delta },
  state: { kind: 'state', windows: ['6h', '24h', '7d', 'localDay', 'local7d', 'local14d', 'localMonth'], resolutions: ['raw'], maxItems: historyCaps.state },
}

// Minimal rows: `s` the state, `lu` when it was last updated (epoch seconds). The first row is the state at the start.
const historyRows = z.record(z.string(), z.array(z.object({ s: z.string().max(510), lu: z.number().optional(), lc: z.number().optional() })).max(50_000))
// Statistics: start and end in epoch ms (or seconds on older servers), the change over the period.
const statisticRows = z.record(z.string(), z.array(z.object({ start: z.number(), end: z.number(), change: z.number().nullish() })).max(10_000))

type Ask = (body: { type: string; [key: string]: unknown }) => Promise<unknown>
/**
 * One history report for an entity. The request is negotiated against what Home Assistant can answer first, so a
 * widget asking for something else gets a clear refusal, never a silently different report.
 */
export async function homeAssistantHistory(ask: Ask, entity: { id: string; unit: string; capabilities: readonly string[] },
  request: HistoryRequest, zone: string, now = Date.now()): Promise<RuntimeHistoryOutcome> {
  const offered = entity.capabilities.filter(name => Object.hasOwn(kindOf, name)).map(name => kindOf[name as keyof typeof kindOf])
  if (!offered.includes(request.kind)) return { issue: { code: 'HISTORY_KIND', path: '/kind', message: `This entity has no ${request.kind} history.` } }
  const { profile, issue } = negotiateHistory(request, offers[request.kind])
  if (!profile) return { issue: issue! }
  const span = historyWindowSpan(profile.window, now, zone)
  const window = { start: Date.parse(span.start), end: Date.parse(span.end) }
  const observed = Math.min(now, window.end)
  const range = { start_time: new Date(window.start).toISOString(), end_time: new Date(observed).toISOString() }
  let value: Record<string, unknown>
  try {
    if (profile.kind === 'delta') {
      const period = profile.resolution === 'day' ? 'day' : profile.resolution === 'hour' ? 'hour' : '5minute'
      const result = await ask({ type: 'recorder/statistics_during_period', ...range, statistic_ids: [entity.id], period, types: ['change'] })
      value = { unit: entity.unit, buckets: deltasFrom(statisticRows.parse(result)[entity.id] ?? [], window, observed).slice(-profile.maxItems) }
    } else {
      const result = await ask({ type: 'history/history_during_period', ...range, entity_ids: [entity.id],
        minimal_response: true, no_attributes: true, significant_changes_only: false, include_start_time_state: true })
      const rows = (historyRows.parse(result)[entity.id] ?? []).map(row => historyRow(row, window.start))
      if (profile.kind === 'sample') value = { unit: entity.unit, samples: samplesFrom(rows, window, observed, profile.maxItems) }
      else if (profile.kind === 'state') value = { unit: '', intervals: intervalsFrom(rows, window, observed).slice(-profile.maxItems) }
      else {
        value = { unit: entity.unit, buckets: envelopeFrom(rows, window, observed, bucketWidth(window, profile.resolution, profile.maxItems)) }
      }
    }
  } catch {
    return { issue: { code: 'HISTORY_UNAVAILABLE', path: '', message: 'Home Assistant did not return the history.' } }
  }
  // The recorder answers for the whole window up to now; time it holds no rows for shows as an unknown gap.
  const asOf = iso(observed)
  const outcome = shapeHistory({ ...value, coverage: observed > window.start ? [{ start: span.start, end: asOf }] : [], asOf }, {
    key: entity.id, profile, window: span, zone, now, refreshSeconds: profile.kind === 'delta' ? 300 : 60,
  })
  return outcome.issue && outcome.issue.code !== 'HISTORY_NONE' ? { issue: { ...outcome.issue, code: 'HISTORY_INVALID' } } : outcome
}
