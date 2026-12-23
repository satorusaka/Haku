// Declared graphics cost for the development lab's measurement evidence (HAK-225). The production server doesn't
// measure; built-ins and extension widgets are checked for fit when they are built (packages/sdk/src/widgets/fit).
import { widgetFootprintCovers, chartsIn, historyCapabilityKind, measureChartCost, measureSceneCost, scenesIn } from '@haku/contracts/widgets'
import type { WidgetManifest, WidgetRegistry } from '@haku/contracts/widgets'

/** Declared cost of every scene and chart a footprint can show, per scene and summed (HAK-225). */
export function declaredGraphics(manifest: WidgetManifest | undefined, footprint: string, registry: WidgetRegistry) {
  const index = manifest?.layouts?.findIndex(layout => widgetFootprintCovers(layout.footprint, footprint)) ?? -1
  const layout = manifest?.layouts?.[index]
  if (!manifest || !layout) return { scenes: [], total: null }
  const branches = (['root', 'ambient', 'interactive'] as const).filter(key => layout[key])
  const scenes: Array<{ path: string; chart?: true; cost: Record<string, number> }> = branches
    .flatMap(key => scenesIn(layout[key]!, '/layouts/' + index + '/' + key))
    .map(({ path, scene }) => ({ path, cost: measureSceneCost(scene) as unknown as Record<string, number> }))
  // Charts are charged at the items each source may carry: the negotiated history maxItems, else the list's schema bound.
  const itemsOf = (ref: string) => {
    const [alias, ...fields] = ref.split('.')
    const input = alias !== undefined && Object.hasOwn(manifest.inputs, alias) ? manifest.inputs[alias] : undefined
    if (input?.history) return { items: input.history.maxItems, history: (historyCapabilityKind as Record<string, string>)[input.capability] }
    let schema = input && Object.hasOwn(registry, input.capability) ? registry[input.capability]!.report as unknown : undefined
    for (const field of fields) schema = (schema as { properties?: Record<string, unknown> } | undefined)?.properties?.[field]
    return { items: (schema as { maxItems?: number } | undefined)?.maxItems ?? 0 }
  }
  const charts = branches.flatMap(key => chartsIn(layout[key]!, '/layouts/' + index + '/' + key))
    .map(({ path, chart }) => ({ path, chart: true as const, cost: measureChartCost(chart, itemsOf as never) as unknown as Record<string, number> }))
  scenes.push(...charts)
  const total = scenes.reduce<Record<string, number> | null>((sum, { cost }) =>
    Object.fromEntries(Object.entries(cost).map(([key, value]) => [key, (sum?.[key] ?? 0) + value])), null)
  return { scenes, total }
}
