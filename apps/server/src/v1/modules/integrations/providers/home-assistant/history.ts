// Bounded history from the Home Assistant recorder (HAK-328, Widget Framework doc 16). Every numeric sensor offers
// sample and envelope history, a meter (state_class total or total_increasing) also delta history, and binary sensors,
// covers and on/off devices (switches, lights, fans, helpers) state history (Jimmy, 17 Dec 2026: automatically, no opt-in). Samples, envelopes and states come from the
// recorder's own state rows (history/history_during_period); deltas from its long-term statistics
// (recorder/statistics_during_period), which handle meter resets. Reports go through the same shapeHistory check as
// extension history, so nothing is guessed.
import { historyCaps, historyWindowSpan, negotiateHistory } from '@haku/contracts/v3'
import type { HistoryKind, HistoryRequest } from '@haku/contracts/v3'
import { z } from 'zod'
import { shapeHistory, type RuntimeHistoryOutcome } from '@haku/extension-host/history'

export const historySample = 'history.sample.v1'
export const historyEnvelope = 'history.envelope.v1'
export const historyDelta = 'history.delta.v1'
export const historyState = 'history.state.v1'
const kindOf = { [historySample]: 'sample', [historyEnvelope]: 'envelope', [historyDelta]: 'delta', [historyState]: 'state' } as const

type Entity = { entity_id: string; state: string; attributes: Record<string, unknown> }
const onOffDomains = ['cover', 'switch', 'light', 'fan', 'input_boolean']
const numeric = (state: string) => state.trim() !== '' && Number.isFinite(Number(state))

/** The history capabilities an entity offers besides its own. */
export function historyCapabilitiesOf(entity: Entity, own: readonly string[]): string[] {
  if (entity.entity_id.startsWith('binary_sensor.')) return [historyState]
  // On/off devices Haku already offers: their on spans draw like open ones (intervalsFrom maps on to open).
  if (own.length && onOffDomains.some(domain => entity.entity_id.startsWith(domain + '.'))) return [historyState]
  if (!own.includes('sensor.number.v1')) return []
  const meter = entity.attributes.state_class === 'total' || entity.attributes.state_class === 'total_increasing'
  return [historySample, historyEnvelope, ...(meter ? [historyDelta] : [])]
}

/** What Home Assistant can answer per kind: every window, the resolutions its rows and statistics have. */
const offers: Record<HistoryKind, { kind: HistoryKind; windows: readonly string[]; resolutions: readonly string[]; maxItems: number }> = {
  sample: { kind: 'sample', windows: ['6h', '24h', '7d', 'localDay', 'local7d', 'local14d', 'localMonth'], resolutions: ['raw', 'minute'], maxItems: historyCaps.sample },
  envelope: { kind: 'envelope', windows: ['6h', '24h', '7d', 'localDay', 'local7d', 'local14d', 'localMonth'], resolutions: ['minute', 'hour', 'day'], maxItems: historyCaps.envelope },
  delta: { kind: 'delta', windows: ['6h', '24h', '7d', 'localDay', 'local7d', 'local14d', 'localMonth'], resolutions: ['minute', 'hour', 'day'], maxItems: historyCaps.delta },
  state: { kind: 'state', windows: ['6h', '24h', '7d', 'localDay', 'local7d', 'local14d', 'localMonth'], resolutions: ['raw'], maxItems: historyCaps.state },
}
const minuteMs = 60_000
const resolutionMs = { raw: 0, minute: 5 * minuteMs, hour: 60 * minuteMs, day: 24 * 60 * minuteMs } as const
const iso = (time: number) => new Date(time).toISOString().replace('.000Z', 'Z')

// Minimal rows: `s` the state, `lu` when it was last updated (epoch seconds). The first row is the state at the start.
const historyRows = z.record(z.string(), z.array(z.object({ s: z.string().max(510), lu: z.number().optional(), lc: z.number().optional() })).max(50_000))
// Statistics: start and end in epoch ms (or seconds on older servers), the change over the period.
const statisticRows = z.record(z.string(), z.array(z.object({ start: z.number(), end: z.number(), change: z.number().nullish() })).max(10_000))

type Row = { at: number; state: string }
function rowsOf(result: unknown, entity: string, windowStart: number): Row[] {
  return (historyRows.parse(result)[entity] ?? []).map(row => ({ at: Math.max(windowStart, Math.round((row.lu ?? row.lc ?? 0) * 1000)), state: row.s }))
}

