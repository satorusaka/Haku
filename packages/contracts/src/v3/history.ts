// Bounded history reports (HAK-227, Widget Framework doc 16). Pure checks and summaries shared by the dev server,
// validation and the renderer. Every span is half-open [start, end). Instants are RFC 3339 UTC strings.
import type { V2CapabilityContract, V2ObjectSchema, V2ValueSchema } from '../v2-capabilities.ts'

export type HistoryInstant = string
export type HistorySpan = { start: HistoryInstant; end: HistoryInstant }
export type HistoryGap = HistorySpan & { reason: 'outage' | 'truncated' | 'unknown' | 'reset' }
export type HistoryPoint = { at: HistoryInstant; value: number }
export const historyKinds = ['sample', 'envelope', 'delta', 'state'] as const
export type HistoryKind = typeof historyKinds[number]
/**
 * Elapsed windows (6h, 24h, 7d) end now. Local windows follow the zone's calendar (HAK-488): `localDay` is today,
 * `local7d` and `local14d` the last 7 or 14 days with today, midnight to midnight, and `localMonth` this month.
 */
export const historyWindows = ['6h', '24h', '7d', 'localDay', 'local7d', 'local14d', 'localMonth'] as const
const localWindow = (window: string) => window.startsWith('local')
export const historyResolutions = ['raw', 'minute', 'hour', 'day'] as const
type Common = {
  metric: string; unit: string; window: HistorySpan; zone: string
  resolution: typeof historyResolutions[number]; maxItems: number
  coverage: HistorySpan[]; gaps: HistoryGap[]
  asOf: HistoryInstant; generatedAt: HistoryInstant; freshUntil: HistoryInstant; revision: string
}
/**
 * The same profile's previous period, summarised by the host (HAK-485): the window before this one, read only up to the
 * same point (yesterday until this time of day, for today). Values are its latest, low, high and known total, null
 * where the kind has none. A provider never sends it.
 */
export type HistoryPrevious = { window: HistorySpan; latest: number | null; min: number | null; max: number | null; total: number | null }
export type HistoryReport = Common & { previous?: HistoryPrevious } & (
  | { kind: 'sample'; samples: { at: HistoryInstant; value: number | null }[] }
  | { kind: 'envelope'; buckets: (HistorySpan & { first: HistoryPoint; last: HistoryPoint; min: HistoryPoint; max: HistoryPoint; count: number; mean?: number })[] }
  | { kind: 'delta'; buckets: (HistorySpan & { delta: number | null; partial: boolean; reset: boolean })[] }
  | { kind: 'state'; intervals: { start: HistoryInstant; end: HistoryInstant | null; state: 'open' | 'closed' | 'unknown'; carryIn: boolean }[] }
)
export type HistoryIssue = { code: string; path: string; message: string }

/** Items each kind may carry, within the 400-item and 64 KiB worst-case report limits of the capability schema language. An envelope bucket carries four timed extremes, so 64 fit (24h at 30 minutes, or 7d at 3 hours). */
export const historyCaps = { sample: 400, envelope: 64, delta: 168, state: 200, spans: 48 } as const

const instantPattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?Z$/
/** Milliseconds for a UTC RFC 3339 instant, or undefined. Offsets other than Z are rejected so equal instants compare equal. */
export function historyTime(value: unknown): number | undefined {
  if (typeof value !== 'string' || !instantPattern.test(value)) return undefined
  const time = Date.parse(value)
  return Number.isFinite(time) ? time : undefined
}

// ---- Capability schemas: one per kind, so a binding cannot confuse a meter with a series. ----
const instant: V2ValueSchema = { type: 'string', maxLength: 24 }
const span = (extra: Record<string, V2ValueSchema> = {}): V2ObjectSchema =>
  ({ type: 'object', properties: { start: instant, end: instant, ...extra }, required: ['start', 'end', ...Object.keys(extra)] })
