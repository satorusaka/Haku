// Displays carry no icon font and only the few glyphs Haku draws itself, yet a widget may show any Material Symbol
// (HAK-297) or an icon an installed extension adds (doc 34, HAK-335). The server sends each display the drawings its
// revision and live reports use (HAK-300): a snapshot carries every one, and a state frame carries those that appear
// later. The display keeps them with its cached snapshot, so it still draws them offline.
import { iconDrawingOf, iconNamesIn, isExtensionIconName } from '@haku/contracts'
import type { ExtensionIcon, V1IconDrawings } from '@haku/contracts'
import { readIconCatalog } from '@haku/contracts/icon-catalog'
import type { Pool, PoolClient } from 'pg'

/** A snapshot sends at most this many drawings (about 0.5 KB each), a state frame at most `frameIconLimit`. */
export const snapshotIconLimit = 400
export const frameIconLimit = 64

/** Every icon name in a JSON value: settings, layouts, nodes, option icons in reports. */
export const usedIconNames = (value: unknown, into?: Set<string>) => iconNamesIn(value, into)

/** An installed extension's icon, with the extension it comes from. */
export type InstalledIcon = ExtensionIcon & { extensionId: string; extensionTitle: string }
/** The icons of every active extension release, by full name (`<extension id>:<icon>`). */
export type ExtensionIcons = ReadonlyMap<string, InstalledIcon>

// A release's icons never change once stored, so they are read once per release and kept.
const releases = new Map<string, { title: string; key: string; icons: Record<string, ExtensionIcon> }>()

/** The icons of the extensions that are active now. Reads only releases it hasn't read before. */
export async function readExtensionIcons(db: Pool | PoolClient): Promise<ExtensionIcons> {
  const { rows } = await db.query<{ id: string; key: string; version: string }>(`
    SELECT extension.id, extension.package_key AS key, extension.active_version AS version
    FROM haku_v1.extensions AS extension JOIN haku_v1.extension_releases AS release
      ON release.extension_id = extension.id AND release.version = extension.active_version
    WHERE release.icons IS NOT NULL
  `)
  const cacheKey = (row: { id: string; version: string }) => `${row.id}@${row.version}`
  const missing = rows.filter(row => !releases.has(cacheKey(row)))
  if (missing.length) {
    const { rows: loaded } = await db.query<{ id: string; version: string; title: string; icons: Record<string, ExtensionIcon> }>(`
      SELECT extension_id AS id, version, manifest ->> 'title' AS title, icons FROM haku_v1.extension_releases
      WHERE (extension_id, version) IN (SELECT * FROM unnest($1::uuid[], $2::text[]))
    `, [missing.map(row => row.id), missing.map(row => row.version)])
    const keys = new Map(missing.map(row => [cacheKey(row), row.key]))
    for (const row of loaded) releases.set(cacheKey(row), { title: row.title, key: keys.get(cacheKey(row))!, icons: row.icons })
  }
  const icons = new Map<string, InstalledIcon>()
  for (const row of rows) {
    const release = releases.get(cacheKey(row))
    if (!release) continue
    for (const [name, icon] of Object.entries(release.icons)) icons.set(`${row.key}:${name}`, { ...icon, extensionId: row.id, extensionTitle: release.title })
  }
  return icons
}

/** The drawings for these names, sorted, at most `limit` of them. A name no catalog or extension draws is left out. */
export function iconDrawings(names: Iterable<string>, limit: number, extensions: ExtensionIcons = new Map()): V1IconDrawings {
  const { icons } = readIconCatalog()
  const drawings: V1IconDrawings = {}
  let count = 0
  for (const name of [...names].sort()) {
    if (count >= limit) break
    const drawing = icons[name] ?? extensions.get(name)
    if (drawing) { drawings[name] = iconDrawingOf(drawing); count++ }
  }
  return drawings
}

/**
 * The value without settings that name an extension icon no installed extension draws, such as one an update took
 * away. The widget then shows its own default icon, as if the Owner had never picked one (doc 34 §9). An entry of an
 * option-icon map goes the same way. Returns the same object when nothing goes.
 */
export function withoutMissingIcons<T>(value: T, extensions: ExtensionIcons): T {
  const missing = (item: unknown) => isExtensionIconName(item) && !extensions.has(item)
  if (![...iconNamesIn(value)].some(missing)) return value
  const strip = (settings: Record<string, unknown>) => {
    const kept: Record<string, unknown> = {}
    for (const [key, setting] of Object.entries(settings)) {
      if (missing(setting)) continue
      if (setting && typeof setting === 'object' && !Array.isArray(setting) && Object.values(setting).some(missing)) {
        kept[key] = Object.fromEntries(Object.entries(setting).filter(([, item]) => !missing(item)))
      } else kept[key] = setting
    }
    return kept
  }
  const walk = (item: unknown, depth: number): unknown => {
    if (depth > 32 || !item || typeof item !== 'object') return item
    if (Array.isArray(item)) return item.map(entry => walk(entry, depth + 1))
    return Object.fromEntries(Object.entries(item).map(([key, entry]) =>
      [key, key === 'settings' && entry && typeof entry === 'object' && !Array.isArray(entry) ? strip(entry as Record<string, unknown>) : walk(entry, depth + 1)]))
  }
  return walk(value, 0) as T
}
