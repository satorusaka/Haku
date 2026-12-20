// Chart scales and geometry (HAK-229, Widget Framework doc 17). Pure arithmetic: given a chart, its checked reports and
// a plot size, return plain shapes in plot pixels. No React, no DOM, no measurement. Axes and labels are HAK-230.
import { historyTime, type HistoryReport, type V3Chart, type V3ChartLinear, type V3ChartMark } from '@haku/contracts/v3'

export type Plot = { width: number; height: number }
/** `label`: the legend's name for a source drawn per list entry (HAK-481), its entry's name. */
export type ChartSourceData = { items: Record<string, unknown>[]; report?: HistoryReport; label?: string }
export type Point = [number, number]
export type ChartShape =
  | { kind: 'path'; mark: number; d: string; paint: string; fill: boolean; stroke?: number; pattern?: 'solid' | 'dash' | 'dot' }
  | { kind: 'dot'; mark: number; at: Point; radius: number; paint: string }
  | { kind: 'rect'; mark: number; x: number; y: number; width: number; height: number; paint: string; current?: boolean; partial?: boolean; openEnd?: boolean; opacity?: number }
  | { kind: 'rule'; mark: number; y: number; paint: string; label?: string; offScale?: 'above' | 'below' }
  | { kind: 'label'; mark: number; at: Point; text: number; paint: string }
  /** Time the report could not observe: drawn behind the marks so a blank never reads as a known value. */
  | { kind: 'unknown'; mark: -1; x: number; width: number }
  /** The full lane under a state timeline, so known closed time differs from unknown time. */
  | { kind: 'track'; mark: number; x: number; width: number; height: number }
export type ChartGeometry = { shapes: ChartShape[]; y?: { domain: [number, number]; step?: number }; x?: { domain: [number, number] }; clipped: number; empty: boolean }

// ---- Scales ----
/** x = W × (t − start) / (end − start), on instants, never on item index. */
export const timeScale = (start: number, end: number, width: number) => (t: number) => width * (t - start) / (end - start)
/** y = H × (max − v) / (max − min): larger values sit higher. */
export const linearScale = ([min, max]: [number, number], height: number) => (v: number) => height * (max - v) / (max - min)
/** Band edges are shared and snapped to whole pixels, so neighbouring cells never overlap or leave hairlines. */
export const bandEdge = (index: number, count: number, size: number) => Math.round(size * index / count)

/** The plot size and the domains its pixels map from: time on x when the chart is windowed, values on y. */
export type ChartView = { width: number; height: number; x?: [number, number]; y?: [number, number] }

/**
 * The move that carries a path drawn in the old view to the new one, as CSS transform lists, or undefined when the axes
 * did not move. Pixel x = W·(t − start)/(end − start) and y = H·(max − v)/(max − min), so a change of domain maps old
 * pixels to new ones by p′ = a·p + b on each axis. The old path travels by `translate(b) scale(a)`; the new path starts
 * at the inverse, `translate(−b/a) scale(1/a)`. Both lists interpolate linearly per function, so a reading on both
 * paths sits at the same point at every moment of the move.
 */
