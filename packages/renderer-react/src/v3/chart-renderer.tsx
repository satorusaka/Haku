// Draws a chart leaf (HAK-229). The SVG fills its box; geometry comes from chart-geometry.ts once the box is measured,
// so marks are never placed against a guessed size. Axes, legend and the full description arrive with HAK-230.
import { useId, useMemo } from 'react'
import { checkHistory, historyKinds, type HistoryReport, type V3Chart } from '@haku/contracts/v3'
import { chartGeometry, type ChartSourceData } from './chart-geometry.ts'
import type { V3Resource } from './model.ts'
import { defaultPaints, resolvedPaint, useLayoutSize } from './scene-renderer.tsx'

type Props = { chart: V3Chart; resources: Record<string, V3Resource>; now: number; paints?: Record<string, string>; path?: string; className?: string }
type Resolved = { sources: Record<string, ChartSourceData>; failed?: string; unavailable?: boolean }

const isHistory = (report: Record<string, unknown>) => historyKinds.includes(report.kind as never) && typeof report.window === 'object'

/** Bind each source to its report's list. A malformed history report, or one in another unit, fails this tile only. */
export function chartSources(chart: V3Chart, resources: Record<string, V3Resource>): Resolved {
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
      report = checked.report
      root = report as unknown as Record<string, unknown>
      const unit = chart.scales.y?.kind === 'linear' ? chart.scales.y.unit : undefined
      if (unit && report.unit !== unit) return { sources, failed: 'UNIT_MISMATCH' }
    }
    let list: unknown = root
    for (const part of parts) list = list && typeof list === 'object' ? (list as Record<string, unknown>)[part] : undefined
    if (!Array.isArray(list)) return { sources, failed: 'LIST_REQUIRED' }
    sources[name] = { items: list.filter(item => item && typeof item === 'object'), ...(report ? { report } : {}) }
  }
  return { sources }
}

const dashes = { solid: undefined, dash: '6 4', dot: '0.5 4' } as const

export function ChartRenderer({ chart, resources, now, paints: provided = {}, path, className = 'hv3-scene hv3-chart' }: Props) {
  const id = 'hv3-chart-' + useId().replace(/[^a-zA-Z0-9_-]/g, '_')
  const [ref, size] = useLayoutSize(true)
  const resolved = useMemo(() => chartSources(chart, resources), [chart, resources])
  const geometry = useMemo(() => size && size.width > 0 && size.height > 0 && !resolved.failed && !resolved.unavailable
    ? chartGeometry(chart, resolved.sources, size, now) : undefined, [chart, resolved, size, now])
  if (resolved.failed) return <span data-render-failed="true" data-reason={resolved.failed} data-path={path} hidden/>
  const common = { ref, className, width: '100%', height: '100%', 'data-chart': 'true', 'data-path': path, 'data-fit': 'fill' }
  if (resolved.unavailable) return <svg {...common} role="img" aria-label="Unavailable" data-unavailable="true"/>
  if (!size || !geometry) return <svg {...common} aria-hidden/>
  const { width, height } = size
  const gradientIds = Object.fromEntries(Object.keys(chart.paints ?? {}).map((name, i) => [name, `${id}-paint-${i}`]))
  const palette = { ...defaultPaints, ...provided, ...Object.fromEntries(Object.entries(gradientIds).map(([name, gid]) => [name, `url(#${gid})`])) }
  const paint = (name: string) => resolvedPaint(name, palette)
  return <svg {...common} viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label={chart.summary}
    data-empty={geometry.empty || undefined} data-clipped={geometry.clipped || undefined}
    data-domain={geometry.y ? geometry.y.domain.join(' ') : undefined}>
    <defs>
      {Object.entries(chart.paints ?? {}).map(([name, gradient]) => {
        // Chart gradients are in plot fractions, so they stretch with the plot.
        const stops = gradient.stops.map(([offset, color, opacity], i) => <stop key={i} offset={offset} stopColor={resolvedPaint(color, { ...defaultPaints, ...provided })} stopOpacity={opacity}/>)
        return gradient.type === 'linear'
          ? <linearGradient key={name} id={gradientIds[name]} gradientUnits="userSpaceOnUse" x1={gradient.from[0] * width} y1={gradient.from[1] * height} x2={gradient.to[0] * width} y2={gradient.to[1] * height}>{stops}</linearGradient>
          : <radialGradient key={name} id={gradientIds[name]} gradientUnits="userSpaceOnUse" cx={gradient.center[0] * width} cy={gradient.center[1] * height} r={gradient.radius * Math.max(width, height)}>{stops}</radialGradient>
      })}
      <clipPath id={`${id}-plot`}><rect width={width} height={height}/></clipPath>
    </defs>
    <g clipPath={`url(#${id}-plot)`}>
      {geometry.shapes.map((shape, i) => {
        const key = i
        const data = { 'data-mark': shape.mark, 'data-kind': shape.kind }
        switch (shape.kind) {
          case 'path': return shape.fill
            ? <path key={key} {...data} d={shape.d} fill={paint(shape.paint)} stroke="none"/>
            : <path key={key} {...data} d={shape.d} fill="none" stroke={paint(shape.paint)} strokeWidth={shape.stroke} strokeLinejoin="round"
                strokeLinecap="round" strokeDasharray={dashes[shape.pattern ?? 'solid']} vectorEffect="non-scaling-stroke"/>
          case 'dot': return <circle key={key} {...data} cx={shape.at[0]} cy={shape.at[1]} r={shape.radius} fill={paint(shape.paint)}/>
          case 'rect': return <rect key={key} {...data} x={shape.x} y={shape.y} width={shape.width} height={shape.height} fill={paint(shape.paint)}
            data-current={shape.current || undefined} data-partial={shape.partial || undefined} data-open-end={shape.openEnd || undefined}
            opacity={shape.partial ? 0.7 : undefined}/>
          case 'rule': return <line key={key} {...data} x1={0} x2={width} y1={shape.y} y2={shape.y} stroke={paint(shape.paint)} strokeWidth={1}
            strokeDasharray="4 3" vectorEffect="non-scaling-stroke" data-off-scale={shape.offScale}/>
          case 'label': return <circle key={key} {...data} cx={shape.at[0]} cy={shape.at[1]} r={2.5} fill={paint(shape.paint)} data-value={shape.text}/>
        }
      })}
    </g>
  </svg>
}
