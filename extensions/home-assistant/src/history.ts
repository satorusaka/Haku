// Bounded history from the Home Assistant recorder (HAK-328, Widget Framework doc 16). Every numeric sensor offers
// sample and envelope history, a meter (state_class total or total_increasing) also delta history, and binary sensors,
// covers and on/off devices (switches, lights, fans, helpers) state history (Jimmy, 17 Dec 2026: automatically, no opt-in). Samples, envelopes and states come from the
// recorder's own state rows (history/history_during_period); deltas from its long-term statistics
// (recorder/statistics_during_period), which handle meter resets. Haku checks
// what these make like any extension's history, so nothing is guessed.

export const historySample = 'history.sample.v1'
export const historyEnvelope = 'history.envelope.v1'
export const historyDelta = 'history.delta.v1'
export const historyState = 'history.state.v1'
export const kindOf = { [historySample]: 'sample', [historyEnvelope]: 'envelope', [historyDelta]: 'delta', [historyState]: 'state' } as const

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

const minuteMs = 60_000
export const resolutionMs = { raw: 0, minute: 5 * minuteMs, hour: 60 * minuteMs, day: 24 * 60 * minuteMs } as const
export const iso = (time: number) => new Date(time).toISOString().replace('.000Z', 'Z')

/** A state the recorder kept, at a time in milliseconds. */
export type Row = { at: number; state: string }
/** A period of the recorder's statistics, in milliseconds, and the change over it. */
export type StatisticRow = { start: number; end: number; change?: number | null }

/** The recorder's minimal rows: `s` the state, `lu` when it was last updated in seconds. The first is the state at the window's start. */
export const historyRow = (row: { s: string; lu?: number; lc?: number }, windowStart: number): Row =>
  ({ at: Math.max(windowStart, Math.round((row.lu ?? row.lc ?? 0) * 1000)), state: row.s })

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
  type Bucket = { start: string; end: string; first: Point; last: Point; min: Point; max: Point; count: number }
  const buckets = new Map<number, Bucket>()
  for (const row of rows) {
    if (row.at < window.start || row.at >= window.end || row.at > observed || !numeric(row.state)) continue
    const index = Math.floor((row.at - window.start) / bucketMs)
    const point = { at: iso(row.at), value: Number(row.state) }
    const bucket = buckets.get(index)
    if (!bucket) {
      const start = window.start + index * bucketMs
      buckets.set(index, { start: iso(start), end: iso(Math.min(start + bucketMs, window.end)), first: point, last: point, min: point, max: point, count: 1 })
      continue
    }
    bucket.last = point
    if (point.value < bucket.min.value) bucket.min = point
    if (point.value > bucket.max.value) bucket.max = point
    bucket.count++
  }
  return [...buckets.entries()].sort(([left], [right]) => left - right).map(([, bucket]) => bucket)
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
export function deltasFrom(rows: readonly StatisticRow[], window: { start: number; end: number }, observed: number) {
  const toMs = (value: number) => value < 1e11 ? value * 1000 : value
  return rows
    .map(row => ({ start: toMs(row.start), end: Math.min(toMs(row.end), window.end), delta: row.change ?? null }))
    .filter(row => row.start >= window.start && row.start < observed && row.end > row.start)
    .map((row, index, all) => ({ start: iso(row.start), end: iso(row.end), delta: row.delta, partial: index === all.length - 1 && row.end > observed, reset: false }))
}

/** How wide an envelope's buckets are: at least the resolution, and wide enough for `maxItems` to cover the window. */
export function bucketWidth(window: { start: number; end: number }, resolution: keyof typeof resolutionMs, maxItems: number) {
  const least = resolutionMs[resolution]
  return Math.max(least, Math.ceil((window.end - window.start) / maxItems / least) * least)
}
