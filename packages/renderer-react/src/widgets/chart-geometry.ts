// Chart scales and geometry (HAK-229, Widget Framework doc 17). Pure arithmetic: given a chart, its checked reports and
// a plot size, return plain shapes in plot pixels. No React, no DOM, no measurement. Axes and labels are HAK-230.
import { knownZone, local } from './chart-text.ts'
import { historyTime, isChartStat, type HistoryReport, type WidgetDrawnChart, type WidgetChartLinear as Linear, type WidgetDrawnMark } from '@haku/contracts/widgets'

/** `head` and `foot`: room kept above the scale's maximum and under its minimum, such as for labels or a line at the tile's own edge. */
export type Plot = { width: number; height: number; head?: number; foot?: number }
/** `label`: the legend's name for a source drawn per list entry (HAK-481), its entry's name. */
export type ChartSourceData = { items: Record<string, unknown>[]; report?: HistoryReport; label?: string }
export type Point = [number, number]
/** `tone` and `index`: a part painted `entry` takes its list entry's colour, else the palette by position (HAK-486). */
type Toned = { tone?: string; index?: number }
export type ChartShape =
  | { kind: 'path'; mark: number; d: string; paint: string; fill: boolean; stroke?: number; pattern?: 'solid' | 'dash' | 'dot'
      /** Where now is on x: what lies before it is drawn fainter (HAK-837). */
      faintTo?: number }
  /** `faint`: a placeholder for a bucket still to come (HAK-485). */
  | { kind: 'dot'; mark: number; at: Point; radius: number; paint: string; faint?: boolean
      /** A dot cell's opacity by its colour step (P-HAK-18). */
      strength?: number }
  /**
   * A bar, interval span, cell or split-bar part. `radius` rounds its corners (a capsule is half its width), except the
   * `base` side when that is square. `muted`: drawn in the host's muted mix of its paint, as a past period (HAK-484).
   */
  | ({ kind: 'rect'; mark: number; x: number; y: number; width: number; height: number; paint: string; current?: boolean; partial?: boolean; openEnd?: boolean
      radius?: number; base?: 'top' | 'bottom'; muted?: boolean } & Toned)
  /** A rule's `value` fills `{value}` in its label. */
  | { kind: 'rule'; mark: number; y: number; value: number; paint: string; label?: string; labelAlign?: 'start' | 'end'; offScale?: 'above' | 'below' }
  | { kind: 'label'; mark: number; at: Point; text: number; paint: string; unit?: string; digits?: number }
  /** An upright line at now, from the top of the plot to `to` (HAK-837). */
  | { kind: 'now'; mark: number; x: number; to: number; paint: string }
  /** Where a line is now. */
  | { kind: 'nowDot'; mark: number; at: Point; paint: string }
  /** Time the report could not observe: drawn behind the marks so a blank never reads as a known value. */
  | { kind: 'unknown'; mark: -1; x: number; width: number }
  /** The full lane under a state timeline, or the full-height track behind a bar (HAK-484). */
  | { kind: 'track'; mark: number; x: number; y?: number; width: number; height: number; radius?: number }
  /** A cut across a bar's track and the bar at a value, such as a goal (HAK-488). */
  | { kind: 'cut'; mark: number; x: number; y: number; width: number }
  /** A ringed dot on the current bar, such as now within today's range (HAK-488). Drawn above the clip. */
  | { kind: 'currentDot'; mark: number; at: Point; paint: string }
  /** A dashed line between two neighbouring bars' slots. */
  | { kind: 'divider'; mark: number; x: number }
  /** The latest point of a line, with a soft halo (HAK-485). */
  | { kind: 'endDot'; mark: number; at: Point; paint: string }
  /** One round-capped part of a ring, angles in degrees clockwise from twelve o'clock (HAK-486). */
  | ({ kind: 'arc'; mark: number; center: Point; radius: number; start: number; end: number; stroke: number; paint: string } & Toned)
  /** A ring's total, drawn in its middle. */
  | { kind: 'total'; mark: number; at: Point; radius: number; value: number; unit?: string }
/**
 * `current`: where the current period or item sits on x, for the label pill (HAK-485): its bucket's start and length (or
 * now) on a time scale, its text on a category scale. `categories`: each band's centre and text, for the category axis.
 */
export type ChartGeometry = { shapes: ChartShape[]; y?: { domain: [number, number]; step?: number }; x?: { domain: [number, number] }; clipped: number; empty: boolean
  current?: { at: number; t?: number; span?: number; text?: string }; categories?: { at: number; text: string }[]
  /** The first time bar mark's buckets, centre and start, so day bars can label each bar. */
  buckets?: { at: number; t: number; span: number }[] }

// ---- Scales ----
/** x = W × (t − start) / (end − start), on instants, never on item index. */
export const timeScale = (start: number, end: number, width: number) => (t: number) => width * (t - start) / (end - start)
/** y = H × (max − v) / (max − min): larger values sit higher. */
export const linearScale = ([min, max]: [number, number], height: number) => (v: number) => height * (max - v) / (max - min)
/** Band edges are shared and snapped to whole pixels, so neighbouring cells never overlap or leave hairlines. */
export const bandEdge = (index: number, count: number, size: number) => Math.round(size * index / count)

/** The size the domains map to, the room above it, and those domains: time on x when the chart is windowed, values on y. */
export type ChartView = { width: number; height: number; head?: number; x?: [number, number]; y?: [number, number] }

