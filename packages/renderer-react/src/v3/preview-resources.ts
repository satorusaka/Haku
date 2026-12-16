import { standardRegistry, type V3Manifest, type V3PreviewData, type V3Registry } from '@haku/contracts/v3'
import type { V3Resource } from './model.ts'

/**
 * One resource per input, ready, complete and with every action its capability offers, so controls and the More button
 * draw as they would on a granted device. The host never sends a preview's intents anywhere.
 */
export function previewResources(manifest: V3Manifest, data: V3PreviewData, registry: V3Registry = standardRegistry): Record<string, V3Resource> {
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
