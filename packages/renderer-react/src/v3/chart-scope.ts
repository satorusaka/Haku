// What a chart reads from the widget's scope (P-HAK-18): number settings in its numbers (a limit, a goal, a fixed scale),
// and, inside a repeat over a history list input's entries, the entry's own history as `$item.<list>`.
import { isChartStat, isListInput, type V3Chart, type V3ChartNumber, type V3Manifest } from '@haku/contracts/v3'
import type { V3Resource } from './model.ts'

const settingOf = (value: V3ChartNumber, settings: Readonly<Record<string, unknown>>) => {
  if (typeof value === 'number') return value
  const read = settings[value.ref.slice('$settings.'.length)]
  return typeof read === 'number' && Number.isFinite(read) ? read : undefined
}

/**
 * The chart with each number setting read. An unread setting drops what it sets: a rule is not drawn, an emphasis
 * threshold mutes nothing, and a fixed domain that is unread or not increasing fits the data instead.
 */
export function chartWithSettings(chart: V3Chart, settings: Readonly<Record<string, unknown>>): V3Chart {
  const reads = (value: unknown) => !!value && typeof value === 'object' && 'ref' in value
  const y = chart.scales.y
  const domain = y?.kind === 'linear' && Array.isArray(y.domain) ? y.domain : undefined
  const usesSettings = (domain && domain.some(reads)) || chart.marks.some(mark =>
    (mark.type === 'rule' && reads(mark.value)) || (mark.type === 'bar' && typeof mark.emphasis === 'object' && reads(mark.emphasis.atLeast)))
  if (!usesSettings) return chart
  let scales = chart.scales
  if (domain && y?.kind === 'linear') {
    const [low, high] = domain.map(end => settingOf(end, settings))
    scales = { ...scales, y: { ...y, domain: low !== undefined && high !== undefined && low < high ? [low, high] : 'fit' } }
  }
  const marks = chart.marks.flatMap(mark => {
    if (mark.type === 'rule' && !isChartStat(mark.value)) {
      const value = settingOf(mark.value, settings)
      return value === undefined ? [] : [{ ...mark, value }]
    }
    if (mark.type === 'bar' && typeof mark.emphasis === 'object') {
      const atLeast = settingOf(mark.emphasis.atLeast, settings)
      const { emphasis: _, ...rest } = mark
      return [atLeast === undefined ? rest : { ...mark, emphasis: { atLeast } }]
    }
    return [mark]
  })
  return { ...chart, scales, marks: marks.length ? marks : chart.marks.filter(mark => mark.type !== 'rule') }
}

/**
 * The resources a chart draws from: the bound inputs, plus `$item` when a source reads the repeated entry of a history
 * list input, as a resource of that input's capability.
 */
export function chartResources(chart: V3Chart, manifest: Pick<V3Manifest, 'inputs'>, scope: Readonly<Record<string, unknown>>,
  resources: Record<string, V3Resource>): Record<string, V3Resource> {
  if (!Object.values(chart.sources).some(source => source.ref.startsWith('$item.'))) return resources
  const item = scope.$item as Record<string, unknown> | undefined
  const owner = Object.entries(manifest.inputs).find(([alias, input]) => isListInput(input) && input.history
    && Array.isArray((scope[alias] as { entries?: unknown[] } | undefined)?.entries) && (scope[alias] as { entries: unknown[] }).entries.includes(item))
  const entry = item?.entry as { key?: string; availability?: V3Resource['availability'] } | undefined
  const ready = owner && item && entry?.availability !== 'unavailable' && typeof item.kind === 'string'
  return { ...resources, $item: { id: entry?.key ?? '$item', label: '', capability: owner?.[1].capability ?? '', actions: [],
    report: ready ? item : null, availability: ready ? entry?.availability ?? 'ready' : 'unavailable', complete: true } }
}