const point: V2ValueSchema = { type: 'object', properties: { at: instant, value: { type: 'number' } }, required: ['at', 'value'] }
const common = (kind: HistoryKind): V2ObjectSchema['properties'] => ({
  kind: { type: 'string', maxLength: 8, enum: [kind] },
  metric: { type: 'string', maxLength: 64 }, unit: { type: 'string', maxLength: 16 }, zone: { type: 'string', maxLength: 64 },
  window: span(), resolution: { type: 'string', maxLength: 8, enum: [...historyResolutions] },
  maxItems: { type: 'integer', minimum: 1, maximum: historyCaps[kind] },
  coverage: { type: 'array', maxItems: historyCaps.spans, items: span() },
  gaps: { type: 'array', maxItems: historyCaps.spans, items: span({ reason: { type: 'string', maxLength: 10, enum: ['outage', 'truncated', 'unknown', 'reset'] } }) },
  asOf: instant, generatedAt: instant, freshUntil: instant, revision: { type: 'string', maxLength: 32 },
  // Filled in by the host from the checked report (historyDerived), so text can show them; a provider never sends them.
  summary: { type: 'object', properties: { latest: derivedNumber, min: derivedNumber, max: derivedNumber, total: derivedNumber,
    previous: derivedNumber, change: derivedNumber, changePercent: derivedNumber,
    // The latest bucket's own values: a delta bucket's total, an envelope bucket's low and high (P-HAK-18).
    lastTotal: derivedNumber, lastMin: derivedNumber, lastMax: derivedNumber,
    // State history (P-HAK-18): confirmed openings, whether the last state is still open, and since when.
    mean: derivedNumber, openings: derivedNumber, ongoing: { type: 'boolean', nullable: true }, since: { ...instant, nullable: true } },
    required: ['latest', 'min', 'max', 'total', 'previous', 'change', 'changePercent', 'lastTotal', 'lastMin', 'lastMax', 'mean', 'openings', 'ongoing', 'since'] },
  // The previous period, when the input asks to compare (HAK-485). Filled in by the host.
  previous: { type: 'object', properties: { window: span(), latest: derivedNumber, min: derivedNumber, max: derivedNumber, total: derivedNumber },
    required: ['window', 'latest', 'min', 'max', 'total'] },
})
const derivedNumber: V2ValueSchema = { type: 'number', nullable: true }
const required = ['kind', 'metric', 'unit', 'zone', 'window', 'resolution', 'maxItems', 'coverage', 'gaps', 'asOf', 'generatedAt', 'freshUntil', 'revision']
const contract = (kind: HistoryKind, list: string, item: V2ObjectSchema): V2CapabilityContract => ({
  report: { type: 'object', properties: { ...common(kind), [list]: { type: 'array', maxItems: historyCaps[kind], items: item } }, required: [...required, list] },
  actions: {},
})
export const historyCapabilities = {
  'history.sample.v1': contract('sample', 'samples', { type: 'object', properties: { at: instant, value: { type: 'number', nullable: true } }, required: ['at', 'value'] }),
  'history.envelope.v1': contract('envelope', 'buckets', span({ first: point, last: point, min: point, max: point, count: { type: 'integer', minimum: 1 } })),
  'history.delta.v1': contract('delta', 'buckets', span({ delta: { type: 'number', nullable: true }, partial: { type: 'boolean' }, reset: { type: 'boolean' } })),
  'history.state.v1': contract('state', 'intervals', { type: 'object', properties: {
    start: instant, end: { type: 'string', maxLength: 24, nullable: true },
    state: { type: 'string', maxLength: 8, enum: ['open', 'closed', 'unknown'] }, carryIn: { type: 'boolean' },
  }, required: ['start', 'end', 'state', 'carryIn'] }),
} as const satisfies Record<string, V2CapabilityContract>
export const historyCapabilityKind: Record<keyof typeof historyCapabilities, HistoryKind> = {
  'history.sample.v1': 'sample', 'history.envelope.v1': 'envelope', 'history.delta.v1': 'delta', 'history.state.v1': 'state',
}
// The envelope's mean is optional and the shared schema cannot express that per item, so it is accepted only from the check below.

