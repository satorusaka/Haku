import { useSyncExternalStore } from "react"
import { loadExtensionAssets } from "@/features/extensions/extension-assets"
import { iconsVersion, registerIcons, subscribeIcons, suggestedIcons, type IconData } from "@haku/renderer-react"

/** Every Material Symbols Rounded glyph and Material's categories, built from the pinned package (vite.config.ts). */
type Catalog = { icons: Record<string, IconData>; categories: Record<string, string[]> }

let catalog: Catalog | undefined
let loading: Promise<void> | undefined

/**
 * Loads the whole catalog as its own chunk (about 800 KB compressed, cached by the browser) and registers its drawings,
 * so the picker can offer any icon and previews draw what the Owner picks (HAK-299).
 */
export function loadIconCatalog() {
  void loadExtensionAssets()
  loading ??= import("virtual:haku-icon-catalog").then(module => {
    catalog = module.default as Catalog
    registerIcons(catalog.icons)
  }).catch(() => { loading = undefined })
  return loading
}

/** Haku's own short list, shown before the Owner searches or picks a category. */
export const suggestedIconNames: readonly string[] = [...suggestedIcons].sort()

/** Material's categories a home display uses most, in the order the picker shows them. */
export const homeCategories = ["Home", "Household", "Audio & Video", "Maps", "Transit", "Activities", "Travel"]
/** Where a category sorts: home categories first, the rest after them. */
export const categoryRank = (name: string) => { const index = homeCategories.indexOf(name); return index < 0 ? homeCategories.length : index }

/** The suggestions with icons from home categories first, so the grid opens on lights, doors and climate. */
export function orderSuggested(categories: Readonly<Record<string, readonly string[]>>): readonly string[] {
  const rank = new Map<string, number>()
  for (const [category, names] of Object.entries(categories)) {
    const value = categoryRank(category)
    for (const name of names) rank.set(name, Math.min(rank.get(name) ?? value, value))
  }
  const of = (name: string) => rank.get(name) ?? homeCategories.length + 1
  return [...suggestedIconNames].sort((a, b) => of(a) - of(b) || a.localeCompare(b))
}

export type IconCatalogView = {
  /** Every name the picker can offer: the suggested ones until the catalog has loaded. */
  names: readonly string[]
  /** The suggested names, home categories first once the catalog has loaded. */
  suggested: readonly string[]
  /** Material's categories (Home, Household, Audio & Video…), empty until the catalog has loaded. */
  categories: Readonly<Record<string, readonly string[]>>
  loaded: boolean
}

const before: IconCatalogView = { names: suggestedIconNames, suggested: suggestedIconNames, categories: {}, loaded: false }
let view: { from: Catalog; view: IconCatalogView } | undefined

/** The catalog as the picker reads it, redrawn when it finishes loading. */
export function useIconCatalog(): IconCatalogView {
  useSyncExternalStore(subscribeIcons, iconsVersion, iconsVersion)
  if (!catalog) return before
  if (view?.from !== catalog) {
    view = { from: catalog, view: { names: Object.keys(catalog.icons).sort(), suggested: orderSuggested(catalog.categories), categories: catalog.categories, loaded: true } }
  }
  return view.view
}

/** Whether the name is one the picker suggests before the Owner searches. */
export const isSuggestedIcon = (name: string) => suggestedIconNames.includes(name)

const recentKey = "haku.studio.recentIcons"
const recentLimit = 16

/** The icons this browser picked last, newest first (two rows of the grid). */
export function readRecentIcons(): string[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(recentKey) ?? "[]")
    return Array.isArray(stored) ? stored.filter((name): name is string => typeof name === "string").slice(0, recentLimit) : []
  } catch { return [] }
}

export function rememberRecentIcon(name: string) {
  try {
    localStorage.setItem(recentKey, JSON.stringify([name, ...readRecentIcons().filter(other => other !== name)].slice(0, recentLimit)))
  } catch { /* Private windows may refuse storage; Recent just stays empty. */ }
}

/**
 * Finds icons by name: every word of the query must start a word of the name, so "light" finds `light_group` and
 * `lightbulb` but not `flight`, and "fan mode" finds `mode_fan`. A name pasted from Google's site matches itself first.
 */
export function searchIcons(names: readonly string[], query: string): string[] {
  const words = query.trim().toLowerCase().split(/[\s_-]+/).filter(Boolean)
  if (!words.length) return []
  const joined = words.join("_")
  const rank = (name: string) => name === joined ? 0 : name.startsWith(joined) ? 1 : isSuggestedIcon(name) ? 2 : 3
  return names
    .filter(name => { const parts = name.split("_"); return words.every(word => parts.some(part => part.startsWith(word))) })
    .sort((a, b) => rank(a) - rank(b) || a.split("_").length - b.split("_").length || a.length - b.length || a.localeCompare(b))
}