/**
 * The move that carries a path drawn in the old view to the new one, as CSS transform lists, or undefined when the axes
 * did not move. Pixel x = W·(t − start)/(end − start) and y = H·(max − v)/(max − min), so a change of domain maps old
 * pixels to new ones by p′ = a·p + b on each axis. The old path travels by `translate(b) scale(a)`; the new path starts
 * at the inverse, `translate(−b/a) scale(1/a)`. Both lists interpolate linearly per function, so a reading on both
 * paths sits at the same point at every moment of the move.
 */
export function rescale(from: ChartView | undefined, to: ChartView): { from: string; to: string } | undefined {
  if (!from || from.width !== to.width || from.height !== to.height || (from.head ?? 0) !== (to.head ?? 0)) return undefined
  const axis = (a?: [number, number], b?: [number, number]) => a && b && b[1] !== b[0] ? { scale: (a[1] - a[0]) / (b[1] - b[0]), shift: a[0] - b[0], span: b[1] - b[0] } : undefined
  const x = axis(from.x, to.x), y = axis(from.y, to.y)
  const ax = x?.scale ?? 1, bx = x ? to.width * x.shift / x.span : 0
  // y counts down from the maximum, so it shifts by the change in maximum.
  const ay = y?.scale ?? 1, by = (y && from.y && to.y ? to.height * (to.y[1] - from.y[1]) / y.span : 0) + (to.head ?? 0) * (1 - ay)
  if (![ax, bx, ay, by].every(Number.isFinite) || ax <= 0 || ay <= 0) return undefined
  if (Math.abs(ax - 1) < 1e-6 && Math.abs(ay - 1) < 1e-6 && Math.abs(bx) < 0.05 && Math.abs(by) < 0.05) return undefined
  return { from: `translate(${-bx / ax}px, ${-by / ay}px) scale(${1 / ax}, ${1 / ay})`, to: `translate(${bx}px, ${by}px) scale(${ax}, ${ay})` }
}

/** The smallest 1, 2 or 5 × 10^k at least span / intervals, and never finer than the declared resolution. */
export function niceStep(span: number, intervals: number, resolution = 0) {
  const raw = Math.max(span / Math.max(1, intervals), resolution, Number.EPSILON)
  const power = 10 ** Math.floor(Math.log10(raw))
  for (const factor of [1, 2, 5, 10]) {
    const step = factor * power
    if (step >= raw * (1 - 1e-12)) return Number(step.toPrecision(12))
  }
  return 10 * power
}
const snap = (value: number) => Number(value.toPrecision(12))

/**
 * A linear domain. fit: observed values and rules, with edges moved out to the next step multiple (a value already on
 * one moves a whole step), so no line touches the plot edge. A constant c spans c ± resolution (1 when undeclared).
 * `minSpan` widens a narrower fit to that span around the data's middle (HAK-462).
 * includeZero: the same fit, stretched to reach zero. Temperature never gets an implicit zero.
 */
export function linearDomain(scale: Linear<never>, values: number[], intervals = 4): { domain: [number, number]; step?: number } {
  if (Array.isArray(scale.domain)) return { domain: [scale.domain[0], scale.domain[1]] }
  const finite = values.filter(Number.isFinite)
  const zero = scale.domain === 'includeZero'
  if (zero) finite.push(0)
  if (!finite.length) return { domain: zero ? [0, 1] : [0, 1] }
  let min = Math.min(...finite), max = Math.max(...finite)
  // HAK-462: a fitted scale spans at least minSpan, centred on the data, so a small wobble doesn't fill the plot.
  if (scale.minSpan !== undefined && max - min < scale.minSpan) {
    const middle = (min + max) / 2
    min = middle - scale.minSpan / 2; max = middle + scale.minSpan / 2
  }
  if (min === max) {
    const resolution = scale.resolution ?? 1
    return { domain: [snap(min - resolution), snap(max + resolution)], step: resolution }
  }
  const step = niceStep(max - min, intervals, scale.resolution)
  if (scale.padding === 'none') return { domain: [min, max], step }
  const lower = Math.floor(min / step) * step, upper = Math.ceil(max / step) * step
  min = zero && min === 0 ? 0 : lower === min ? lower - step : lower
  max = zero && max === 0 ? 0 : upper === max ? upper + step : upper
  return { domain: [snap(min), snap(max)], step }
}

// ---- Reading items ----
function read(item: Record<string, unknown>, field: string): unknown {
  let value: unknown = item
  for (const part of field.split('.')) value = value && typeof value === 'object' ? (value as Record<string, unknown>)[part] : undefined
  return value
}
/** A category's name: text, or a number written as text. */
const categoryOf = (value: unknown) => typeof value === 'string' ? value : typeof value === 'number' && Number.isFinite(value) ? String(value) : undefined
/** One bucket of each resolution, for the buckets still to come. */
const stepOf: Record<string, number> = { minute: 60_000, hour: 3_600_000, day: 86_400_000 }
const num = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : undefined
/** History instants are UTC; forecast times keep the provider's offset (HAK-296). Both are read as instants. */
const offsetInstant = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/
const time = (value: unknown) => {
  if (typeof value !== 'string' || !offsetInstant.test(value)) return undefined
  const t = Date.parse(value)
  return Number.isFinite(t) ? t : undefined
}

/**
 * The shared time domain: a history report's requested window, or with `domain: 'items'` the first to the last instant
 * any mark reads from its source (HAK-296), so a forecast fills the plot. A lone instant gets half an hour either side.
 */
