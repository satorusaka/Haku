import { extensionsV1 } from "@haku/browser/v1"
import type { V1ExtensionIconList } from "@haku/contracts"
import { registerIcons, registerImages } from "@haku/renderer-react"
import { useSyncExternalStore } from "react"

export type ExtensionIconEntry = V1ExtensionIconList["items"][number]

let icons: readonly ExtensionIconEntry[] = []
let loading: Promise<void> | undefined
const listeners = new Set<() => void>()

/**
 * Loads the icons and images installed extensions add (doc 34) and registers them with the renderer, so previews draw
 * them and the icon picker offers the icons. Loaded once; `reloadExtensionAssets` after an install, update or removal.
 */
export function loadExtensionAssets() {
  loading ??= Promise.all([extensionsV1.icons(), extensionsV1.images()]).then(([list, { images }]) => {
    registerIcons(list.items.map(({ name, regular, fill }) => [name, { regular, fill }] as const))
    registerImages(images)
    icons = list.items
    for (const listener of listeners) listener()
  }).catch(() => { loading = undefined })
  return loading
}

export function reloadExtensionAssets() {
  loading = undefined
  return loadExtensionAssets()
}

/** The extension icons the picker offers, sorted by name; empty until loaded. */
export const extensionIcons = () => icons
export const subscribeExtensionIcons = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } }

/** The extension icons, redrawn when they load. */
export const useExtensionIcons = () => useSyncExternalStore(subscribeExtensionIcons, extensionIcons, extensionIcons)

/** Extension icons whose label, keywords or name hold every word, best first. */
export function searchExtensionIcons(items: readonly ExtensionIconEntry[], query: string): string[] {
  const words = query.trim().toLowerCase().split(/[\s_-]+/).filter(Boolean)
  if (!words.length) return []
  const terms = (item: ExtensionIconEntry) => [...item.label.toLowerCase().split(/\s+/), ...item.keywords.map(word => word.toLowerCase()), ...item.name.slice(item.name.indexOf(":") + 1).split("_")]
  return items.filter(item => { const parts = terms(item); return words.every(word => parts.some(part => part.startsWith(word))) })
    .sort((a, b) => Number(!a.label.toLowerCase().startsWith(words[0]!)) - Number(!b.label.toLowerCase().startsWith(words[0]!)) || a.label.localeCompare(b.label))
    .map(item => item.name)
}
