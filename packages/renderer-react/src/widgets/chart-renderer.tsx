// Draws a chart leaf (HAK-229). The SVG fills its box; geometry comes from chart-geometry.ts once the box is measured,
// so marks are never placed against a guessed size. Axes, legend and the full description arrive with HAK-230.
import { AngularGradient } from './angular-gradient.tsx'
import { useEffect, useId, useMemo, useState, type ReactNode } from 'react'
import { chartWithSettings, checkHistory, historyCapabilityKind, historyFresh, historyKinds, historyTime, summarizeHistory, type HistoryReport, type WidgetChart, type WidgetDrawnChart } from '@haku/contracts/widgets'
import { arcPath, barTrackPaint, chartGeometry, dotReach, footRoom, inkReach, mutedPaint, roundedRect, timeDomain, type ChartGeometry, type ChartShape, type ChartSourceData } from './chart-geometry.ts'
import { chooseBucketLabels, chooseCategoryLabels, chooseTimeTicks, clockText, chooseValueTicks, describeChart, formatNumber, periodText, ruleText, type Measure, type TextEnv, type TickLabel } from './chart-text.ts'
import type { WidgetResource } from './model.ts'
import { defaultPaints, resolvedPaint, stopOpacity, useLayoutSize } from './scene-renderer.tsx'
import { useChartMotion } from './chart-motion.ts'
import { useMotionHost } from './motion.tsx'
import { entryTone, expandEntries } from './chart-entries.ts'

/** `settings`: the widget's setting values, read where the chart names one (HAK-488). */
type Props = { chart: WidgetChart; settings?: Record<string, unknown>; resources: Record<string, WidgetResource>; now: number; env: TextEnv & { theme?: 'light' | 'dark' }; paints?: Record<string, string>; path?: string; limits?: Record<string, number>
  /** Drawn as a filled block in a loading skeleton (doc 30). */
  redacted?: boolean }
type Resolved = { sources: Record<string, ChartSourceData>; failed?: string; unavailable?: boolean }

const isHistory = (report: Record<string, unknown>) => historyKinds.includes(report.kind as never) && typeof report.window === 'object'

/** Bind each source to its report's list. A malformed history report, or one in another unit, fails this tile only. */
export function chartSources(chart: WidgetDrawnChart, resources: Record<string, WidgetResource>, limits: Record<string, number> = {}): Resolved {
  const sources: Record<string, ChartSourceData> = {}
  for (const [name, { ref }] of Object.entries(chart.sources)) {
    const [alias = '', ...parts] = ref.split('.')
    const resource = resources[alias]
    if (!resource || resource.availability === 'unavailable' || !resource.report) return { sources, unavailable: true }
    let report: HistoryReport | undefined
    let root: Record<string, unknown> = resource.report
    if (isHistory(resource.report)) {
      const checked = checkHistory(resource.report as unknown as HistoryReport)
      if (!checked.report) return { sources, failed: checked.issues[0]?.code ?? 'HISTORY_SHAPE' }
      // A report of another kind than the bound capability promises is not drawn as if it were.
      const promised = historyCapabilityKind[(resource as { capability?: string }).capability as keyof typeof historyCapabilityKind]
      if (promised && checked.report.kind !== promised) return { sources, failed: 'HISTORY_KIND' }
      report = checked.report
      root = report as unknown as Record<string, unknown>
      const unit = chart.scales.y?.kind === 'linear' ? chart.scales.y.unit : undefined
      if (unit && report.unit !== unit) return { sources, failed: 'UNIT_MISMATCH' }
    }
    let list: unknown = root
    for (const part of parts) list = list && typeof list === 'object' ? (list as Record<string, unknown>)[part] : undefined
    if (!Array.isArray(list)) return { sources, failed: 'LIST_REQUIRED' }
    // A report is drawn only within what the widget negotiated, so its declared cost holds; more items fail the tile.
    if (limits[alias] !== undefined && list.length > limits[alias]) return { sources, failed: 'HISTORY_CAP' }
    sources[name] = { items: list.filter(item => item && typeof item === 'object'), ...(report ? { report } : {}) }
  }
  return { sources }
}

/** Names of a folded band's cells: two-digit hours (or 12a, 6p on a 12-hour clock), or narrow weekdays from Monday. */
function foldNames(of: 'hour' | 'weekday', env: TextEnv): string[] {
  if (of === 'hour') return Array.from({ length: 24 }, (_, h) => env.hourCycle === 'h12' ? `${h % 12 || 12}${h < 12 ? 'a' : 'p'}` : String(h).padStart(2, '0'))
  const format = new Intl.DateTimeFormat(env.locale, { weekday: 'narrow', timeZone: 'UTC' })
  return Array.from({ length: 7 }, (_, i) => format.format(Date.UTC(2024, 0, 1 + i))) // 1 January 2024 was a Monday.
}
const totalDecimals = (value: number) => Math.abs(value) >= 100 || Number.isInteger(value) ? 0 : 1
let chartInstances = 0
const dashes = { solid: undefined, dash: '6 4', dot: '0.5 4' } as const
/** The end dot's halo radius: the plot leaves this much room at its right edge. */
const endHalo = 8
const pillPadding = 5
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

let canvas: CanvasRenderingContext2D | null | undefined
/**
 * Text width in the chart's own computed font. Chart text uses tabular figures, which canvas cannot request, so digits
 * are measured as zeros: in these fonts the tabular advance matches the zero. Falls back to an average glyph width
 * where canvas is unavailable.
 */
