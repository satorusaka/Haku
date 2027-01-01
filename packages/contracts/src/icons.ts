// Widgets name icons by their Google Material Symbols Rounded names, such as `thermostat` or `mode_fan` (ADR-037,
// amended 16 December 2026). Any Rounded glyph is valid. The renderer bundles the common ones and gets the rest as data.
//
// An extension may add its own icons (doc 34, HAK-334). They are named `<extension id>:<icon>`, such as
// `satorusaka.sgbus:bus_double_deck`, so they never clash with Material names, which have no colon, or with `haku:`,
// whose prefix has no dot. A name is checked here only for its form: the server checks that an installed extension
// draws it.
import { iconNames } from './icon-names.generated.ts'
import { z } from 'zod'

export { iconNames }
export type MaterialIconName = typeof iconNames[number]
/** An extension's own icon: its extension id, a colon and the icon's name in the extension's icons.json. */
export type ExtensionIconName = `${string}.${string}:${string}`
export type IconName = MaterialIconName | ExtensionIconName

/** The name of one icon inside an extension's icons.json, in Material's own style: `bus_double_deck`. */
export const localIconNamePattern = /^[a-z0-9][a-z0-9_]{0,47}$/
// An extension id (`extensionIdSchema`) with at least one dot, then the icon's own name.
const extensionIconPattern = /^([a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+(?:-[a-z0-9]+)*)+):([a-z0-9][a-z0-9_]{0,47})$/
/** The longest icon name: an 80-character extension id, a colon and a 48-character icon name. */
export const iconNameMaxLength = 129

const known: ReadonlySet<string> = new Set(iconNames)
export const isMaterialIconName = (name: unknown): name is MaterialIconName => typeof name === 'string' && known.has(name)
export const isExtensionIconName = (name: unknown): name is ExtensionIconName =>
  typeof name === 'string' && name.length <= iconNameMaxLength && extensionIconPattern.test(name)
/** A Material Symbols name, or an extension icon's name. An extension icon may still not be installed. */
export const isIconName = (name: unknown): name is IconName => isMaterialIconName(name) || isExtensionIconName(name)

/** The extension id and the icon's own name, or undefined for a Material name. */
export function extensionIconParts(name: string): { extension: string; icon: string } | undefined {
  const match = extensionIconPattern.exec(name)
  return match && name.length <= iconNameMaxLength ? { extension: match[1]!, icon: match[2]! } : undefined
}

/** A Material Symbols Rounded name or an extension's icon. The message stays short: the catalog is too long to list. */
export const iconNameSchema = z.custom<IconName>(isIconName, { error: 'Use a Material Symbols Rounded name, such as mode_fan, or an extension icon, such as acme.pack:robot.' })

/**
 * Every icon name in a JSON value: settings, layouts, widget nodes, option icons in reports. Names are matched by value,
 * wherever they sit, so a widget's own setting keys need no declaration. A word that happens to be a Material name
 * (a label "home") counts too.
 */
export function iconNamesIn(value: unknown, into = new Set<string>(), depth = 0): Set<string> {
  if (depth > 64) return into
  if (typeof value === 'string') {
    if (value.length <= iconNameMaxLength && isIconName(value)) into.add(value)
  } else if (Array.isArray(value)) {
    for (const item of value) iconNamesIn(item, into, depth + 1)
  } else if (value && typeof value === 'object') {
    // An image node's source names an extension's image, which has the same form (HAK-840).
    const image = (value as { type?: unknown }).type === 'image'
    for (const [key, item] of Object.entries(value)) if (!(image && key === 'source')) iconNamesIn(item, into, depth + 1)
  }
  return into
}
