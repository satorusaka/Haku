// The data `haku-widget preview` shows: the widget's preview data where it gives some, and otherwise a sample
// generated from each input's report schema.
import { v2SampleValue, v2StandardCapabilities } from '@haku/contracts'
import type { V1RuntimeWidgetState, V2CapabilityRegistry } from '@haku/contracts'
import type { DefinedWidget } from './index.ts'

/** The registry a widget previews against: standard capabilities, its dependencies and its own. */
export function previewCapabilities(widget: DefinedWidget, dependencies: V2CapabilityRegistry = {}): V2CapabilityRegistry {
  const own = Object.fromEntries((widget.capabilities ?? []).map(({ name, ...contract }) => [name, contract]))
  return { ...dependencies, ...own, ...v2StandardCapabilities }
}

/** The runtime state the preview renders a widget with. */
export function previewState({ package: pkg, preview }: DefinedWidget, capabilities: V2CapabilityRegistry, now = new Date()): V1RuntimeWidgetState {
  const contract = (input: string) => {
    const name = pkg.inputs[input]?.capability ?? ''
    return Object.hasOwn(capabilities, name) ? capabilities[name] : undefined
  }
  const inputs = Object.fromEntries(Object.keys(pkg.inputs).map(key => {
    const value = preview?.inputs?.[key] ?? (contract(key) ? v2SampleValue(contract(key)!.report, key) : undefined)
    return [key, value === undefined
      ? { availability: 'unavailable' as const, value: null, receivedAt: null }
      : { availability: 'ready' as const, value: value as Record<string, unknown>, receivedAt: now.toISOString() }]
  }))
  const actions = preview?.actions ?? Object.fromEntries(Object.keys(pkg.inputs).map(key => [key, Object.keys(contract(key)?.actions ?? {})]))
  return {
    instanceId: pkg.key,
    inputs: inputs as V1RuntimeWidgetState['inputs'],
    availableActions: Object.entries(actions).flatMap(([inputKey, names]) => names.map(action => ({ inputKey, action }))).slice(0, 16),
  }
}