export type HistoryWindow = typeof historyWindows[number]
type Requests<R> = { history?: R; historyByFootprint?: Record<string, R> }
/**
 * The history request an input declares at a tile footprint (HAK-488): its request for that size, such as a week at 2×2
 * and a month at 4×4, else its default. Its window may still name a setting; validation checks each layout against it.
 */
export function historyRequestAt<R>(input: Requests<R>, footprint?: string): R | undefined {
  const sized = footprint !== undefined && input.historyByFootprint && Object.hasOwn(input.historyByFootprint, footprint) ? input.historyByFootprint[footprint] : undefined
  return sized ?? input.history
}
/**
 * The request a placed input reads (P-HAK-18): its request at the footprint, with a window that names a choice setting
 * read from the Owner's `settings`, else that setting's `declared` default. Hosts read with it. A window that can't be
 * read falls back to 6h, which validation never lets through.
 */
export function historyRequestFor<R extends { window: HistoryWindow | { ref: string } }>(input: Requests<R>,
  placed: { footprint?: string; settings?: Readonly<Record<string, unknown>>; declared?: Readonly<Record<string, { default?: unknown }>> } = {},
): (Omit<R, 'window'> & { window: HistoryWindow }) | undefined {
  const request = historyRequestAt(input, placed.footprint)
  if (!request) return undefined
  if (typeof request.window === 'string') return request as Omit<R, 'window'> & { window: HistoryWindow }
  const key = request.window.ref.slice('$settings.'.length)
  const { settings = {}, declared = {} } = placed
  const value = Object.hasOwn(settings, key) ? settings[key] : Object.hasOwn(declared, key) ? declared[key]!.default : undefined
  return { ...request, window: (historyWindows as readonly unknown[]).includes(value) ? value as HistoryWindow : '6h' }
}

// ---- Request negotiation ----
export type HistoryRequest = { kind: HistoryKind; window: typeof historyWindows[number]; resolution: typeof historyResolutions[number]; maxItems: number }
export type HistoryOffer = { kind: HistoryKind; windows: readonly string[]; resolutions: readonly string[]; maxItems: number }
/**
 * The effective profile: no larger than the widget's request, the provider's offer and the kind's cap. A different kind,
 * an unsupported window or resolution, or a cap too small for the request fails. There is no silent switch of kind.
 */
export function negotiateHistory(request: HistoryRequest, offer: HistoryOffer): { profile?: HistoryRequest; issue?: HistoryIssue } {
  if (request.kind !== offer.kind) return { issue: { code: 'HISTORY_KIND', path: '/kind', message: `Needs ${request.kind} history; the source reports ${offer.kind}.` } }
  if (!offer.windows.includes(request.window)) return { issue: { code: 'HISTORY_WINDOW', path: '/window', message: `The source has no ${request.window} window.` } }
  if (!offer.resolutions.includes(request.resolution)) return { issue: { code: 'HISTORY_RESOLUTION', path: '/resolution', message: `The source has no ${request.resolution} resolution.` } }
  const cap = Math.min(offer.maxItems, historyCaps[request.kind])
  if (!Number.isSafeInteger(request.maxItems) || request.maxItems < 1) return { issue: { code: 'HISTORY_CAP', path: '/maxItems', message: 'Request at least one item.' } }
  if (cap < request.maxItems) return { issue: { code: 'HISTORY_CAP', path: '/maxItems', message: `The source sends at most ${cap} items; the widget needs ${request.maxItems}.` } }
  return { profile: { ...request, maxItems: request.maxItems } }
}

