// Displays carry no icon font and only the few glyphs Haku draws itself, yet a widget may show any Material Symbol
// (HAK-297). The server sends each display the drawings its revision and live reports use (HAK-300): a snapshot
// carries every one, and a state frame carries those that appear later. The display keeps them with its cached
// snapshot, so it still draws them offline.
import { isIconName } from '@haku/contracts'
import type { V1IconDrawings } from '@haku/contracts'
import { readIconCatalog } from '@haku/contracts/icon-catalog'

/** A snapshot sends at most this many drawings (about 0.5 KB each), a state frame at most `frameIconLimit`. */
export const snapshotIconLimit = 400
export const frameIconLimit = 64

/**
 * Every icon name in a JSON value: settings, layouts, v3 nodes, option icons in reports. Names are matched by value,
 * wherever they sit, so a widget's own setting keys need no declaration here. A word that happens to be an icon name
 * (a label "home") costs one small drawing.
 */
export function usedIconNames(value: unknown, into = new Set<string>(), depth = 0): Set<string> {
  if (depth > 64) return into
  if (typeof value === 'string') {
    if (value.length <= 64 && isIconName(value)) into.add(value)
  } else if (Array.isArray(value)) {
    for (const item of value) usedIconNames(item, into, depth + 1)
  } else if (value && typeof value === 'object') {
    for (const item of Object.values(value)) usedIconNames(item, into, depth + 1)
  }
  return into
}

/** The drawings for these names, sorted, at most `limit` of them. */
export function iconDrawings(names: Iterable<string>, limit: number): V1IconDrawings {
  const { icons } = readIconCatalog()
  const drawings: V1IconDrawings = {}
  let count = 0
  for (const name of [...names].sort()) {
    if (count >= limit) break
    const drawing = icons[name]
    if (drawing) { drawings[name] = { regular: [...drawing.regular], fill: [...drawing.fill] }; count++ }
  }
  return drawings
}
