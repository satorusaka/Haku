import { widgetFootprintCovers } from './footprints.ts'
import type { WidgetAction, WidgetLayout, WidgetManifest, WidgetRegistry } from './types.ts'

const isAction = (value: unknown): value is WidgetAction => !!value && typeof value === 'object'
  && typeof (value as WidgetAction).input === 'string' && typeof (value as WidgetAction).name === 'string'

/** Every action a layout subtree can send: controls, a range's tap, a chip's button, overlays and drawers included. */
export function layoutActions(node: unknown, found: WidgetAction[] = []): WidgetAction[] {
  if (Array.isArray(node)) {
    for (const item of node) layoutActions(item, found)
  } else if (node && typeof node === 'object') {
    for (const [key, value] of Object.entries(node)) {
      if (key === 'action' && isAction(value)) found.push({ input: value.input, name: value.name })
      else layoutActions(value, found)
    }
  }
  return found
}

/**
 * The actions the placed footprints of a widget send to each input, limited to what each input's capability
 * declares, in name order: the grants a publication records (ADR-042, V5). A footprint that is not placed grants nothing.
 */
export function placedGrants(manifest: WidgetManifest, footprints: Iterable<string>, registry: WidgetRegistry): Record<string, string[]> {
  // A range layout grants when any placed size falls inside it (doc 36).
  const placed = [...footprints]
  const layouts: WidgetLayout[] = manifest.layouts.filter(layout => placed.some(size => widgetFootprintCovers(layout.footprint, size)))
  const grants: Record<string, Set<string>> = {}
  // A host-drawn More drawer (HAK-290) sends commands too, from any footprint that is placed.
  const drawer = layouts.length ? (manifest as { drawer?: unknown }).drawer : undefined
  for (const layout of layouts) {
    for (const { input, name } of layoutActions([layout.backdrop, layout.root, layout.ambient, layout.interactive, drawer])) {
      const capability = Object.hasOwn(manifest.inputs, input) ? manifest.inputs[input]!.capability : undefined
      const contract = capability && Object.hasOwn(registry, capability) ? registry[capability] : undefined
      if (contract && Object.hasOwn(contract.actions, name)) (grants[input] ??= new Set()).add(name)
    }
  }
  return Object.fromEntries(Object.entries(grants).map(([input, names]) => [input, [...names].sort()]))
}