export function rescale(from: ChartView | undefined, to: ChartView): { from: string; to: string } | undefined {
  if (!from || from.width !== to.width || from.height !== to.height) return undefined
  const axis = (a?: [number, number], b?: [number, number]) => a && b && b[1] !== b[0] ? { scale: (a[1] - a[0]) / (b[1] - b[0]), shift: a[0] - b[0], span: b[1] - b[0] } : undefined
  const x = axis(from.x, to.x), y = axis(from.y, to.y)
  const ax = x?.scale ?? 1, bx = x ? to.width * x.shift / x.span : 0
  // y counts down from the maximum, so it shifts by the change in maximum.
  const ay = y?.scale ?? 1, by = y && from.y && to.y ? to.height * (to.y[1] - from.y[1]) / y.span : 0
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
export function linearDomain(scale: V3ChartLinear, values: number[], intervals = 4): { domain: [number, number]; step?: number } {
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
export function timeDomain(chart: V3Chart, sources: Record<string, ChartSourceData>): [number, number] | undefined {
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
  let out = 'M' + fixed(p[0]![0]) + ' ' + fixed(p[0]![1])
  for (let i = 0; i < n - 1; i++) {
    const [x0, y0] = p[i]!, [x1, y1] = p[i + 1]!, h = (x1 - x0) / 3
    out += ' C' + fixed(x0 + h) + ' ' + fixed(y0 + m[i]! * h) + ' ' + fixed(x1 - h) + ' ' + fixed(y1 - m[i + 1]! * h) + ' ' + fixed(x1) + ' ' + fixed(y1)
  }
  return out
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
export function chartGeometry(chart: V3Chart, sources: Record<string, ChartSourceData>, plot: Plot, now: number): ChartGeometry {
  const { width: W, height: H } = plot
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
      if (mark.type === 'bar' || (mark.type === 'area' && typeof mark.baseline === 'number')) values.push(mark.type === 'bar' ? mark.baseline : mark.baseline as number)
      if (mark.type === 'rule' && typeof mark.value === 'number' && !Array.isArray(chart.scales.y.domain)) values.push(mark.value)
    }
    yInfo = linearDomain(chart.scales.y, values)
    yScale = linearScale(yInfo.domain, H)
  }
  const [low, high] = yInfo?.domain ?? [0, 1]
  const inDomain = (v: number) => {
    if (v < low || v > high) { clipped++; return Math.min(high, Math.max(low, v)) }
    return v
  }
  const y = (v: number) => yScale!(inDomain(v))

  // Unknown time is shaded only when one report owns the time axis: with several series, one series' outage is not the
  // others', so their own line breaks and the description carry it instead.
  const reports = Object.values(sources).filter(source => source.report)
  const unknown = chart.scales.x?.kind === 'time' && reports.length === 1 && windowed
    ? windowed.gaps.map(gap => [x(Math.max(historyTime(gap.start)!, start)), x(Math.min(historyTime(gap.end)!, end))] as const).filter(([a, b]) => b > a) : []
  for (const [from, to] of unknown) shapes.push({ kind: 'unknown', mark: -1, x: from, width: to - from })

  chart.marks.forEach((mark: V3ChartMark, index) => {
    switch (mark.type) {
      case 'line': case 'area': case 'point': {
        const source = sources[mark.source]
        if (!source || !yScale) return
        const value = (item: Record<string, unknown>) => num(read(item, mark.y))
        for (const run of runs(source, item => xAt(item, mark.x), value, mark.x)) {
          const points = run.map(({ t, v }) => [x(t), y(v)] as Point)
          if (mark.type === 'point' || points.length === 1) {
            // A lone sample has no extent: it is a dot, and an area of one point draws nothing.
            if (mark.type !== 'area') for (const at of points) shapes.push({ kind: 'dot', mark: index, at, radius: mark.type === 'point' ? mark.radius ?? 2 : (mark.stroke ?? 2) * 1.25, paint: mark.paint })
            continue
          }
          const drawn = mark.curve === 'stepAfter' ? stepped(points) : points
          const trace = mark.curve === 'monotone' ? monotonePath(drawn) : pathOf(drawn)
          if (mark.type === 'line') shapes.push({ kind: 'path', mark: index, d: trace, paint: mark.paint, fill: false, stroke: mark.stroke ?? 2, pattern: mark.pattern ?? 'solid' })
          else {
            const base = mark.baseline === undefined || mark.baseline === 'plotMin' ? H : y(mark.baseline)
            const close = ' L' + fixed(drawn.at(-1)![0]) + ' ' + fixed(base) + ' L' + fixed(drawn[0]![0]) + ' ' + fixed(base) + ' Z'
            shapes.push({ kind: 'path', mark: index, d: trace + close, paint: mark.paint, fill: true })
          }
        }
        return
      }
      case 'bar': {
        const source = sources[mark.source]
        if (!source || !yScale) return
        const base = y(mark.baseline)
        const items = source.items
        items.forEach((item, i) => {
          const from = time(read(item, mark.x)), to = time(read(item, mark.x2)), v = num(read(item, mark.y))
          if (from === undefined || to === undefined || v === undefined) return // Unknown leaves a gap.
          const left = x(Math.max(from, start)), right = x(Math.min(to, end))
          const partial = item.partial === true
          const current = !!mark.currentPaint && (partial || (from <= now && now < to)) && i === items.length - 1
          // A non-zero bucket never vanishes: at least 1 px, and the current bucket at least 2 px so "now" stays visible.
          const least = v === mark.baseline ? 0 : current ? 2 : 1
          const top = Math.abs(y(v) - base) >= least ? y(v) : base + (v > mark.baseline ? -least : least)
          shapes.push({ kind: 'rect', mark: index, x: left, y: Math.min(top, base), width: Math.max(0, right - left), height: Math.abs(base - top),
            paint: current ? mark.currentPaint! : mark.paint, ...(current ? { current } : {}), ...(partial ? { partial } : {}),
            ...(!current && mark.opacity !== undefined ? { opacity: mark.opacity } : {}) })
        })
        return
      }
      case 'interval': {
        const source = sources[mark.source]
        if (!source) return
        const asOf = source.report ? historyTime(source.report.asOf)! : end
        // The lane covers known time only: it runs to the cutoff and leaves unknown spans to their hatching.
        let cursor = 0
        for (const [from, to] of [...unknown, [x(Math.min(asOf, now, end)), Infinity] as const]) {
          const stop = Math.min(from, x(Math.min(asOf, now, end)))
          if (stop > cursor) shapes.push({ kind: 'track', mark: index, x: cursor, width: stop - cursor, height: H })
          cursor = Math.max(cursor, to)
        }
        for (const item of source.items) {
          if (mark.where && read(item, mark.where.field) !== mark.where.equals) continue
          const from = time(read(item, mark.x))
          const rawEnd = read(item, mark.x2)
          const open = rawEnd === null && mark.openEnd === 'asOf'
          const to = open ? Math.min(asOf, now, end) : time(rawEnd)
          if (from === undefined || to === undefined || to <= from) continue
          const left = x(Math.max(from, start)), right = x(Math.min(to, end))
          // Short spans keep their true width; the description, not the drawing, carries their count.
          shapes.push({ kind: 'rect', mark: index, x: left, y: 0, width: Math.max(0, right - left), height: H, paint: mark.paint, ...(open ? { openEnd: true } : {}) })
        }
        return
      }
      case 'rect': {
        const source = sources[mark.source]
        const { x: bx, y: by, color } = chart.scales
        if (!source || bx?.kind !== 'band' || by?.kind !== 'band' || color?.kind !== 'steps') return
        // Cells are square: one whole-pixel pitch from the tighter axis, the grid centred in the plot on whole pixels.
        const fitted = Math.min(W / bx.count, H / by.count)
        const pitch = fitted >= 2 ? Math.floor(fitted) : fitted
        const ox = Math.round((W - pitch * bx.count) / 2), oy = Math.round((H - pitch * by.count) / 2)
        for (const item of source.items) {
          const column = num(read(item, mark.x)), row = num(read(item, mark.y)), value = num(read(item, mark.color))
          if (column === undefined || row === undefined || value === undefined) continue
          if (!Number.isInteger(column) || !Number.isInteger(row) || column < 0 || row < 0 || column >= bx.count || row >= by.count) { clipped++; continue }
          const bin = color.thresholds.filter(threshold => value >= threshold).length
          shapes.push({ kind: 'rect', mark: index, x: ox + column * pitch, y: oy + row * pitch, width: pitch, height: pitch, paint: color.paints[bin]! })
        }
        return
      }
      case 'rule': {
        if (!yScale) return
        const value = typeof mark.value === 'number' ? mark.value : statOf(sources[mark.value.source]?.items ?? [], mark.value.field, mark.value.stat)?.value
        if (value === undefined) return
        // A threshold outside a fixed domain is never hidden: it sits on the edge with an off-scale cue.
        const offScale = value > high ? 'above' : value < low ? 'below' : undefined
        shapes.push({ kind: 'rule', mark: index, y: yScale(Math.min(high, Math.max(low, value))), paint: mark.paint, ...(mark.label ? { label: mark.label } : {}), ...(offScale ? { offScale } : {}) })
        return
      }
      case 'label': {
        const source = sources[mark.source]
        const xField = chart.marks.find((other): other is Extract<V3ChartMark, { x: string }> => 'x' in other && 'source' in other && other.source === mark.source)?.x
        const best = source && statOf(source.items, mark.field, mark.stat, xField)
        if (!best || !yScale || best.t === undefined) return
        shapes.push({ kind: 'label', mark: index, at: [x(best.t), y(best.value)], text: best.value, paint: mark.paint ?? 'primary' })
        return
      }
    }
  })
  const empty = !Object.values(sources).some(source => source.items.length)
  // The time window is reported so motion can tell a rescale or a sliding window from changed readings.
  return { shapes, ...(yInfo ? { y: yInfo } : {}), ...(domain ? { x: { domain } } : {}), clipped, empty }
}