function measurer(element: Element | null, fontSize: number): Measure {
  if (canvas === undefined) canvas = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d')
  const style = element ? getComputedStyle(element) : undefined
  if (!canvas || !style) return text => text.length * fontSize * 0.6
  const font = `${style.fontWeight} ${fontSize}px ${style.fontFamily}`
  // Chrome text is set in capitals (style.css), so it is measured that way.
  return text => { canvas!.font = font; return canvas!.measureText(text.toUpperCase().replace(/[0-9]/g, '0')).width }
}

type Chrome = {
  /** Room kept above the scale's maximum, and under its minimum (footRoom). */
  head: number; foot: number
  plot: { left: number; top: number; width: number; height: number }
  geometry: ChartGeometry
  xLabels: TickLabel[]; yTicks: { y: number; text: string }[]
  /** Row names of a folded band y axis (P-HAK-18), such as weekday initials: text only, no grid. */
  rowLabels: { y: number; text: string }[]
  /** The filled pill on the current period's or item's x label (HAK-485), at its centre. */
  pill?: { at: number; text: string; width: number }
  legend: { x: number; y: number; text: string; paint: string; pattern?: 'solid' | 'dash' | 'dot' }[]
  overflow: boolean; lineHeight: number; measure: Measure; edges: Edges
}

const labelText = (shape: Extract<ChartShape, { kind: 'label' }>, env: TextEnv) =>
  formatNumber(shape.text, shape.digits ?? Math.min(2, (String(shape.text).split('.')[1] ?? '').length), env) + (shape.unit ?? '')
/** The stretches of the line at now that no label covers. */
function clearOf(line: Extract<ChartShape, { kind: 'now' }>, words: ({ w: number; x: number; y: number } | undefined)[]): [number, number][] {
  let open: [number, number][] = [[0, line.to]]
  for (const word of words) if (word && line.x > word.x - 3 && line.x < word.x + word.w + 3) {
    const from = word.y - 11, to = word.y + 3
    open = open.flatMap(([a, b]): [number, number][] => [[a, Math.min(b, from)], [Math.max(a, to), b]]).filter(([a, b]) => b - a > 5)
  }
  return open
}

/**
 * Reserve legend, then the value axis, then the time axis, and give the plot what is left. Ticks are chosen at the final
 * plot size. Required text (legend, rule labels) that cannot fit marks the tile as overflowing; axes only coarsen.
 */
type Edges = { left: number; right: number; top: number; bottom: number }
const noEdges: Edges = { left: 0, right: 0, top: 0, bottom: 0 }
/** How far the chart reaches past the tile's content inset on each side, when it bleeds (doc 24). Text stays inside. */
function bleedEdges(element: Element | null): Edges {
  const tile = element?.closest('.hw')
  if (!element || !tile) return noEdges
  const box = element.getBoundingClientRect(), outer = tile.getBoundingClientRect(), style = getComputedStyle(tile)
  const scale = outer.width / ((tile as HTMLElement).offsetWidth || outer.width) || 1
  const pad = (side: string) => (parseFloat(style.getPropertyValue('padding-' + side)) || 0) * scale
  const reach = (value: number) => Math.max(0, Math.round(value / scale))
  return { left: reach(outer.left + pad('left') - box.left), right: reach(box.right - (outer.right - pad('right'))),
    top: reach(outer.top + pad('top') - box.top), bottom: reach(box.bottom - (outer.bottom - pad('bottom'))) }
}