export function timeDomain(chart: WidgetDrawnChart, sources: Record<string, ChartSourceData>): [number, number] | undefined {
  if (chart.scales.x?.kind !== 'time') return undefined
  if (chart.scales.x.domain === 'window') {
    const report = Object.values(sources).find(source => source.report)?.report
    return report ? [historyTime(report.window.start)!, historyTime(report.window.end)!] : undefined
  }
  let start = Infinity, end = -Infinity
  for (const mark of chart.marks) {
    if (!('source' in mark) || !('x' in mark)) continue
    for (const item of sources[mark.source]?.items ?? []) for (const field of [mark.x, 'x2' in mark ? mark.x2 : undefined]) {
      const t = field ? time(read(item, field)) : undefined
      if (t !== undefined) { start = Math.min(start, t); end = Math.max(end, t) }
    }
  }
  if (!Number.isFinite(start)) return undefined
  if (start === end) return [start - 1_800_000, end + 1_800_000]
  if (chart.scales.x.padding === 'halfStep') {
    // Half an item step past each end (HAK-458), the step of the longest source, so points sit mid-column.
    const count = Math.max(2, ...chart.marks.map(mark => 'source' in mark ? sources[mark.source]?.items.length ?? 0 : 0))
    const half = (end - start) / (count - 1) / 2
    return [start - half, end + half]
  }
  return [start, end]
}

/** Runs of plottable points, broken at nulls and at any gap span between two neighbours. A run of one is a point. */
function runs(source: ChartSourceData, x: (item: Record<string, unknown>) => number | undefined, y: (item: Record<string, unknown>) => number | undefined, xField: string) {
  const gaps = (source.report?.gaps ?? []).map(gap => [historyTime(gap.start)!, historyTime(gap.end)!] as const)
  const out: { t: number; v: number }[][] = []
  let run: { t: number; v: number }[] = []
  for (const item of source.items) {
    const t = time(read(item, xField)), v = y(item)
    if (t === undefined || x(item) === undefined || v === undefined) {
      if (run.length) out.push(run)
      run = []
      continue
    }
    const previous = run.at(-1)
    if (previous && gaps.some(([start, end]) => start < t && end > previous.t)) {
      out.push(run)
      run = []
    }
    run.push({ t, v })
  }
  if (run.length) out.push(run)
  return out
}

const fixed = (value: number) => Math.round(value * 100) / 100
/**
 * A monotone cubic through the points (Fritsch–Carlson, HAK-458): smooth, and never above or below the values on either
 * side of a segment, so a curve doesn't invent a peak the data doesn't have.
 */
export function monotonePath(p: Point[]): string {
  if (p.length < 3) return pathOf(p)
  const m = slopes(p)
  let out = 'M' + fixed(p[0]![0]) + ' ' + fixed(p[0]![1])
  for (let i = 0; i < p.length - 1; i++) {
    const [x0, y0] = p[i]!, [x1, y1] = p[i + 1]!, h = (x1 - x0) / 3
    out += ' C' + fixed(x0 + h) + ' ' + fixed(y0 + m[i]! * h) + ' ' + fixed(x1 - h) + ' ' + fixed(y1 - m[i + 1]! * h) + ' ' + fixed(x1) + ' ' + fixed(y1)
  }
  return out
}
/** The curve's slope at each point. */
function slopes(p: Point[]): number[] {
  const n = p.length, d: number[] = [], m: number[] = []
  for (let i = 0; i < n - 1; i++) d.push((p[i + 1]![1] - p[i]![1]) / ((p[i + 1]![0] - p[i]![0]) || 1))
  m.push(d[0]!)
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1]! * d[i]! <= 0 ? 0 : (d[i - 1]! + d[i]!) / 2)
  m.push(d[n - 2]!)
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue }
    const a = m[i]! / d[i]!, b = m[i + 1]! / d[i]!, h = a * a + b * b
    if (h > 9) { const t = 3 / Math.sqrt(h); m[i] = t * a * d[i]!; m[i + 1] = t * b * d[i]! }
  }
  return m
}
/** The point of a drawn line at `at` on x, or none where the line doesn't reach. */
export function pointAt(p: Point[], at: number, monotone = false): Point | undefined {
  const i = p.findIndex((point, k) => k < p.length - 1 && at >= point[0] && at <= p[k + 1]![0])
  if (i < 0) return undefined
  const [x0, y0] = p[i]!, [x1, y1] = p[i + 1]!, h = x1 - x0, t = h ? (at - x0) / h : 0
  if (!monotone || p.length < 3) return [at, y0 + (y1 - y0) * t]
  const m = slopes(p), u = 1 - t
  return [at, u ** 3 * y0 + 3 * u * u * t * (y0 + m[i]! * h / 3) + 3 * u * t * t * (y1 - m[i + 1]! * h / 3) + t ** 3 * y1]
}
const pathOf = (points: Point[]) => points.map(([x, y], i) => (i ? 'L' : 'M') + fixed(x) + ' ' + fixed(y)).join(' ')
function stepped(points: Point[]): Point[] {
  const out: Point[] = []
  points.forEach((point, i) => {
    if (i) out.push([point[0], points[i - 1]![1]])
    out.push(point)
  })
  return out
}

/** The mean of a field's known values (HAK-485). */
function meanOf(items: Record<string, unknown>[], field: string) {
  const values = items.map(item => num(read(item, field))).filter((v): v is number => v !== undefined)
  return values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : undefined
}
function statOf(items: Record<string, unknown>[], field: string, stat: 'min' | 'max' | 'latest', xField?: string) {
  let best: { item: Record<string, unknown>; value: number } | undefined
  for (const item of items) {
    const value = num(read(item, field))
    if (value === undefined) continue
    if (!best || stat === 'latest' || (stat === 'max' ? value > best.value : value < best.value)) best = { item, value }
  }
  return best && { ...best, t: xField ? time(read(best.item, xField)) : undefined }
}