// ---- Report check and normalisation ----
type Interval = [number, number]
const spanOf = (value: HistorySpan): Interval | undefined => {
  const start = historyTime(value?.start), end = historyTime(value?.end)
  return start !== undefined && end !== undefined && start < end ? [start, end] : undefined
}
const iso = (time: number) => new Date(time).toISOString().replace('.000Z', 'Z')
function coalesce(spans: Interval[]): Interval[] {
  const sorted = [...spans].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const out: Interval[] = []
  for (const s of sorted) {
    const last = out.at(-1)
    if (last && s[0] <= last[1]) last[1] = Math.max(last[1], s[1])
    else out.push([...s] as Interval)
  }
  return out
}
const overlaps = (a: Interval[], b: Interval[]) => a.some(x => b.some(y => x[0] < y[1] && y[0] < x[1]))
/** [from, to) minus the given spans. */
function complement(from: number, to: number, spans: Interval[]): Interval[] {
  const out: Interval[] = []
  let cursor = from
  for (const [start, end] of coalesce(spans)) {
    if (end <= cursor) continue
    if (start >= to) break
    if (start > cursor) out.push([cursor, Math.min(start, to)])
    cursor = Math.max(cursor, end)
  }
  if (cursor < to) out.push([cursor, to])
  return out
}

/**
 * Check a report and return it normalised: lists sorted, exact duplicates collapsed, coverage coalesced and any time up
 * to min(asOf, window end) that is neither covered nor a declared gap added as an unknown gap. Anything that would need
 * guessing (reversed spans, bad instants, overlap, out-of-window items, too many items) is an issue, never repaired.
 */