function layoutChart(chart: WidgetDrawnChart, sources: Record<string, ChartSourceData>, width: number, height: number, now: number,
  measure: Measure, fontSize: number, env: TextEnv, edges: Edges = noEdges): Chrome {
  const lineHeight = Math.ceil(fontSize * 1.25)
  const gap = Math.round(fontSize * 0.5)
  let overflow = false
  const legend: Chrome['legend'] = []
  let legendHeight = 0
  if (chart.legend === 'latest') {
    let x = 0, row = 0
    for (const mark of chart.marks) {
      if (mark.type !== 'line') continue
      const source = sources[mark.source]
      const latest = source?.report ? summarizeHistory(source.report, now).latest : undefined
      const unit = chart.scales.y?.kind === 'linear' ? chart.scales.y.unit ?? '' : ''
      const decimals = Math.min(2, (String(latest?.value ?? '').split('.')[1] ?? '').length)
      const text = `${source?.label ?? capital(mark.source)} ${latest ? formatNumber(latest.value, decimals, env) + (unit ? ' ' + unit : '') : '—'}`
      const w = 18 + measure(text)
      const room = width - edges.left - edges.right
      if (w > room) overflow = true
      if (x && x + w > room) { x = 0; row++ }
      legend.push({ x: x + edges.left, y: row * lineHeight + edges.top, text, paint: mark.paint, pattern: mark.pattern })
      x += w + gap * 2
    }
    legendHeight = legend.length ? (legend.at(-1)!.y + lineHeight + gap) : 0
  }
  const axes = new Set(chart.axes ?? [])
  const timeAxis = axes.has('x') && chart.scales.x?.kind === 'time'
  const categoryAxis = axes.has('x') && chart.scales.x?.kind === 'category'
  // A bled chart keeps its axis text at the tile inset: the time axis sits above a bottom bleed, the value axis inside a side one.
  // A folded band (P-HAK-18) names a few hours along x, or each weekday down y.
  const foldX = axes.has('x') && chart.scales.x?.kind === 'band' ? chart.scales.x.of : undefined
  const foldY = axes.has('y') && chart.scales.y?.kind === 'band' ? chart.scales.y.of : undefined
  const xHeight = timeAxis || categoryAxis || foldX ? lineHeight + gap + edges.bottom : 0
  const valueAxis = axes.has('y') && chart.scales.y?.kind === 'linear'
  const half = valueAxis ? Math.ceil(lineHeight / 2) : 0
  const plotHeight = Math.max(0, height - legendHeight - xHeight - half - (xHeight ? 0 : half))
  // Without an axis under it, a plot bled to the bottom ends at the tile's own edge.
  const own = edges.bottom && !xHeight ? Math.min(footRoom(chart, endHalo), plotHeight / 3) : 0
  // The scale's own room gives way together when the plot is too low for it, so the values keep a third.
  const room = chart.scales.y?.kind === 'linear' ? chart.scales.y.room : undefined
  const share = Math.min(1, plotHeight * 2 / 3 / Math.max(1, (room?.top ?? 0) + (room?.bottom ?? 0)))
  const head = (room?.top ?? 0) * share, foot = Math.max(own, (room?.bottom ?? 0) * share)
  // The y domain depends only on values and rules, so a provisional pass finds it before the plot width is known.
  const provisional = chartGeometry(chart, sources, { width: Math.max(1, width), height: Math.max(1, plotHeight) }, now)
  const linear = chart.scales.y?.kind === 'linear' ? chart.scales.y : undefined
  const yTicks = axes.has('y') && linear && provisional.y
    ? chooseValueTicks(provisional.y.domain, provisional.y.step, plotHeight - head - foot, lineHeight, linear.unit, env).map(tick => ({ ...tick, y: tick.y + head })) : []
  const rowNames = foldY ? foldNames(foldY, env) : []
  const yWidth = yTicks.length ? Math.ceil(Math.max(...yTicks.map(t => measure(t.text)))) + gap + edges.left
    : rowNames.length ? Math.ceil(Math.max(...rowNames.map(measure))) + gap + edges.left : 0
  // A line's end dot and its halo stay inside the tile's inset, so the plot stops short of a bled right edge (HAK-485).
  const halo = chart.marks.some(mark => mark.type === 'line' && mark.endDot) ? endHalo + edges.right : 0
  const plot = { left: yWidth, top: legendHeight + half, width: Math.max(0, width - yWidth - halo), height: plotHeight }
  // A lane of spans (P-HAK-18 timeline) still reads as a thin strip; other marks need a plot at least 8 px tall.
  const lanes = chart.marks.every(mark => mark.type === 'interval')
  if (plot.width < 16 || plot.height < (lanes ? 4 : 8)) overflow = true
  const geometry = chartGeometry(chart, sources, { width: Math.max(1, plot.width), height: Math.max(1, plot.height), head, foot }, now)
  const domain = timeDomain(chart, sources)
  // Day bars name each bar; other time axes take the tick ladder; a category axis names its bands.
  const days = timeAxis && geometry.buckets ? chooseBucketLabels(geometry.buckets, plot.width, measure, env, gap, now) : undefined
  const ticks = timeAxis && domain && !days ? chooseTimeTicks(domain[0], domain[1], plot.width, measure, env, gap) : undefined
  let xLabels = days?.labels ?? ticks?.labels ?? (categoryAxis && geometry.categories ? chooseCategoryLabels(geometry.categories, plot.width, measure, gap) : [])
  if (foldX) {
    const names = foldNames(foldX, env), every = foldX === 'hour' ? 6 : 1
    xLabels = names.flatMap((text, i) => i % every ? [] : [{ at: plot.width * (i + 0.5) / names.length, text, anchor: 'middle' as const }])
  }
  const rowLabels = rowNames.map((text, i) => ({ y: plot.height * (i + 0.5) / rowNames.length, text }))
  // The current period's label sits in a pill; tick labels it would cover give way to it.
  let pill: Chrome['pill']
  const current = geometry.current
  if (chart.currentLabel && current && (timeAxis || categoryAxis)) {
    const text = current.text ?? (days && current.span ? days.text(current.t!, current.span) : periodText(current.t!, current.span ?? 0, env))
    const w = measure(text) + pillPadding * 2
    const at = Math.min(Math.max(current.at, w / 2), plot.width - w / 2)
    pill = { at, text, width: w }
    xLabels = xLabels.filter(label => {
      const lw = measure(label.text), left = label.anchor === 'start' ? label.at : label.anchor === 'end' ? label.at - lw : label.at - lw / 2
      // A time tick that repeats the pill's own time gives way; day names only where the pill covers them.
      return (days || label.text !== text) && (left + lw + gap <= at - w / 2 || left >= at + w / 2 + gap)
    })
  }
  // A threshold is never hidden silently: its label must fit across the plot.
  for (const shape of geometry.shapes) if (shape.kind === 'rule' && shape.label && measure(ruleText(shape.label, shape.value, env)) > plot.width) overflow = true
  return { plot, head, foot, geometry, xLabels, yTicks, rowLabels, legend, overflow, lineHeight, measure, edges, ...(pill ? { pill } : {}) }
}

