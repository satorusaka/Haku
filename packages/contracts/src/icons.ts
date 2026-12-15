// Widgets name icons by their Google Material Symbols Rounded names, such as `thermostat` or `mode_fan` (ADR-037,
// amended 16 December 2026). Any Rounded glyph is valid. The renderer bundles the common ones and gets the rest as data.
import { iconNames } from './icon-names.generated.ts'
import { z } from 'zod'

export { iconNames }
export type IconName = typeof iconNames[number]

const known: ReadonlySet<string> = new Set(iconNames)
export const isIconName = (name: unknown): name is IconName => typeof name === 'string' && known.has(name)

/** A Material Symbols Rounded name. The message stays short: the catalog is too long to list. */
export const iconNameSchema = z.custom<IconName>(isIconName, { error: 'Use a Material Symbols Rounded name, such as mode_fan.' })