export function checkHistory(raw: HistoryReport): { report?: HistoryReport; issues: HistoryIssue[] } {
  const issues: HistoryIssue[] = []
  const fail = (code: string, path: string, message: string) => { issues.push({ code, path, message }) }
  if (!raw || typeof raw !== 'object' || !historyKinds.includes(raw.kind)) return { issues: [{ code: 'HISTORY_KIND', path: '/kind', message: 'Unknown history kind.' }] }
  const window = spanOf(raw.window)
  if (!window) return { issues: [{ code: 'HISTORY_SPAN', path: '/window', message: 'The window needs a UTC start before its end.' }] }
  const asOf = historyTime(raw.asOf), generatedAt = historyTime(raw.generatedAt), freshUntil = historyTime(raw.freshUntil)
  for (const [key, value] of [['asOf', asOf], ['generatedAt', generatedAt], ['freshUntil', freshUntil]] as const)
    if (value === undefined) fail('HISTORY_INSTANT', '/' + key, 'Use a UTC RFC 3339 instant.')
  if (!Number.isSafeInteger(raw.maxItems) || raw.maxItems < 1 || raw.maxItems > historyCaps[raw.kind]) fail('HISTORY_CAP', '/maxItems', `Allow 1 to ${historyCaps[raw.kind]} items.`)
  if (issues.length) return { issues }
  const observed = Math.min(asOf!, window[1])
  const inside = ([start, end]: Interval) => start >= window[0] && end <= window[1]
  const spans = (list: HistorySpan[] | undefined, key: string) => (Array.isArray(list) ? list : []).flatMap((item, i) => {
    const s = spanOf(item)
    if (!s) { fail('HISTORY_SPAN', `/${key}/${i}`, 'Use a UTC start before its end.'); return [] }
    if (!inside(s)) { fail('HISTORY_RANGE', `/${key}/${i}`, 'Keep spans inside the window.'); return [] }
    return [{ span: s, item }]
  })
  if ((raw.coverage?.length ?? 0) > historyCaps.spans || (raw.gaps?.length ?? 0) > historyCaps.spans) fail('HISTORY_CAP', '/coverage', `At most ${historyCaps.spans} coverage and gap spans.`)
  const coverage = coalesce(spans(raw.coverage, 'coverage').map(({ span }) => span))
  const declared = spans(raw.gaps, 'gaps')
  if (overlaps(coverage, declared.map(({ span }) => span))) fail('HISTORY_OVERLAP', '/gaps', 'A span cannot be both covered and a gap.')
  if (coverage.some(([, end]) => end > observed) || declared.some(({ span }) => span[0] >= observed))
    fail('HISTORY_RANGE', '/coverage', 'Coverage and gaps cannot run past asOf: future time is unobserved.')
  const listKey = raw.kind === 'sample' ? 'samples' : raw.kind === 'state' ? 'intervals' : 'buckets'
  const list = (raw as unknown as Record<string, unknown>)[listKey]
  if (!Array.isArray(list)) return { issues: [...issues, { code: 'HISTORY_SHAPE', path: '/' + listKey, message: `List the ${listKey}.` }] }
  if (list.length > raw.maxItems) fail('HISTORY_CAP', '/' + listKey, `${list.length} items exceed maxItems ${raw.maxItems}; renegotiate rather than slicing.`)
  const extraGaps: HistoryGap[] = []
  let items: unknown[] = []
  if (raw.kind === 'sample') {
    const seen = new Map<number, number | null>()
    raw.samples.forEach((sample, i) => {
      const at = historyTime(sample?.at)
      if (at === undefined) return fail('HISTORY_INSTANT', `/samples/${i}/at`, 'Use a UTC RFC 3339 instant.')
      if (at < window[0] || at >= window[1] || at > observed) return fail('HISTORY_RANGE', `/samples/${i}/at`, 'Keep samples inside the window and no later than asOf.')
      if (sample.value !== null && !Number.isFinite(sample.value)) return fail('HISTORY_VALUE', `/samples/${i}/value`, 'Use a finite number or null.')
      // Exact duplicates collapse. Conflicting values at one instant cannot be ordered, so that instant becomes a break.
      seen.set(at, seen.has(at) && seen.get(at) !== sample.value ? null : sample.value)
    })
    items = [...seen].sort((a, b) => a[0] - b[0]).map(([at, value]) => ({ at: iso(at), value }))
  } else if (raw.kind === 'state') {
    let previousEnd: number | undefined
    raw.intervals.forEach((interval, i) => {
      const start = historyTime(interval?.start)
      const end = interval?.end === null ? null : historyTime(interval?.end)
      if (start === undefined || end === undefined) return fail('HISTORY_INSTANT', `/intervals/${i}`, 'Use UTC RFC 3339 instants.')
      if (end !== null && end <= start) return fail('HISTORY_SPAN', `/intervals/${i}`, 'An interval needs its start before its end.')
      if (end === null && i !== raw.intervals.length - 1) fail('HISTORY_OPEN_END', `/intervals/${i}/end`, 'Only the last interval may be open-ended.')
      if (start < window[0] || start >= observed || (end !== null && end > window[1])) fail('HISTORY_RANGE', `/intervals/${i}`, 'Keep intervals inside the window and starting before asOf.')
      if (previousEnd !== undefined && start < previousEnd) fail('HISTORY_OVERLAP', `/intervals/${i}`, 'State intervals cannot overlap or go back in time.')
      if (interval.carryIn && i !== 0) fail('HISTORY_SHAPE', `/intervals/${i}/carryIn`, 'Only the first interval can carry in.')
      if (!['open', 'closed', 'unknown'].includes(interval.state)) fail('HISTORY_VALUE', `/intervals/${i}/state`, 'Use open, closed or unknown.')
      previousEnd = end ?? Infinity
    })
    items = raw.intervals
  } else {
    let previousEnd: number | undefined
    raw.buckets.forEach((bucket, i) => {
      const s = spanOf(bucket)
      if (!s) return fail('HISTORY_SPAN', `/buckets/${i}`, 'A bucket needs a UTC start before its end.')
      if (!inside(s) || s[0] >= observed) fail('HISTORY_RANGE', `/buckets/${i}`, 'Keep buckets inside the window and starting before asOf.')
      if (previousEnd !== undefined && s[0] < previousEnd) fail('HISTORY_OVERLAP', `/buckets/${i}`, 'Buckets cannot overlap or go back in time.')
      previousEnd = s[1]
      if (raw.kind === 'delta') {
        const b = raw.buckets[i]!
        if (b.delta !== null && !Number.isFinite(b.delta)) fail('HISTORY_VALUE', `/buckets/${i}/delta`, 'Use a finite number or null.')
        if (b.partial && i !== raw.buckets.length - 1) fail('HISTORY_SHAPE', `/buckets/${i}/partial`, 'Only the latest bucket can be partial.')
      } else {
        const b = raw.buckets[i]!
        const points = [b.first, b.last, b.min, b.max]
        const times = points.map(p => historyTime(p?.at))
        if (times.some(t => t === undefined || t < s[0] || t >= s[1]) || points.some(p => !Number.isFinite(p?.value)))
          return fail('HISTORY_VALUE', `/buckets/${i}`, 'Each extreme needs a finite value at an instant inside its bucket.')
        if (b.min.value > Math.min(b.first.value, b.last.value, b.max.value) || b.max.value < Math.max(b.first.value, b.last.value, b.min.value))
          fail('HISTORY_VALUE', `/buckets/${i}`, 'min and max must bound first and last.')
        if (times[0]! > times[1]!) fail('HISTORY_VALUE', `/buckets/${i}`, 'first must not come after last.')
        if (!Number.isSafeInteger(b.count) || b.count < 1) fail('HISTORY_VALUE', `/buckets/${i}/count`, 'Count at least one sample.')
      }
    })
    items = raw.buckets
  }
  if (issues.length) return { issues }
  // Anything not covered and not declared, up to what was observed, is unknown. The future is not a gap: it is unobserved.
  const known = [...coverage, ...declared.map(({ span }) => span)]
  for (const [start, end] of complement(window[0], observed, known)) extraGaps.push({ start: iso(start), end: iso(end), reason: 'unknown' })
  const gaps = [...declared.map(({ item }) => item as HistoryGap), ...extraGaps].sort((a, b) => historyTime(a.start)! - historyTime(b.start)!)
  // A previous period must end where this window starts or before, and hold only numbers or nulls.
  if (raw.previous !== undefined) {
    const previous = raw.previous, span = spanOf(previous?.window)
    if (!span || span[1] > window[0]) fail('HISTORY_RANGE', '/previous/window', 'The previous period ends before this window starts.')
    for (const key of ['latest', 'min', 'max', 'total'] as const)
      if (!(previous?.[key] === null || Number.isFinite(previous?.[key]))) fail('HISTORY_VALUE', '/previous/' + key, 'Use a finite number or null.')
    if (issues.length) return { issues }
  }
  const report = { ...raw, coverage: coverage.map(([start, end]) => ({ start: iso(start), end: iso(end) })), gaps, [listKey]: items } as HistoryReport
  return { report, issues }
}