/** True once a good part of the element has been on screen. A page beside the current one is drawn before it is swiped to. */
function useSeen(ref: { readonly current: Element | null }, wanted: boolean) {
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const element = ref.current
    if (!wanted || seen || !element) return
    if (typeof IntersectionObserver === 'undefined') { setSeen(true); return }
    const sight = new IntersectionObserver(entries => { if (entries.some(entry => entry.intersectionRatio >= 0.3)) setSeen(true) }, { threshold: 0.3 })
    sight.observe(element)
    return () => sight.disconnect()
  }, [ref, wanted, seen])
  return seen
}

export function ChartRenderer({ chart: declared, settings, resources: bound, now, env, paints: given = {}, path, limits: allowed, redacted }: Props) {
  // The Owner's goal, colour or scale go in before anything is drawn (HAK-488).
  const settingsKey = JSON.stringify(settings ?? {})
  const authored = useMemo(() => chartWithSettings(declared, JSON.parse(settingsKey)), [declared, settingsKey])
  // A source drawn per list entry (HAK-481) becomes one source and one set of marks per entry.
  const allowedKey = JSON.stringify(allowed ?? {})
  const expanded = useMemo(() => expandEntries(authored, bound, JSON.parse(allowedKey), env.theme), [authored, bound, allowedKey, env.theme])
  const { chart, resources, limits } = expanded
  const provided = useMemo(() => ({ ...given, ...expanded.paints }), [given, expanded])
  // useId repeats across separate React roots on one page, so a per-instance number keeps gradient and clip ids unique.
  const [instance] = useState(() => ++chartInstances)
  const id = 'hw-chart-' + instance + '-' + useId().replace(/[^a-zA-Z0-9_-]/g, '_')
  const [ref, size] = useLayoutSize(true)
  // Axis widths depend on glyph metrics, so lay out again once the curated fonts finish loading.
  const [fontGeneration, setFontGeneration] = useState(0)
  useEffect(() => {
    const fonts = typeof document === 'undefined' ? undefined : document.fonts
    if (!fonts) return
    const bump = () => setFontGeneration(n => n + 1)
    fonts.addEventListener('loadingdone', bump)
    void fonts.ready.then(bump)
    return () => fonts.removeEventListener('loadingdone', bump)
  }, [])
  const limitKey = JSON.stringify(limits ?? {})
  const resolved = useMemo(() => {
    const found = chartSources(chart, resources, JSON.parse(limitKey))
    for (const [name, label] of Object.entries(expanded.labels)) if (found.sources[name]) found.sources[name] = { ...found.sources[name], label }
    return found
  }, [chart, resources, limitKey, expanded])
  const description = useMemo(() => describeChart(chart, Object.fromEntries(Object.entries(chart.sources).map(([name, { ref: source }]) => {
    const resource = resources[source.split('.')[0]!]
    return [name, { label: resource?.label ?? capital(name), report: resolved.sources[name]?.report, items: resolved.sources[name]?.items }]
  })), now, env), [chart, resources, resolved, now, env])
  const fontSize = ref.current ? parseFloat(getComputedStyle(ref.current).fontSize) || 12 : 12
  const chrome = useMemo(() => size && size.width > 0 && size.height > 0 && !resolved.failed && !resolved.unavailable
    ? layoutChart(chart, resolved.sources, size.width, size.height, now, measurer(ref.current, fontSize), fontSize, env, bleedEdges(ref.current))
    : undefined, [chart, resolved, size, now, env, fontSize, ref, fontGeneration])
  // Legend entries and summary labels, keyed by position, so an update can fade in the text that changed.
  const motionTexts: Record<string, string> = {}
  chrome?.legend.forEach((item, i) => { motionTexts['legend' + i] = item.text })
  chrome?.geometry.shapes.forEach((shape, i) => { if (shape.kind === 'label') motionTexts['label' + i] = labelText(shape, env) })
  // A chart that draws itself in waits, with its lines unseen, for its own readings (a loading skeleton draws the preview's)
  // and until it is on screen.
  const { level } = useMotionHost()
  const reveals = chart.reveal === true && level !== 'off'
  const seen = useSeen(ref, reveals && !redacted && chrome !== undefined)
  const held = reveals && (!seen || !!redacted)
  const motion = useChartMotion(held ? undefined : chrome?.geometry.shapes, motionTexts, chrome ? `${Math.round(chrome.plot.width)}x${Math.round(chrome.plot.height)}` : '', chart.reveal,
    chrome ? { width: chrome.plot.width, height: chrome.plot.height - chrome.head - chrome.foot, head: chrome.head, x: chrome.geometry.x?.domain, y: chrome.geometry.y?.domain } : undefined)
  if (resolved.failed) return <span data-render-failed="true" data-reason={resolved.failed} data-path={path} hidden/>
  const svg = { ref, width: '100%', height: '100%', 'data-chart': 'true', 'data-fit': 'fill', 'aria-hidden': true }
  const wrap = (content: ReactNode, extra: Record<string, unknown> = {}) =>
    <div className={redacted ? 'hw-scene hw-chart hw-redact-block' : 'hw-scene hw-chart'} role="img" aria-label={description} data-path={path} data-description={description} {...extra}>{content}</div>
  // Unavailable, empty and stale each look different from a healthy chart, not only sound different; the host adds the stale fade.
  if (resolved.unavailable) return wrap(<><svg {...svg} data-unavailable="true"/><span className="hw-chart-status" aria-hidden="true">Unavailable</span></>, { 'data-state': 'unavailable' })
  if (!size || !chrome) return wrap(<svg {...svg}/>)
  const { width, height } = size
  const { plot, geometry } = chrome
  const lead = Object.values(resolved.sources).find(source => source.report)?.report
  const stale = lead && !historyFresh(lead, now) ? clockText(historyTime(lead.asOf)!, env) : undefined
  const state = geometry.empty ? 'empty' : stale ? 'stale' : 'ok'
  const cuts = geometry.shapes.filter((shape): shape is Extract<typeof shape, { kind: 'cut' }> => shape.kind === 'cut')
  const gradientIds = Object.fromEntries(Object.keys(chart.paints ?? {}).map((name, i) => [name, `${id}-paint-${i}`]))
  const palette = { ...defaultPaints, ...provided, ...Object.fromEntries(Object.entries(gradientIds).map(([name, gid]) => [name, `url(#${gid})`])) }
  const paint = (name: string) => resolvedPaint(name, palette)
  // A part painted `entry` takes its list entry's colour (HAK-486).
  const tone = (shape: { paint: string; tone?: string; index?: number }) => shape.paint === 'entry' && shape.index !== undefined
    ? entryTone(shape.tone, shape.index, env.theme) : paint(shape.paint)
  // The pill takes the colour of the first solid mark that draws data.
  const pillPaint = chart.marks.flatMap(mark => 'source' in mark && 'paint' in mark && mark.paint && mark.paint !== 'entry' && !chart.paints?.[mark.paint] ? [mark.paint] : [])[0] ?? 'accent'
  const baseline = chrome.lineHeight * 0.8
  // The "Updated" note sits at the end of the time axis row, where it never crosses a line; axis labels it would cover
  // give way to it. Without an x axis it keeps its place at the top of the plot.
  const staleText = stale && !geometry.empty ? 'Updated ' + stale : undefined
  const xRow = plot.top + plot.height + chrome.lineHeight * 0.4 + baseline
  // The current period's pill never gives way: when the note would cover it at the row's end, the note moves to the
  // row's start, and with the pill under both ends it goes back to the top of the plot.
  const staleWidth = staleText ? chrome.measure(staleText.toUpperCase()) : 0
  const pillSpan: [number, number] | undefined = chrome.pill ? [plot.left + chrome.pill.at - chrome.pill.width / 2, plot.left + chrome.pill.at + chrome.pill.width / 2] : undefined
  const clearOfPill = (from: number, to: number) => !pillSpan || pillSpan[1] <= from || pillSpan[0] >= to
  const gap = chrome.lineHeight * 0.6
  const endSpan: [number, number] = [width - chrome.edges.right - staleWidth - gap, width - chrome.edges.right]
  const startSpan: [number, number] = [chrome.edges.left, chrome.edges.left + staleWidth + gap]
  const staleSpan = staleText && chrome.xLabels.length
    ? clearOfPill(...endSpan) ? { span: endSpan, anchor: 'end' as const } : clearOfPill(...startSpan) ? { span: startSpan, anchor: 'start' as const } : undefined
    : undefined
  const staleLeft = staleSpan?.span[0]
  const xLabels = !staleSpan ? chrome.xLabels : chrome.xLabels.filter(label => {
    const w = chrome.measure(label.text.toUpperCase())
    const start = plot.left + label.at - (label.anchor === 'start' ? 0 : label.anchor === 'end' ? w : w / 2)
    return start + w <= staleSpan.span[0] || start >= staleSpan.span[1]
  })
  // Words at a point keep clear of the plot's ends, and of the tile's inset where the plot runs out to its edge.
  const words = geometry.shapes.map(shape => {
    if (shape.kind !== 'label') return undefined
    const text = labelText(shape, env), w = chrome.measure(text)
    const least = Math.max(0, chrome.edges.left - plot.left), most = Math.min(plot.width, width - chrome.edges.right - plot.left)
    return { text, w, x: Math.min(most - w, Math.max(least, shape.at[0] - w / 2)),
      y: shape.at[1] - 6 >= chrome.lineHeight * 0.8 ? shape.at[1] - 6 : shape.at[1] + baseline + 4 }
  })
  const ink = inkReach(geometry.shapes), side = dotReach(geometry.shapes)
  const pastTo = geometry.shapes.flatMap(shape => shape.kind === 'path' && shape.faintTo !== undefined ? [shape.faintTo] : [])[0]
  return wrap(<svg {...svg} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none"
    data-empty={geometry.empty || undefined} data-clipped={geometry.clipped || undefined}
    data-domain={geometry.y ? geometry.y.domain.join(' ') : undefined} data-plot={[plot.left, plot.top, plot.width, plot.height].map(Math.round).join(' ')}>
    <defs>
      {Object.entries(chart.paints ?? {}).map(([name, gradient]) => {
        // Chart gradients are in plot fractions, so they stretch with the plot.
        const stops = gradient.stops.map(([offset, color, opacity], i) => <stop key={i} offset={offset} stopColor={resolvedPaint(color, { ...defaultPaints, ...provided })} stopOpacity={stopOpacity(opacity, env.theme !== 'light')}/>)
        if (gradient.type === 'angular') return <AngularGradient key={name} id={gradientIds[name]!} center={[gradient.center[0] * plot.width, gradient.center[1] * plot.height]}
          start={gradient.start} sweep={gradient.sweep} stops={gradient.stops} color={color => resolvedPaint(color, { ...defaultPaints, ...provided })} dark={env.theme !== 'light'} width={plot.width} height={plot.height}/>
        return gradient.type === 'linear'
          ? <linearGradient key={name} id={gradientIds[name]} gradientUnits="userSpaceOnUse" x1={gradient.from[0] * plot.width} y1={gradient.from[1] * plot.height} x2={gradient.to[0] * plot.width} y2={gradient.to[1] * plot.height}>{stops}</linearGradient>
          : <radialGradient key={name} id={gradientIds[name]} gradientUnits="userSpaceOnUse" cx={gradient.center[0] * plot.width} cy={gradient.center[1] * plot.height} r={gradient.radius * Math.max(plot.width, plot.height)}>{stops}</radialGradient>
      })}
      <clipPath id={`${id}-plot`}><rect x={-side} y={-ink} width={plot.width + side * 2} height={plot.height + ink * 2}/></clipPath>
      {/* A cut across a track and its bar (HAK-488) is a true gap: the tile shows through it. */}
      {cuts.length > 0 && <mask id={`${id}-cut`} maskUnits="userSpaceOnUse" x={-1} y={-1} width={plot.width + 2} height={plot.height + 2}>
        <rect x={-1} y={-1} width={plot.width + 2} height={plot.height + 2} fill="#fff"/>
        {cuts.map((cut, i) => <rect key={i} x={cut.x - 0.5} y={cut.y - 0.75} width={cut.width + 1} height={1.5} fill="#000"/>)}
      </mask>}
      {/* What lies before now is fainter. */}
      {pastTo !== undefined && <mask id={`${id}-past`} maskUnits="userSpaceOnUse" x={-side} y={-ink} width={plot.width + side * 2} height={plot.height + ink * 2}>
        <rect x={-side} y={-ink} width={plot.width + side * 2} height={plot.height + ink * 2} fill="#fff"/>
        <rect x={-side} y={-ink} width={pastTo + side} height={plot.height + ink * 2} fill="#000" fillOpacity={0.55}/>
      </mask>}
      {motion.sweep && <clipPath id={`${id}-sweep`}><rect className="hw-chart-sweep" x={-side} y={-ink} width={plot.width + side * 2} height={plot.height + ink * 2}/></clipPath>}
      <pattern id={`${id}-unknown`} patternUnits="userSpaceOnUse" width={6} height={6} patternTransform="rotate(45)">
        <line x1={0} y1={0} x2={0} y2={6} stroke={paint('track')} strokeWidth={2}/>
      </pattern>
    </defs>
    {chrome.legend.map((item, i) => <g key={i} className={motion.texts.has('legend' + i) ? 'hw-chart-legend hw-fade-in' : 'hw-chart-legend'} transform={`translate(${item.x} ${item.y})`}>
      <line x1={0} x2={12} y1={chrome.lineHeight / 2} y2={chrome.lineHeight / 2} stroke={paint(item.paint)} strokeWidth={2} strokeLinecap="round" strokeDasharray={dashes[item.pattern ?? 'solid']}/>
      <text x={18} y={baseline}>{item.text}</text>
    </g>)}
    {chrome.rowLabels.map((row, i) => <text key={'r' + i} className="hw-chart-tick" data-axis="y" x={plot.left - chrome.lineHeight * 0.4} y={plot.top + row.y} textAnchor="end" dominantBaseline="middle">{row.text}</text>)}
    {chrome.yTicks.map((tick, i) => <text key={i} className="hw-chart-tick" data-axis="y" x={plot.left - chrome.lineHeight * 0.4} y={plot.top + tick.y} textAnchor="end" dominantBaseline="middle">{tick.text}</text>)}
    {chrome.pill && <g className="hw-chart-pill" data-axis="x" data-current="true">
      <rect x={plot.left + chrome.pill.at - chrome.pill.width / 2} y={plot.top + plot.height + chrome.lineHeight * 0.4 + baseline - chrome.lineHeight * 0.85}
        width={chrome.pill.width} height={chrome.lineHeight * 1.15} rx={chrome.lineHeight * 0.575} fill={paint(pillPaint)}/>
      <text x={plot.left + chrome.pill.at} y={plot.top + plot.height + chrome.lineHeight * 0.4 + baseline} textAnchor="middle"
        style={{ fill: env.theme === 'light' ? '#ffffff' : '#101214' }}>{chrome.pill.text}</text>
    </g>}
    {xLabels.map((label, i) => <text key={i} className="hw-chart-tick" data-axis="x" x={label.anchor === 'start' ? Math.max(chrome.edges.left, plot.left + label.at) : label.anchor === 'end' ? Math.min(width - chrome.edges.right, plot.left + label.at) : plot.left + label.at} y={plot.top + plot.height + chrome.lineHeight * 0.4 + baseline} textAnchor={label.anchor}>{label.text}</text>)}
    {staleText && staleSpan && <text className="hw-chart-annotation" data-status="stale" x={staleSpan.anchor === 'end' ? staleSpan.span[1] : staleSpan.span[0]} y={xRow} textAnchor={staleSpan.anchor}>{staleText}</text>}
    <g transform={`translate(${plot.left} ${plot.top})`}>
      {chrome.yTicks.map((tick, i) => <line key={i} className="hw-chart-grid" x1={0} x2={plot.width} y1={tick.y} y2={tick.y} stroke={paint('track')} strokeWidth={1} vectorEffect="non-scaling-stroke"/>)}
      {/* No plot dim when stale: the host fades the whole tile once (doc 27). The "Updated" note stays. */}
      <g clipPath={`url(#${id}-plot)`} mask={cuts.length ? `url(#${id}-cut)` : undefined}>
        {geometry.shapes.map((shape, i) => {
          const data = { 'data-mark': shape.mark, 'data-kind': shape.kind }
          const move = motion.shapes[i]
          switch (shape.kind) {
            case 'path': {
              // A changed line or area: the old path fades out beneath the new one, which is never faded. When the axes moved,
              // both travel with them (see rescale in chart-motion.ts). No morphing.
              const draw = (d: string, extra: Record<string, unknown>) => shape.fill
                ? <path {...data} d={d} fill={paint(shape.paint)} stroke="none" {...extra}/>
                : <path {...data} d={d} fill="none" stroke={paint(shape.paint)} strokeWidth={shape.stroke} strokeLinejoin="round"
                    strokeLinecap="round" strokeDasharray={dashes[shape.pattern ?? 'solid']} vectorEffect="non-scaling-stroke" {...extra}/>
              return <g key={i} clipPath={motion.sweep ? `url(#${id}-sweep)` : undefined} mask={shape.faintTo === undefined ? undefined : `url(#${id}-past)`} visibility={held ? 'hidden' : undefined}>
                {move?.ghost !== undefined && draw(move.ghost, { className: move.ghostClassName ?? 'hw-chart-out', style: move.ghostStyle, 'aria-hidden': true, 'data-ghost': true })}
                {draw(shape.d, move ? { className: move.className, style: move.style } : {})}
              </g>
            }
            case 'dot': return <circle key={i} {...data} cx={shape.at[0]} cy={shape.at[1]} r={shape.radius} fill={paint(shape.paint)} opacity={shape.faint ? 0.35 : shape.strength} data-faint={shape.faint || undefined}/>
            case 'unknown': return <rect key={i} {...data} x={shape.x} y={0} width={shape.width} height={plot.height} fill={`url(#${id}-unknown)`}/>
            case 'track': {
              // A bar's track is neutral; a state lane keeps the track paint.
              const fill = chart.marks[shape.mark]?.type === 'bar' ? barTrackPaint(env.theme) : paint('track')
              return shape.radius
                ? <path key={i} {...data} d={roundedRect(shape.x, shape.y ?? 0, shape.width, shape.height, shape.radius)} fill={fill}/>
                : <rect key={i} {...data} x={shape.x} y={shape.y ?? 0} width={shape.width} height={shape.height} fill={fill}/>
            }
            case 'divider': return <line key={i} {...data} x1={shape.x} x2={shape.x} y1={0} y2={plot.height} stroke={paint('secondary')} strokeOpacity={0.35}
              strokeWidth={1} strokeDasharray="3 3" vectorEffect="non-scaling-stroke"/>
            case 'now': return <path key={i} {...data} fill="none" stroke={paint(shape.paint)} strokeWidth={1} strokeOpacity={0.5} vectorEffect="non-scaling-stroke"
              d={clearOf(shape, words).map(([from, to]) => `M${shape.x} ${from}V${to}`).join('')}/>
            case 'endDot': case 'currentDot': case 'nowDot': return null // Drawn above the clip, so the halo is never cut.
            case 'cut': return null // A gap in the mask above.
            case 'total': return null
            case 'arc': return <path key={i} {...data} d={arcPath(shape.center, shape.radius, shape.start, shape.end)} fill="none" stroke={tone(shape)}
              strokeWidth={shape.stroke} strokeLinecap="round"/>
            case 'rect': {
              // Plain time bars keep their true edges in the data and a hairline gap on screen, so neighbours stay distinct.
              const mark = chart.marks[shape.mark]
              const type = mark?.type
              const plain = mark?.type === 'bar' && mark.width === undefined && mark.cornerRadius === undefined && chart.scales.x?.kind === 'time'
              const inset = plain && geometry.y ? Math.min(1, shape.width * 0.15)
                : type === 'rect' ? (shape.width >= 4 ? Math.min(1, shape.width * 0.12) : 0) : 0
              const opacity = shape.partial && !shape.current && !shape.muted ? 0.7 : 1
              const fill = shape.muted ? mutedPaint(tone(shape), env.theme) : tone(shape)
              const bar = (y: number, h: number, extra: Record<string, unknown>) => shape.radius
                ? <path {...extra} d={roundedRect(shape.x + inset, y, Math.max(0, shape.width - inset * 2), Math.max(0, h), shape.radius, shape.base)} fill={fill}
                    opacity={opacity === 1 ? undefined : opacity} data-muted={shape.muted || undefined}/>
                : <rect {...extra} x={shape.x + inset} y={y + (type === 'rect' ? inset : 0)}
                width={Math.max(0, shape.width - inset * 2)} height={Math.max(0, h - (type === 'rect' ? inset * 2 : 0))} rx={type === 'rect' && shape.width >= 8 ? 1 : undefined}
                fill={fill} opacity={opacity === 1 ? undefined : opacity} data-muted={shape.muted || undefined}/>
              // A ghost is the old bar under a reduced-motion update (see useChartMotion).
              return <g key={i}>
                {move?.ghostBar && bar(move.ghostBar.y, move.ghostBar.height, { className: move.ghostClassName, 'aria-hidden': true, 'data-ghost': true })}
                {bar(shape.y, shape.height, { ...data, className: move?.className, style: move?.style,
                  'data-current': shape.current || undefined, 'data-partial': shape.partial || undefined, 'data-open-end': shape.openEnd || undefined })}
                {shape.openEnd && !shape.radius && <line className="hw-chart-cutoff" x1={shape.x + shape.width} x2={shape.x + shape.width} y1={0} y2={shape.height}
                  stroke={paint('primary')} strokeWidth={2} vectorEffect="non-scaling-stroke"/>}
              </g>
            }
            case 'rule': return <line key={i} {...data} x1={0} x2={plot.width} y1={shape.y} y2={shape.y} stroke={paint(shape.paint)} strokeWidth={1}
              strokeOpacity={0.55} strokeDasharray="2 3" vectorEffect="non-scaling-stroke" data-off-scale={shape.offScale}/>
            case 'label': return <circle key={i} {...data} cx={shape.at[0]} cy={shape.at[1]} r={2.5} fill={paint(shape.paint)} data-value={shape.text}/>
          }
        })}
      </g>
      {geometry.shapes.map((shape, i) => {
        // Text sits outside the plot clip so a label near an edge is moved, not cut.
        if (shape.kind === 'rule' && shape.label) {
          const above = shape.y - chrome.lineHeight * 0.3 >= chrome.lineHeight * 0.8
          const start = shape.labelAlign === 'start'
          return <text key={'t' + i} className="hw-chart-annotation" data-rule-label={shape.mark}
            x={start ? Math.max(0, chrome.edges.left - plot.left) : plot.width - Math.max(0, chrome.edges.right - (width - plot.left - plot.width))} textAnchor={start ? 'start' : 'end'}
            y={above ? shape.y - chrome.lineHeight * 0.3 : shape.y + baseline + 2}>{(shape.offScale === 'above' ? '↑ ' : shape.offScale === 'below' ? '↓ ' : '') + ruleText(shape.label, shape.value, env)}</text>
        }
        if (shape.kind === 'currentDot') return <circle key={'t' + i} data-mark={shape.mark} data-kind="currentDot" cx={shape.at[0]} cy={shape.at[1]} r={4}
          fill={env.theme === 'light' ? '#ffffff' : '#fafafc'} stroke={paint(shape.paint)} strokeWidth={2}/>
        // The dots on a line come in as the sweep ends.
        const landing = { visibility: held ? 'hidden' as const : undefined, className: motion.sweep ? 'hw-chart-land' : motion.revealing ? 'hw-chart-appear' : undefined }
        if (shape.kind === 'nowDot') return <circle key={'t' + i} data-mark={shape.mark} data-kind="nowDot" {...landing} cx={shape.at[0]} cy={shape.at[1]} r={4} fill={paint(shape.paint)}/>
        if (shape.kind === 'endDot') return <g key={'t' + i} data-mark={shape.mark} data-kind="endDot" {...landing}>
          <circle cx={shape.at[0]} cy={shape.at[1]} r={endHalo} fill={paint(shape.paint)} fillOpacity={0.18}/>
          <circle cx={shape.at[0]} cy={shape.at[1]} r={3.6} fill={paint(shape.paint)} stroke={env.theme === 'light' ? '#f0f0ee' : '#1c1d20'} strokeWidth={1.5}/>
        </g>
        if (shape.kind === 'total') {
          // The total sits in the ring's middle, sized to the ring; its unit below in the label size.
          const size = Math.max(chrome.lineHeight, Math.round(shape.radius * 0.5))
          const lift = shape.unit ? chrome.lineHeight * 0.45 : 0
          return <g key={'t' + i} className="hw-chart-total" data-mark={shape.mark} data-total={shape.value}>
            <text className="hw-chart-total-value" x={shape.at[0]} y={shape.at[1] - lift} textAnchor="middle" dominantBaseline="central" style={{ fontSize: size }}>
              {formatNumber(shape.value, totalDecimals(shape.value), env)}</text>
            {shape.unit && <text x={shape.at[0]} y={shape.at[1] + size * 0.5 + lift * 0.6} textAnchor="middle" dominantBaseline="central">{shape.unit}</text>}
          </g>
        }
        if (shape.kind === 'label') {
          const { text, x, y } = words[i]!
          return <text key={'t' + i} className={motion.texts.has('label' + i) ? 'hw-chart-annotation hw-fade-in' : 'hw-chart-annotation'} data-label={shape.mark} x={x} y={y}>{text}</text>
        }
        return null
      })}
      {geometry.empty && <text data-status="empty" x={plot.width / 2} textAnchor="middle" dominantBaseline="middle"
        y={plot.height / 2 + (geometry.shapes.some(s => s.kind === 'rule' && Math.abs(s.y - plot.height / 2) < chrome.lineHeight) ? chrome.lineHeight * 1.2 : 0)}>No readings</text>}
      {/* Without an axis row the note needs a plot tall enough to hold it above the marks; a lane or a split bar has none,
          and the host's fade already says the tile is stale (doc 27). */}
      {staleText && staleLeft === undefined && plot.height >= chrome.lineHeight * 3 && <text className="hw-chart-annotation" data-status="stale" x={chrome.yTicks.length ? 0 : Math.max(chrome.edges.left, chrome.lineHeight * 0.6)} y={baseline + Math.max(0, chrome.edges.top - plot.top)}>{staleText}</text>}
    </g>
  </svg>, { 'data-overflow': chrome.overflow || undefined, 'data-state': state })
}