/**
 * Geometry for every mark in paint order. `now` is the host's server-derived time: an open interval ends at
 * min(asOf, now, window end), and the current bar is the partial bucket or the one containing now.
 */
export function chartGeometry(chart: WidgetDrawnChart, sources: Record<string, ChartSourceData>, plot: Plot, now: number): ChartGeometry {
  const { width: W, height: H, head = 0, foot = 0 } = plot
  const shapes: ChartShape[] = []
  let clipped = 0

  // The shared time domain is the requested window; every series bound to it asked for the same one.
  const windowed = Object.values(sources).find(source => source.report)?.report
  const domain = timeDomain(chart, sources)
  const [start, end] = domain ?? [0, 1]
  const x = timeScale(start, end, W)
  const xAt = (item: Record<string, unknown>, field: string) => { const t = time(read(item, field)); return t === undefined ? undefined : x(t) }

  // The y domain covers every series and rule on it, so overlaid series are comparable.
  let yScale: ((v: number) => number) | undefined
  let yInfo: ChartGeometry['y']
  if (chart.scales.y?.kind === 'linear') {
    const values: number[] = []
    for (const mark of chart.marks) {
      if ('y' in mark && 'source' in mark && mark.type !== 'rect') for (const item of sources[mark.source]?.items ?? []) {
        const v = num(read(item, mark.y)); if (v !== undefined) values.push(v)
      }
      if (mark.type === 'bar' && mark.y2 !== undefined) for (const item of sources[mark.source]?.items ?? []) {
        const v = num(read(item, mark.y2)); if (v !== undefined) values.push(v)
      }
      if (mark.type === 'bar' && mark.y2 === undefined && mark.baseline !== 'plotMin') values.push(mark.baseline ?? 0)
      if (mark.type === 'bar' && typeof mark.track === 'object' && Number.isFinite(mark.track.cut)) values.push(mark.track.cut)
      if (mark.type === 'area' && typeof mark.baseline === 'number') values.push(mark.baseline)
      if (mark.type === 'rule' && typeof mark.value === 'number' && !Array.isArray(chart.scales.y.domain)) values.push(mark.value)
    }
    yInfo = linearDomain(chart.scales.y, values)
    const scale = linearScale(yInfo.domain, H - head - foot)
    yScale = v => head + scale(v)
  }
  const [low, high] = yInfo?.domain ?? [0, 1]
  const inDomain = (v: number) => {
    if (v < low || v > high) { clipped++; return Math.min(high, Math.max(low, v)) }
    return v
  }
  const y = (v: number) => yScale!(inDomain(v))

  // A category scale (HAK-484): one band per distinct value, in the order the bars' items first name them.
  const category = chart.scales.x?.kind === 'category' ? chart.scales.x : undefined
  const names: string[] = []
  if (category) for (const mark of chart.marks) if (mark.type === 'bar') for (const item of sources[mark.source]?.items ?? []) {
    const name = categoryOf(read(item, mark.x))
    if (name !== undefined && !names.includes(name)) names.push(name)
  }
  const band = (name: string) => { const i = names.indexOf(name); return i < 0 ? undefined : [W * i / names.length, W * (i + 1) / names.length] as const }
  let currentAt: ChartGeometry['current']
  let buckets: ChartGeometry['buckets']
  if (category && names.length) currentAt = { at: W * (names.length - 0.5) / names.length, text: names.at(-1)! }

  // Unknown time is shaded only when one report owns the time axis: with several series, one series' outage is not the
  // others', so their own line breaks and the description carry it instead.
  const reports = Object.values(sources).filter(source => source.report)
  const unknown = chart.scales.x?.kind === 'time' && reports.length === 1 && windowed
    ? windowed.gaps.map(gap => [x(Math.max(historyTime(gap.start)!, start)), x(Math.min(historyTime(gap.end)!, end))] as const).filter(([a, b]) => b > a) : []
  for (const [from, to] of unknown) shapes.push({ kind: 'unknown', mark: -1, x: from, width: to - from })

  chart.marks.forEach((mark: WidgetDrawnMark, index) => {
    switch (mark.type) {
      case 'line': case 'area': case 'point': {
        const source = sources[mark.source]
        if (!source || !yScale) return
        const value = (item: Record<string, unknown>) => num(read(item, mark.y))
        let last: Point | undefined, nowAt: Point | undefined
        const current = domain && now >= start && now <= end ? x(now) : undefined
        for (const run of runs(source, item => xAt(item, mark.x), value, mark.x)) {
          const points = run.map(({ t, v }) => [x(t), y(v)] as Point)
          if (mark.type === 'point' || points.length === 1) {
            last = points.at(-1)
            // A lone sample has no extent: it is a dot, and an area of one point draws nothing.
            if (mark.type !== 'area') for (const at of points) shapes.push({ kind: 'dot', mark: index, at, radius: mark.type === 'point' ? mark.radius ?? 2 : (mark.stroke ?? 2) * 1.25, paint: mark.paint })
            continue
          }
          const drawn = mark.curve === 'stepAfter' ? stepped(points) : points
          last = points.at(-1)
          const trace = mark.curve === 'monotone' ? monotonePath(drawn) : pathOf(drawn)
          if (mark.type === 'line' && mark.nowDot && current !== undefined) nowAt ??= pointAt(drawn, current, mark.curve === 'monotone')
          if (mark.type === 'line') shapes.push({ kind: 'path', mark: index, d: trace, paint: mark.paint, fill: false, stroke: mark.stroke ?? 2, pattern: mark.pattern ?? 'solid',
            ...(mark.past && domain && now > start ? { faintTo: x(Math.min(now, end)) } : {}) })
          else {
            const base = mark.baseline === undefined || mark.baseline === 'plotMin' || mark.baseline <= low ? H : y(mark.baseline)
            const close = ' L' + fixed(drawn.at(-1)![0]) + ' ' + fixed(base) + ' L' + fixed(drawn[0]![0]) + ' ' + fixed(base) + ' Z'
            shapes.push({ kind: 'path', mark: index, d: trace + close, paint: mark.paint, fill: true })
          }
        }
        if (nowAt) shapes.push({ kind: 'nowDot', mark: index, at: nowAt, paint: mark.paint })
        if (mark.type === 'line' && mark.endDot && last) shapes.push({ kind: 'endDot', mark: index, at: last, paint: mark.paint })
        return
      }
      case 'bar': {
        const source = sources[mark.source]
        if (!source || !yScale) return
        // `plotMin` (P-HAK-18): stems rise from the foot of a fitted plot, so a level such as CO₂ needs no zero.
        const baseline = mark.baseline === 'plotMin' ? low : mark.baseline ?? 0
        const base = y(baseline)
        const items = source.items
        // Each item's slot: its bucket on a time scale, its band on a category scale.
        const slots: { left: number; right: number; item: Record<string, unknown>; i: number; from?: number; to?: number }[] = []
        items.forEach((item, i) => {
          if (category) {
            const name = categoryOf(read(item, mark.x)), edges = name === undefined ? undefined : band(name)
            if (edges) slots.push({ left: edges[0], right: edges[1], item, i })
            return
          }
          const from = time(read(item, mark.x)), to = mark.x2 === undefined ? undefined : time(read(item, mark.x2))
          if (from === undefined || to === undefined) return
          slots.push({ left: x(Math.max(from, start)), right: x(Math.min(to, end)), item, i, from, to })
        })
        const width = (slot: { left: number; right: number }) => {
          const room = Math.max(0, slot.right - slot.left)
          if (typeof mark.width === 'number') return Math.min(room, mark.width)
          return room * (mark.width?.ratio ?? (category ? 0.6 : 1))
        }
        const radius = (w: number) => mark.cornerRadius === 'capsule' ? w / 2 : mark.cornerRadius
        const cutValue = typeof mark.track === 'object' ? mark.track.cut : undefined
        const cutAt = cutValue !== undefined && Number.isFinite(cutValue) && cutValue >= low && cutValue <= high ? yScale(cutValue) : undefined
        const ownBuckets = !category && !buckets
        if (!category && !buckets) buckets = slots.map(slot => ({ at: (slot.left + slot.right) / 2, t: slot.from!, span: slot.to! - slot.from! }))
        slots.forEach((slot, n) => {
          const { item, i, from, to } = slot
          if (mark.dividers && n) shapes.push({ kind: 'divider', mark: index, x: (slots[n - 1]!.right + slot.left) / 2 })
          const w = width(slot), left = (slot.left + slot.right) / 2 - w / 2
          if (mark.track) shapes.push({ kind: 'track', mark: index, x: left, y: 0, width: w, height: H, ...(radius(w) ? { radius: radius(w) } : {}) })
          const v = num(read(item, mark.y)), v2 = mark.y2 === undefined ? undefined : num(read(item, mark.y2))
          if (v === undefined || (mark.y2 !== undefined && v2 === undefined)) { // Unknown leaves a gap.
            if (cutAt !== undefined) shapes.push({ kind: 'cut', mark: index, x: left, y: cutAt, width: w })
            return
          }
          const partial = item.partial === true
          const last = i === items.length - 1
          // The last bucket is current when partial, when it holds now, or when it reaches the end of a window that ends now.
          const current = category ? last : last && (partial || (from! <= now && (now < to! || to! >= end)))
          if (current && !category) currentAt = { at: (slot.left + slot.right) / 2, t: from!, span: to! - from! }
          let top: number, bottom: number
          if (v2 !== undefined) {
            top = y(Math.max(v, v2)); bottom = y(Math.min(v, v2))
          } else {
            // A non-zero bucket never vanishes: at least 1 px, and the current bucket at least 2 px so "now" stays visible.
            const least = v === baseline ? 0 : current ? 2 : 1
            const end = Math.abs(y(v) - base) >= least ? y(v) : base + (v > baseline ? -least : least)
            top = Math.min(end, base); bottom = Math.max(end, base)
          }
          // A capsule is never shorter than it is wide, so a small value is still a round dot: it grows away from its base.
          if (mark.cornerRadius === 'capsule' && bottom - top < w && (v !== baseline || v2 !== undefined)) {
            if (v2 !== undefined) { const middle = (top + bottom) / 2; top = middle - w / 2; bottom = middle + w / 2 }
            else if (v >= baseline) top = bottom - w
            else bottom = top + w
            if (top < 0) { bottom -= top; top = 0 }
            if (bottom > H) { top -= bottom - H; bottom = H }
          }
          const emphasis = mark.emphasis
          const muted = emphasis === undefined ? false : emphasis === 'current' ? !current : Math.max(v, v2 ?? -Infinity) < emphasis.atLeast
          const r = radius(w)
          shapes.push({ kind: 'rect', mark: index, x: left, y: top, width: w, height: bottom - top, paint: mark.paint,
            ...(current ? { current } : {}), ...(partial ? { partial } : {}), ...(muted ? { muted } : {}), ...(r ? { radius: r } : {}),
            ...(mark.squareBase && v2 === undefined ? { base: v >= baseline ? 'bottom' as const : 'top' as const } : {}) })
          if (cutAt !== undefined) shapes.push({ kind: 'cut', mark: index, x: left, y: cutAt, width: w })
          const dot = current && mark.currentDot !== undefined ? num(read(item, mark.currentDot)) : undefined
          if (dot !== undefined) shapes.push({ kind: 'currentDot', mark: index, at: [left + w / 2, Math.min(bottom, Math.max(top, y(dot)))], paint: mark.paint })
        })
        // Buckets still to come in the window (HAK-485): a faint dot at the baseline in each, as many as the report may carry.
        const window = source.report
        if (mark.future && window && !category) {
          const lastEnd = Math.max(...slots.map(slot => slot.to ?? -Infinity))
          const step = stepOf[window.resolution] ?? (slots.length ? (slots.at(-1)!.to! - slots.at(-1)!.from!) : 0)
          let count = 0
          for (let t = lastEnd; step > 0 && Number.isFinite(t) && t < end && count < window.maxItems; t += step, count++) {
            const w = width({ left: x(t), right: x(Math.min(t + step, end)) })
            shapes.push({ kind: 'dot', mark: index, at: [x(t) + (x(Math.min(t + step, end)) - x(t)) / 2, base - Math.min(2, w / 2)], radius: Math.min(1.6, Math.max(0.8, w / 4)), paint: 'secondary', faint: true })
            // Days still to come keep their place on the axis too, so a month reads 1, 8, 15, 22, 29 (HAK-488).
            if (ownBuckets) buckets!.push({ at: x(t) + (x(Math.min(t + step, end)) - x(t)) / 2, t, span: step })
          }
        }
        return
      }
      case 'interval': {
        const source = sources[mark.source]
        if (!source) return
        const asOf = source.report ? historyTime(source.report.asOf)! : end
        // The lane covers known time only: it runs to the cutoff and leaves unknown spans to their hatching.
        // Rounded lanes and spans (P-HAK-18): a capsule is never narrower than it is tall.
        const radius = mark.cornerRadius === 'capsule' ? H / 2 : mark.cornerRadius ?? 0
        const round = radius ? { radius: Math.min(radius, H / 2) } : {}
        let cursor = 0
        for (const [from, to] of [...unknown, [x(Math.min(asOf, now, end)), Infinity] as const]) {
          const stop = Math.min(from, x(Math.min(asOf, now, end)))
          if (stop > cursor) shapes.push({ kind: 'track', mark: index, x: cursor, width: stop - cursor, height: H, ...round })
          cursor = Math.max(cursor, to)
        }
        for (const item of source.items) {
          if (mark.where && read(item, mark.where.field) !== mark.where.equals) continue
          const from = time(read(item, mark.x))
          const rawEnd = read(item, mark.x2)
          const open = rawEnd === null && mark.openEnd === 'asOf'
          const to = open ? Math.min(asOf, now, end) : time(rawEnd)
          if (from === undefined || to === undefined || to <= from) continue
          let left = x(Math.max(from, start)), right = x(Math.min(to, end))
          // Short spans keep their true width; the description, not the drawing, carries their count. A capsule span is
          // at least as wide as it is tall, centred on its true span and kept inside the plot.
          if (mark.cornerRadius === 'capsule' && right - left < H) {
            const middle = (left + right) / 2
            left = Math.min(Math.max(0, middle - H / 2), Math.max(0, W - H)); right = left + Math.min(H, W)
          }
          // With emphasis, only the ongoing span carries the full paint; earlier spans take its muted mix.
          const muted = mark.emphasis === 'current' && !open
          shapes.push({ kind: 'rect', mark: index, x: left, y: 0, width: Math.max(0, right - left), height: H, paint: mark.paint,
            ...(open ? { openEnd: true } : {}), ...(muted ? { muted } : {}), ...round })
        }
        return
      }
      case 'rect': {
        const source = sources[mark.source]
        const { x: bx, y: by, color } = chart.scales
        if (!source || bx?.kind !== 'band' || by?.kind !== 'band' || color?.kind !== 'steps') return
        // Cells are square: one whole-pixel pitch from the tighter axis, the grid centred in the plot on whole pixels.
        // Dots (P-HAK-18) take each axis's own pitch, so a 24 × 7 week fills its plot.
        const dots = mark.shape === 'dot'
        const fitted = Math.min(W / bx.count, H / by.count)
        const square = fitted >= 2 ? Math.floor(fitted) : fitted
        const [px, py] = dots ? [W / bx.count, H / by.count] : [square, square]
        const ox = dots ? 0 : Math.round((W - px * bx.count) / 2), oy = dots ? 0 : Math.round((H - py * by.count) / 2)
        // A zone the host can't read (a broken report) folds on UTC rather than failing the chart.
        const zone = knownZone(source.report?.zone)
        // A folded band reads an instant on the household's clock: its hour of the day, or its weekday from Monday.
        const cell = (scale: typeof bx, field: string) => {
          if (!scale.of) return num(read(item, field))
          const t = time(read(item, field))
          if (t === undefined) return undefined
          const at = local(t, zone)
          return scale.of === 'hour' ? Math.floor(at.minutes / 60) : (at.weekday + 6) % 7
        }
        let item: Record<string, unknown> = {}
        const values = source.items.map(entry => num(read(entry, mark.color))).filter((v): v is number => v !== undefined)
        // Shares of the largest value (of: 'max'): levels relative to the data drawn.
        const largest = values.length ? Math.max(...values) : 0
        const thresholds = color.of === 'max' ? color.thresholds.map(share => largest > 0 ? share * largest : Infinity) : color.thresholds
        for (const entry of source.items) {
          item = entry
          const column = cell(bx, mark.x), row = cell(by, mark.y), value = num(read(item, mark.color))
          if (column === undefined || row === undefined || value === undefined) continue
          if (!Number.isInteger(column) || !Number.isInteger(row) || column < 0 || row < 0 || column >= bx.count || row >= by.count) { clipped++; continue }
          const bin = thresholds.filter(threshold => value >= threshold).length
          if (dots) {
            // The lowest step is a faint pin; each step up is a larger, stronger dot, never wider than its cell.
            const steps = thresholds.length, share = bin / steps, room = Math.max(1, Math.min(px, py) / 2 - 0.5)
            const radius = bin === 0 ? Math.min(1.3, room) : Math.min(room, 1.6 + share * (room - 1.6))
            shapes.push({ kind: 'dot', mark: index, at: [ox + (column + 0.5) * px, oy + (row + 0.5) * py], radius, paint: color.paints[bin]!,
              ...(bin === 0 ? { faint: true } : { strength: 0.35 + 0.65 * share }) })
          } else shapes.push({ kind: 'rect', mark: index, x: ox + column * px, y: oy + row * py, width: px, height: py, paint: color.paints[bin]! })
        }
        return
      }
      case 'rule': {
        if (!yScale) return
        const stat = isChartStat(mark.value) ? mark.value : undefined
        const items = stat ? sources[stat.source]?.items ?? [] : []
        const value = !stat ? mark.value as number : stat.stat === 'mean' ? meanOf(items, stat.field) : statOf(items, stat.field, stat.stat)?.value
        if (value === undefined || !Number.isFinite(value)) return
        // A threshold outside a fixed domain is never hidden: it sits on the edge with an off-scale cue.
        const offScale = value > high ? 'above' : value < low ? 'below' : undefined
        shapes.push({ kind: 'rule', mark: index, y: yScale(Math.min(high, Math.max(low, value))), value, paint: mark.paint,
          ...(mark.label ? { label: mark.label } : {}), ...(mark.labelAlign ? { labelAlign: mark.labelAlign } : {}), ...(offScale ? { offScale } : {}) })
        return
      }
      case 'parts': {
        const source = sources[mark.source]
        if (!source) return
        // Parts of a whole (HAK-486): known, positive values in list order. Each keeps its item's entry colour.
        const parts = source.items.map((item, i) => ({ item, i, v: num(read(item, mark.value)) }))
          .filter((part): part is { item: Record<string, unknown>; i: number; v: number } => part.v !== undefined && part.v > 0)
        const total = Number(parts.reduce((sum, part) => sum + part.v, 0).toPrecision(12))
        const toned = (part: typeof parts[number]) => mark.paint !== 'entry' ? {} : {
          index: part.i, ...(typeof (part.item.entry as { color?: unknown } | undefined)?.color === 'string' ? { tone: (part.item.entry as { color: string }).color } : {}) }
        const gap = mark.gap ?? 4
        if (mark.shape === 'bar') {
          const thickness = Math.min(H, mark.thickness ?? 12), top = (H - thickness) / 2
          const room = Math.max(0, W - gap * (parts.length - 1))
          let left = 0
          for (const part of parts) {
            const width = room * part.v / total
            shapes.push({ kind: 'rect', mark: index, x: left, y: top, width, height: thickness, radius: thickness / 2, paint: mark.paint, ...toned(part) })
            left += width + gap
          }
          return
        }
        const stroke = Math.min(mark.thickness ?? 11, Math.min(W, H) / 4)
        const radius = Math.max(0, (Math.min(W, H) - stroke) / 2), center: Point = [W / 2, H / 2]
        if (radius > 0) {
          // Round caps reach half the stroke past each end, so each part is shortened by its caps and half a gap at both ends:
          // the gaps read even whatever the part sizes. A lone part is the whole ring.
          const degrees = (pixels: number) => pixels / radius * 180 / Math.PI
          const cap = degrees(stroke / 2), half = degrees(gap) / 2
          let angle = 0
          for (const part of parts) {
            const sweep = 360 * part.v / total
            const from = parts.length === 1 ? 0 : angle + cap + half
            const to = parts.length === 1 ? 360 : Math.max(from + 0.01, angle + sweep - cap - half)
            shapes.push({ kind: 'arc', mark: index, center, radius, start: from, end: to, stroke, paint: mark.paint, ...toned(part) })
            angle += sweep
          }
        }
        // Without a unit of its own the total takes the parts' unit when they share one, such as a list's kW (HAK-490).
        const units = new Set(parts.map(part => part.item.unit))
        const shared = units.size === 1 && typeof [...units][0] === 'string' ? [...units][0] as string : undefined
        const unit = mark.center?.unit ?? shared
        if (mark.center) shapes.push({ kind: 'total', mark: index, at: center, radius, value: total, ...(unit ? { unit } : {}) })
        return
      }
      case 'now': {
        if (domain && now >= start && now <= end) shapes.push({ kind: 'now', mark: index, x: x(now), to: H - foot, paint: mark.paint })
        return
      }
      case 'label': {
        const source = sources[mark.source]
        const xField = chart.marks.find((other): other is Extract<WidgetDrawnMark, { x: string }> => 'x' in other && 'source' in other && other.source === mark.source)?.x
        const best = source && statOf(source.items, mark.field, mark.stat, xField)
        if (!best || !yScale || best.t === undefined) return
        shapes.push({ kind: 'label', mark: index, at: [x(best.t), y(best.value)], text: best.value, paint: mark.paint ?? 'primary',
          ...(mark.unit ? { unit: mark.unit } : {}), ...(mark.digits === undefined ? {} : { digits: mark.digits }) })
        return
      }
    }
  })
  const empty = !Object.values(sources).some(source => source.items.length)
  // Without a current bucket, the current moment on a time scale is now, while it lies in the window.
  if (!currentAt && domain && now >= start && now <= end) currentAt = { at: x(now), t: now }
  const categories = category ? names.map((text, i) => ({ at: W * (i + 0.5) / names.length, text })) : undefined
  // The time window is reported so motion can tell a rescale or a sliding window from changed readings.
  return { shapes, ...(yInfo ? { y: yInfo } : {}), ...(domain ? { x: { domain } } : {}), clipped, empty,
    ...(currentAt ? { current: currentAt } : {}), ...(categories ? { categories } : {}), ...(buckets ? { buckets } : {}) }
}