/** Numeric readings as samples. An unavailable or non-numeric row is a break (null). More rows than fit keep the last of each slot. */
export function samplesFrom(rows: Row[], window: { start: number; end: number }, observed: number, maxItems: number) {
  const inside = rows.filter(row => row.at >= window.start && row.at < window.end && row.at <= observed)
    .map(row => ({ at: row.at, value: numeric(row.state) ? Number(row.state) : null }))
  if (inside.length <= maxItems) return inside.map(item => ({ at: iso(item.at), value: item.value }))
  const slot = (window.end - window.start) / maxItems
  const kept = new Map<number, { at: number; value: number | null }>()
  for (const item of inside) kept.set(Math.min(maxItems - 1, Math.floor((item.at - window.start) / slot)), item)
  return [...kept.values()].map(item => ({ at: iso(item.at), value: item.value }))
}

/** Numeric readings as envelope buckets: first, last, min and max with their times. Buckets with no reading are left out. */
export function envelopeFrom(rows: Row[], window: { start: number; end: number }, observed: number, bucketMs: number) {
  type Point = { at: string; value: number }
  const buckets: { start: string; end: string; first: Point; last: Point; min: Point; max: Point; count: number }[] = []
  for (let start = window.start; start < Math.min(window.end, observed); start += bucketMs) {
    const end = Math.min(start + bucketMs, window.end)
    const points = rows.filter(row => row.at >= start && row.at < end && row.at <= observed && numeric(row.state))
      .map(row => ({ at: iso(row.at), value: Number(row.state) }))
    if (!points.length) continue
    const pick = (better: (a: number, b: number) => boolean) => points.reduce((best, point) => better(point.value, best.value) ? point : best)
    buckets.push({ start: iso(start), end: iso(end), first: points[0]!, last: points.at(-1)!, min: pick((a, b) => a < b), max: pick((a, b) => a > b), count: points.length })
  }
  return buckets
}

/** Open and closed intervals from a binary sensor or cover. The first carries in the state from before the window. */
export function intervalsFrom(rows: Row[], window: { start: number; end: number }, observed: number) {
  const stateOf = (value: string) => value === 'on' || value === 'open' || value === 'opening' || value === 'closing' ? 'open' as const
    : value === 'off' || value === 'closed' ? 'closed' as const : 'unknown' as const
  const changes: { at: number; state: 'open' | 'closed' | 'unknown' }[] = []
  for (const row of rows.filter(item => item.at < Math.min(window.end, observed)).sort((a, b) => a.at - b.at)) {
    const state = stateOf(row.state)
    if (changes.at(-1)?.state !== state) changes.push({ at: row.at, state })
  }
  return changes.map((change, index) => ({
    start: iso(change.at), end: index + 1 < changes.length ? iso(changes[index + 1]!.at) : null, state: change.state,
    carryIn: index === 0 && change.at <= window.start,
  }))
}

/** Meter deltas per statistics period. The latest bucket, still running, is partial. */
export function deltasFrom(result: unknown, entity: string, window: { start: number; end: number }, observed: number) {
  const toMs = (value: number) => value < 1e11 ? value * 1000 : value
  return (statisticRows.parse(result)[entity] ?? [])
    .map(row => ({ start: toMs(row.start), end: Math.min(toMs(row.end), window.end), delta: row.change ?? null }))
    .filter(row => row.start >= window.start && row.start < observed && row.end > row.start)
    .map((row, index, all) => ({ start: iso(row.start), end: iso(row.end), delta: row.delta, partial: index === all.length - 1 && row.end > observed, reset: false }))
}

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
      value = { unit: entity.unit, buckets: deltasFrom(result, entity.id, window, observed).slice(-profile.maxItems) }
    } else {
      const result = await ask({ type: 'history/history_during_period', ...range, entity_ids: [entity.id],
        minimal_response: true, no_attributes: true, significant_changes_only: false, include_start_time_state: true })
      const rows = rowsOf(result, entity.id, window.start)
      if (profile.kind === 'sample') value = { unit: entity.unit, samples: samplesFrom(rows, window, observed, profile.maxItems) }
      else if (profile.kind === 'state') value = { unit: '', intervals: intervalsFrom(rows, window, observed).slice(-profile.maxItems) }
      else {
        const least = resolutionMs[profile.resolution]
        const bucketMs = Math.max(least, Math.ceil((window.end - window.start) / profile.maxItems / least) * least)
        value = { unit: entity.unit, buckets: envelopeFrom(rows, window, observed, bucketMs) }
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