// ---- Summaries: what a chart, legend or description may state as fact. ----
export type HistorySummary = {
  complete: boolean
  unknownMs: number
  latest?: HistoryPoint
  min?: HistoryPoint
  max?: HistoryPoint
  knownTotal?: number
  openings?: number
  ongoing?: boolean
}
/** Summarise a checked report. Ties take the earliest instant. Totals and counts include only what the report proves. */
export function summarizeHistory(report: HistoryReport, now: number): HistorySummary {
  const unknownMs = report.gaps.reduce((sum, gap) => sum + historyTime(gap.end)! - historyTime(gap.start)!, 0)
  const summary: HistorySummary = { complete: unknownMs === 0, unknownMs }
  const extreme = (points: HistoryPoint[]) => {
    for (const p of points) {
      if (!summary.min || p.value < summary.min.value) summary.min = p
      if (!summary.max || p.value > summary.max.value) summary.max = p
    }
  }
  if (report.kind === 'sample') {
    const values = report.samples.filter((s): s is HistoryPoint => s.value !== null)
    extreme(values)
    summary.latest = values.at(-1)
  } else if (report.kind === 'envelope') {
    extreme(report.buckets.flatMap(b => [b.min, b.max]))
    summary.latest = report.buckets.at(-1)?.last
  } else if (report.kind === 'delta') {
    summary.knownTotal = report.buckets.reduce((sum, b) => sum + (b.delta ?? 0), 0)
    if (report.buckets.some(b => b.delta === null)) summary.complete = false
  } else {
    // A new opening is proven only by a closed interval that ends where the open one starts. Carry-in and unknown → open are not.
    summary.openings = report.intervals.filter((interval, i) => {
      const before = report.intervals[i - 1]
      return interval.state === 'open' && before?.state === 'closed' && before.end === interval.start
    }).length
    const last = report.intervals.at(-1)
    summary.ongoing = last?.end === null && last.state === 'open' && now < historyTime(report.freshUntil)!
  }
  return summary
}