// ---- Drawing helpers (HAK-484, HAK-486) ----
/**
 * A past period's paint (HAK-484): the hue mixed toward grey on dark and toward the light surface on light, so it reads
 * as the same metric, quieter. Plain opacity would turn an orange brown on a dark tile.
 */
export const mutedPaint = (color: string, theme: 'light' | 'dark' = 'dark') =>
  theme === 'light' ? `color-mix(in srgb, ${color} 32%, #e9e9e6)` : `color-mix(in srgb, ${color} 24%, #55585f)`
/** A bar's track (HAK-484, HAK-488): a neutral, faint column, whatever the key colour, as on the round 3 board. */
export const barTrackPaint = (theme: 'light' | 'dark' = 'dark') => theme === 'light' ? 'rgba(16, 18, 20, 0.07)' : 'rgba(255, 255, 255, 0.08)'
/**
 * A rect path with corner radius `r`, square on its `base` side. A capsule passes half its width.
 */
export function roundedRect(x: number, y: number, w: number, h: number, r: number, base?: 'top' | 'bottom') {
  const k = Math.max(0, Math.min(r, w / 2, base ? h : h / 2))
  const f = (n: number) => Math.round(n * 100) / 100
  const top = base === 'top' ? 0 : k, bottom = base === 'bottom' ? 0 : k
  return `M${f(x + top)} ${f(y)}H${f(x + w - top)}${top ? `A${f(top)} ${f(top)} 0 0 1 ${f(x + w)} ${f(y + top)}` : ''}V${f(y + h - bottom)}` +
    `${bottom ? `A${f(bottom)} ${f(bottom)} 0 0 1 ${f(x + w - bottom)} ${f(y + h)}` : ''}H${f(x + bottom)}${bottom ? `A${f(bottom)} ${f(bottom)} 0 0 1 ${f(x)} ${f(y + h - bottom)}` : ''}` +
    `V${f(y + top)}${top ? `A${f(top)} ${f(top)} 0 0 1 ${f(x + top)} ${f(y)}` : ''}Z`
}
/** An arc between two angles in degrees clockwise from twelve o'clock; a whole turn is two half arcs. */
export function arcPath([cx, cy]: [number, number], r: number, start: number, end: number) {
  const f = (n: number) => Math.round(n * 100) / 100
  const at = (a: number) => [cx + r * Math.sin(a * Math.PI / 180), cy - r * Math.cos(a * Math.PI / 180)] as const
  if (end - start >= 359.99) {
    const [x0, y0] = at(0), [x1, y1] = at(180)
    return `M${f(x0)} ${f(y0)}A${f(r)} ${f(r)} 0 1 1 ${f(x1)} ${f(y1)}A${f(r)} ${f(r)} 0 1 1 ${f(x0)} ${f(y0)}`
  }
  const [x0, y0] = at(start), [x1, y1] = at(end)
  return `M${f(x0)} ${f(y0)}A${f(r)} ${f(r)} 0 ${end - start > 180 ? 1 : 0} 1 ${f(x1)} ${f(y1)}`
}

