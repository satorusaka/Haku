import { v2StandardCapabilities, type V1Binding } from "@haku/contracts"
import type { WidgetManifest } from "@haku/contracts/widgets"
import type { CatalogEntry } from "./catalog"
import type { DraftWidget } from "./model"
import { presetSuggests } from "./preset-suggestion"
import { bindResource, type BindableLight } from "./widget-inspector"

type Input = WidgetManifest["inputs"][string]

/**
 * The resource an input of a new widget starts with (HAK-665): the one its extension marked as the default, else the
 * only one that matches. Nothing when there is a choice to make: several match and none, or more than one, is marked.
 * A mark counts only for a capability its extension defines: any integration can offer a standard one, and none speaks
 * for the others. An optional input is left alone unless there is a mark, as the widget is complete without it.
 */
export function startingResource({ capability, optional }: Pick<Input, "capability" | "optional">, resources: readonly BindableLight[],
  suits?: (item: BindableLight) => boolean): BindableLight | undefined {
  const matches = resources.filter(item => item.capabilities.includes(capability) && item.availability !== "retired")
  const marked = Object.hasOwn(v2StandardCapabilities, capability) ? [] : matches.filter(item => item.default)
  if (marked.length) return marked.length === 1 ? marked[0] : undefined
  const [only] = matches
  return matches.length === 1 && only && !optional && (!suits || suits(only)) ? only : undefined
}

/**
 * A new widget with its unbound inputs filled where there is nothing to choose, as if the person had picked them: the
 * binding is the widget's own, so a resource that appears later changes nothing. Inputs that follow the household keep
 * following it. Two inputs never start with the same resource, and `presented`, a cover's input its event fills, is left.
 * `installed` is the widget as the catalog has it: a preset's own entry no longer carries the hints of what suits it.
 */
export function withStartingResources(widget: DraftWidget, entry: CatalogEntry, resources: readonly BindableLight[],
  { installed = entry, presented }: { installed?: CatalogEntry; presented?: string } = {}): DraftWidget {
  const icons = new Set(Object.entries(entry.manifest.settings).flatMap(([key, declaration]) => declaration.kind === "icon" ? [key] : []))
  const used = new Set<string>()
  return Object.entries(entry.manifest.inputs).reduce((next, [key, input]) => {
    if (key === presented || next.bindings[key]) return next
    const found = startingResource(input, resources, presetSuggests(installed, widget, key, input.capability))
    if (!found || used.has(found.id)) return next
    used.add(found.id)
    const binding: V1Binding = input.multiple ? [found.id] : found.id
    return bindResource(next, entry, resources, key, binding, icons)
  }, widget)
}