/** Fresh while the server-derived now is before freshUntil. A cached report does not become fresher by being loaded. */
export const historyFresh = (report: HistoryReport, now: number) => now < historyTime(report.freshUntil)!

/**
 * Values a widget's text may show from a history input, derived by the host from the checked report: the latest
 * reading, the low and high (sample and envelope), and the known subtotal (delta). Null where the kind has none.
 * The latest bucket's own values (HAK-488): `lastTotal` a delta bucket's delta and `lastMin` and `lastMax` an envelope
 * bucket's low and high, such as today's use and today's range on day buckets. `mean` is the average known reading or
 * bucket; state history adds `openings`, `ongoing` and `since` (P-HAK-18).
 */
export function historyDerived(report: HistoryReport, now: number) {
  const summary = summarizeHistory(report, now)
  const derived = { latest: summary.latest?.value ?? null, min: summary.min?.value ?? null, max: summary.max?.value ?? null, total: summary.knownTotal ?? null }
  // State history: confirmed openings, whether the last state is still open (while fresh) and when that span began.
  const lastSpan = report.kind === 'state' ? report.intervals.at(-1) : undefined
  const state = report.kind === 'state'
    ? { openings: summary.openings ?? 0, ongoing: summary.ongoing ?? false, since: summary.ongoing && lastSpan ? lastSpan.start : null }
    : { openings: null, ongoing: null, since: null }
  // The average of the known readings (samples) or buckets (delta), as a chart's mean rule draws it (P-HAK-18).
  const known = report.kind === 'sample' ? report.samples.flatMap(s => s.value === null ? [] : [s.value])
    : report.kind === 'delta' ? report.buckets.flatMap(b => b.delta === null ? [] : [b.delta]) : []
  const mean = known.length ? Number((known.reduce((sum, v) => sum + v, 0) / known.length).toPrecision(12)) : null
  // The latest bucket's own values: today's total, or today's low and high, on day buckets.
  const last = report.kind === 'envelope' ? report.buckets.at(-1) : undefined
  const lastTotal = report.kind === 'delta' ? report.buckets.at(-1)?.delta ?? null : null
  return { ...derived, ...historyChange(report, derived), lastTotal, lastMin: last?.min.value ?? null, lastMax: last?.max.value ?? null, mean, ...state }
}

/**
 * The value against the previous period (HAK-485), for a delta chip: the headline is the known total for a delta report
 * and the latest reading for samples and envelopes. `previous` is that headline for the previous period, `change` this
 * one's minus it and `changePercent` the change as a percentage of it. All null without a previous period, where either
 * headline is unknown, and the percentage also when the previous headline is zero.
 */
export function historyChange(report: HistoryReport, derived: { latest: number | null; total: number | null }) {
  const key = report.kind === 'delta' ? 'total' : report.kind === 'state' ? undefined : 'latest'
  const now = key ? derived[key] : null, before = key ? report.previous?.[key] ?? null : null
  if (now === null || before === null) return { previous: before, change: null, changePercent: null }
  const round = (value: number) => Number(value.toPrecision(12))
  const change = round(now - before)
  return { previous: before, change, changePercent: before === 0 ? null : round(change / Math.abs(before) * 100) }
}

/**
 * The previous period of a window (HAK-485): the window of the same profile just before it, and the instant it is read
 * up to, so both cover the same span. An elapsed window (6h, 24h, 7d) is the one ending where this starts; a local
 * window is the one before, up to the same time into it (the same days of last month, never past its end).
 */