/**
 * How far line and dot ink reaches past its points. A line at the plot's highest or lowest value is centred on the plot
 * edge, so the plot clip opens by this much above and below to keep its full stroke. One pixel more covers a clip the
 * browser snaps to whole pixels at a fractional zoom.
 */
export function inkReach(shapes: ChartShape[]): number {
  const reach = Math.max(0, ...shapes.map(shape => shape.kind === 'path' && !shape.fill ? (shape.stroke ?? 2) / 2
    : shape.kind === 'dot' ? shape.radius : shape.kind === 'label' ? 2.5 : shape.kind === 'rule' ? 0.5 : 0))
  return reach && reach + 1
}

/** How far a dot at the plot's first or last moment reaches past its side. A line starts flush with the plot instead. */
export function dotReach(shapes: ChartShape[]): number {
  const reach = Math.max(0, ...shapes.map(shape => shape.kind === 'dot' ? shape.radius : shape.kind === 'label' ? 2.5 : 0))
  return reach && reach + 1
}

/**
 * Room under the minimum when the plot's foot is the tile's bottom edge (HAK-831). A fitted scale leaves its own, but a
 * line resting on a fixed, zero or unpadded minimum would be cut by the tile. Bars still stand on the edge.
 */
export function footRoom(chart: WidgetDrawnChart, halo: number): number {
  const y = chart.scales.y, lines = chart.marks.filter(mark => mark.type === 'line' || mark.type === 'point')
  if (y?.kind !== 'linear' || !lines.length || chart.marks.some(mark => mark.type === 'bar')) return 0
  if (y.domain === 'fit' && y.padding !== 'none') return 0
  // Two pixels more than the ink reaches, so it also clears the tile's rim.
  return 2 + Math.max(...lines.map(mark => mark.type === 'point' ? mark.radius ?? 2 : mark.endDot ? halo : (mark.stroke ?? 2) / 2))
}
