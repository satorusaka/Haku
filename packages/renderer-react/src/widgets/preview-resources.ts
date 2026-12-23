import { standardRegistry, type WidgetManifest, type WidgetPreviewData, type WidgetRegistry } from '@haku/contracts/widgets'
import type { WidgetResource } from './model.ts'

/**
 * One resource per input, ready, complete and with every action its capability offers, so controls and the More button
 * draw as they would on a granted device. The host never sends a preview's intents anywhere.
 */
export function previewResources(manifest: WidgetManifest, data: WidgetPreviewData, registry: WidgetRegistry = standardRegistry): Record<string, WidgetResource> {
  return Object.fromEntries(Object.entries(manifest.inputs).flatMap(([alias, input]) => {
    const report = data.reports[alias]
    if (!report) return []
    const contract = Object.hasOwn(registry, input.capability) ? registry[input.capability] : undefined
    return [[alias, {
      id: 'preview.' + alias, label: manifest.title, capability: input.capability, report, availability: 'ready' as const,
      actions: Object.keys(contract?.actions ?? {}), asOf: new Date(data.now).toISOString(), complete: true,
    }]]
  }))
}
