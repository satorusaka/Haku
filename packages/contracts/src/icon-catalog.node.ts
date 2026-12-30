// The whole Material Symbols Rounded catalog, read from the pinned Iconify package (Apache-2.0). Node only: the icon
// generator, Studio's build (its picker loads the catalog as a chunk) and the server (it sends displays the drawings
// they need) share it, so every one of them agrees on the names and the artwork (ADR-037, HAK-297).
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

/** One glyph's SVG path data at both weights, in a 24 × 24 viewBox (the renderer's `IconData`). */
export type IconDrawing = { readonly regular: readonly string[]; readonly fill: readonly string[] }

type Icon = { body: string; left?: number; top?: number; width?: number; height?: number; rotate?: number; hFlip?: boolean; vFlip?: boolean }
type Collection = Pick<Icon, 'width' | 'height'> & {
  icons: Record<string, Icon>
  aliases?: Record<string, Partial<Icon> & { parent: string }>
}
type Metadata = { categories?: Record<string, string[]> }

export type IconCatalog = {
  /** The pinned @iconify-json/material-symbols release. */
  version: string
  /** Every Rounded glyph by its Material Symbols name, in Google's spelling. */
  icons: Record<string, IconDrawing>
  /** Material's own categories (Home, Household, Audio & Video…), each a sorted list of names. */
  categories: Record<string, string[]>
}

const { resolve } = createRequire(import.meta.url)
// Not `require`, which would keep the package's whole 8 MB, mostly other styles, for as long as the server runs.
const read = (path: string): unknown => JSON.parse(readFileSync(resolve(path), 'utf8'))

// Iconify spells Google's names in kebab case. Haku uses Google's own spelling: `mode_fan`, `3d_rotation`.
const iconify = (name: string) => name.replace(/_/g, '-')
const google = (name: string) => name.replace(/-/g, '_')

let cached: IconCatalog | undefined

/** Reads and indexes the catalog once (about 4 MB of path data). */
export function readIconCatalog(): IconCatalog {
  if (cached) return cached
  const { version } = read('@iconify-json/material-symbols/package.json') as { version: string }
  const collection = read('@iconify-json/material-symbols/icons.json') as Collection
  const metadata = read('@iconify-json/material-symbols/metadata.json') as Metadata
  const known = new Set([...Object.keys(collection.icons), ...Object.keys(collection.aliases ?? {})])

  function resolveIcon(name: string, seen = new Set<string>()): Icon {
    if (collection.icons[name]) return collection.icons[name]
    const alias = collection.aliases?.[name]
    if (!alias || seen.has(name)) throw new Error(`Missing icon or circular alias: ${name}`)
    seen.add(name)
    const { parent, ...overrides } = alias
    return { ...resolveIcon(parent, seen), ...overrides }
  }
  function paths(name: string) {
    const icon = resolveIcon(name)
    if ((icon.width ?? collection.width) !== 24 || (icon.height ?? collection.height) !== 24
      || icon.left || icon.top || icon.rotate || icon.hFlip || icon.vFlip) {
      throw new Error(`${name} must use an untransformed 24 × 24 viewBox`)
    }
    const path = /<path (?:fill="currentColor" )?d="([Mm][\d.,\sA-Za-z+\-]+)"\s*\/>/g
    const found = [...icon.body.matchAll(path)]
    if (!found.length || icon.body.replace(path, '').trim()) throw new Error(`${name} contains unsupported SVG artwork`)
    return found.map(match => match[1]!)
  }

  const icons: Record<string, IconDrawing> = {}
  const names = [...known].filter(name => name.endsWith('-rounded') && !name.endsWith('-outline-rounded'))
    .map(name => google(name.slice(0, -'-rounded'.length))).sort()
  for (const name of names) {
    let fill: string[]
    try { fill = paths(`${iconify(name)}-rounded`) } catch { continue }
    // A glyph with no outline variant draws the same at Fill 0 and Fill 1.
    const outline = `${iconify(name)}-outline-rounded`
    icons[name] = { regular: known.has(outline) ? paths(outline) : fill, fill }
  }

  const categories: Record<string, string[]> = {}
  for (const [category, members] of Object.entries(metadata.categories ?? {})) {
    const inCategory = new Set<string>()
    for (const member of members) {
      const base = google(member.replace(/-(?:outline-rounded|outline-sharp|outline|rounded|sharp)$/, ''))
      if (Object.hasOwn(icons, base)) inCategory.add(base)
    }
    categories[category] = [...inCategory].sort()
  }
  cached = { version, icons, categories }
  return cached
}