export function historyPreviousPeriod(window: typeof historyWindows[number], current: HistorySpan, asOf: HistoryInstant, zone: string) {
  const start = historyTime(current.start)!, observed = Math.min(historyTime(asOf)!, historyTime(current.end)!)
  const span = historyWindowSpan(window, localWindow(window) ? start - 1 : start, zone)
  return { window: span, at: Math.min(historyTime(span.end)!, historyTime(span.start)! + (observed - start)) }
}

/** A previous period's summary as a report carries it: its window and its derived values, cut at the comparable instant. */
export function historyPreviousOf(report: HistoryReport, at: number, now: number): HistoryPrevious {
  const cut = (time: unknown) => typeof time === 'string' && historyTime(time)! < at
  // A delta bucket across the cut counts for the part of it before the cut, as if it had run evenly.
  const share = <B extends { start: string; end: string; delta: number | null }>(bucket: B): B => {
    const from = historyTime(bucket.start)!, to = historyTime(bucket.end)!
    return to <= at || bucket.delta === null ? bucket : { ...bucket, delta: bucket.delta * (at - from) / (to - from) }
  }
  const trimmed = report.kind === 'sample' ? { ...report, samples: report.samples.filter(item => cut(item.at)) }
    : report.kind === 'state' ? report
    : report.kind === 'delta' ? { ...report, buckets: report.buckets.filter(item => cut(item.start)).map(share) }
    : { ...report, buckets: report.buckets.filter(item => cut(item.start)) }
  const { latest, min, max, total } = historyDerived({ ...trimmed, previous: undefined }, now)
  return { window: report.window, latest, min, max, total }
}

// ---- Windows ----
const hourMs = 3_600_000
/** The civil date at an instant in the zone, as a sortable number such as 20261215. */
function zonedDate(time: number, zone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(time).map(part => [part.type, part.value]))
  return +parts.year! * 10_000 + +parts.month! * 100 + +parts.day!
}
/**
 * The first instant of a civil date in the zone, to the minute. Searching instead of subtracting an offset also gets a
 * day that starts in a DST gap right: it starts at the end of the gap.
 */
function zonedMidnight(date: number, zone: string) {
  const wall = Date.UTC(Math.floor(date / 10_000), Math.floor(date / 100) % 100 - 1, date % 100)
  let low = wall - 15 * hourMs, high = wall + 15 * hourMs
  while (high - low > 60_000) {
    const middle = low + Math.floor((high - low) / 120_000) * 60_000
    if (zonedDate(middle, zone) >= date) high = middle
    else low = middle
  }
  return high
}
/**
 * The span a window profile covers at `now`. Elapsed windows end at `now`. Local windows run from a midnight in the zone
 * to the one after today (a day is 23 or 25 hours across a DST change): today, the last 7 or 14 days with today, or the
 * month from its 1st. Half-open like every span.
 */
export function historyWindowSpan(window: typeof historyWindows[number], now: number, zone: string): HistorySpan {
  const iso = (time: number) => new Date(time).toISOString().replace('.000Z', 'Z')
  if (!localWindow(window)) {
    const end = Math.floor(now / 1000) * 1000
    return { start: iso(end - ({ '6h': 6, '24h': 24, '7d': 168 } as Record<string, number>)[window]! * hourMs), end: iso(end) }
  }
  const today = zonedDate(now, zone)
  const [year, month, day] = [Math.floor(today / 10_000), Math.floor(today / 100) % 100, today % 100]
  const civil = (date: Date) => date.getUTCFullYear() * 10_000 + (date.getUTCMonth() + 1) * 100 + date.getUTCDate()
  const back = window === 'local7d' ? 6 : window === 'local14d' ? 13 : 0
  const first = window === 'localMonth' ? civil(new Date(Date.UTC(year, month - 1, 1))) : civil(new Date(Date.UTC(year, month - 1, day - back)))
  const next = window === 'localMonth' ? new Date(Date.UTC(year, month, 1)) : new Date(Date.UTC(year, month - 1, day + 1))
  return { start: iso(zonedMidnight(first, zone)), end: iso(zonedMidnight(civil(next), zone)) }
}
