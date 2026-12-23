// One series per entry (HAK-481): a chart source with `each` names a list input's entries and the list each entry holds.
// Before drawing, the chart is expanded into an ordinary one: a source per entry, read from a resource of its own (the
// entry's report), and each mark that draws the source repeated per entry, `paint: 'entry'` in the entry's colour.
import { calendarColors, isChartStat, type WidgetDrawnChart, type WidgetDrawnMark } from '@haku/contracts/widgets'
import type { WidgetResource } from './model.ts'
import { toneDark, toneLight } from './tones.ts'

export type ExpandedChart = {
  chart: WidgetDrawnChart
  resources: Record<string, WidgetResource>
  limits: Record<string, number>
  /** Each entry's paint, as a colour, by the paint name its marks use. */
  paints: Record<string, string>
  /** Each expanded source's legend text: its entry's name. */
  labels: Record<string, string>
}

/** An entry's colour as a paint: its categorical colour, else the palette by its place in the list. */
export function entryTone(color: unknown, index: number, theme: 'light' | 'dark' = 'dark') {
  const palette = theme === 'light' ? toneLight : toneDark
  const slot = calendarColors.indexOf(color as typeof calendarColors[number])
  return palette[slot >= 0 ? slot : index % palette.length]!
}

/** The chart as drawn: unchanged when no source has `each`. Entries without a report draw no series. */
export function expandEntries(chart: WidgetDrawnChart, resources: Record<string, WidgetResource>, limits: Record<string, number> = {},
  theme: 'light' | 'dark' = 'dark'): ExpandedChart {
  const each = Object.entries(chart.sources).filter(([, source]) => source.each !== undefined)
  if (!each.length) return { chart, resources, limits, paints: {}, labels: {} }
  const sources: WidgetDrawnChart['sources'] = {}
  const copies = new Map<string, { source: string; paint: string }[]>()
  const nextResources = { ...resources }
  const nextLimits = { ...limits }
  const paints: Record<string, string> = {}
  const labels: Record<string, string> = {}
  for (const [name, source] of Object.entries(chart.sources)) {
    if (source.each === undefined) { sources[name] = { ref: source.ref }; continue }
    const alias = source.ref.split('.')[0]!
    const list = resources[alias]
    const entries = Array.isArray(list?.report?.entries) ? list.report.entries as Record<string, unknown>[] : undefined
    // While the list waits or is unavailable, the source draws as its resource does: loading or unavailable.
    if (!list || !entries) { sources[name] = { ref: source.ref }; continue }
    const drawn: { source: string; paint: string }[] = []
    entries.forEach((item, index) => {
      const { entry, ...report } = item as Record<string, unknown> & { entry?: { key?: string; name?: string; color?: string; availability?: string } }
      if (!entry || entry.availability === 'unavailable' || !Array.isArray(report[source.each!])) return
      const own = `${alias}#${index}`, key = `${name}#${index}`, paint = `entry#${index}`
      nextResources[own] = { ...list, id: entry.key ?? own, label: entry.name ?? '', report, availability: entry.availability === 'stale' ? 'stale' : 'ready' }
      if (limits[alias] !== undefined) nextLimits[own] = limits[alias]!
      sources[key] = { ref: `${own}.${source.each}` }
      paints[paint] = entryTone(entry.color, index, theme)
      labels[key] = entry.name ?? ''
      drawn.push({ source: key, paint })
    })
    copies.set(name, drawn)
  }
  const marks = chart.marks.flatMap((mark): WidgetDrawnMark[] => {
    const named = 'source' in mark ? mark.source : mark.type === 'rule' && isChartStat(mark.value) ? mark.value.source : undefined
    const drawn = named !== undefined ? copies.get(named) : undefined
    if (!drawn) return [mark]
    return drawn.map(({ source, paint }) => {
      const copy = { ...mark } as WidgetDrawnMark & { paint?: string }
      if ('source' in copy) copy.source = source
      if (copy.type === 'rule' && typeof copy.value === 'object') copy.value = { ...copy.value, source }
      if (copy.paint === 'entry') copy.paint = paint
      return copy
    })
  })
  return { chart: { ...chart, sources, marks }, resources: nextResources, limits: nextLimits, paints, labels }
}
