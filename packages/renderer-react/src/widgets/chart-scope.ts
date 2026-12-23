// What a chart reads from the widget's scope (P-HAK-18): inside a repeat over a history list input's entries, the entry's
// own history as `$item.<list>`. Settings are read by the chart itself (chartWithSettings).
import { isListInput, type WidgetChart, type WidgetManifest } from '@haku/contracts/widgets'
import type { WidgetResource } from './model.ts'

/**
 * The resources a chart draws from: the bound inputs, plus `$item` when a source reads the repeated entry of a history
 * list input, as a resource of that input's capability.
 */
export function chartResources(chart: WidgetChart, manifest: Pick<WidgetManifest, 'inputs'>, scope: Readonly<Record<string, unknown>>,
  resources: Record<string, WidgetResource>): Record<string, WidgetResource> {
  if (!Object.values(chart.sources).some(source => source.ref.startsWith('$item.'))) return resources
  const item = scope.$item as Record<string, unknown> | undefined
  const owner = Object.entries(manifest.inputs).find(([alias, input]) => isListInput(input) && input.history
    && Array.isArray((scope[alias] as { entries?: unknown[] } | undefined)?.entries) && (scope[alias] as { entries: unknown[] }).entries.includes(item))
  const entry = item?.entry as { key?: string; availability?: WidgetResource['availability'] } | undefined
  const ready = owner && item && entry?.availability !== 'unavailable' && typeof item.kind === 'string'
  return { ...resources, $item: { id: entry?.key ?? '$item', label: '', capability: owner?.[1].capability ?? '', actions: [],
    report: ready ? item : null, availability: ready ? entry?.availability ?? 'ready' : 'unavailable', complete: true } }
}
