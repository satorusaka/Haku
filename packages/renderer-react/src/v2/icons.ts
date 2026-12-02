// The named icon set (v2IconNames in @haku/contracts): Phosphor Regular and Fill on its 256 grid, inlined at build
// time (icon-sources.ts → icons.generated.ts) so the display loads no icon library.
import type { V2IconName } from '@haku/contracts'
import { chromeIconPaths, iconPaths } from './icons.generated.ts'

export type IconWeight = 'regular' | 'fill'
/** A named icon's drawing in both weights: path data on a 256 × 256 grid, filled with currentColor. */
export type IconData = { readonly regular: readonly string[]; readonly fill: readonly string[] }

export const namedIcons: Record<V2IconName, IconData> = iconPaths

/** The Display Runtime's own controls: the widget icons plus the toolbar's page arrows. */
export const chromeIcons = { ...namedIcons, ...chromeIconPaths } satisfies Record<string, IconData>
export type ChromeIconName = keyof typeof chromeIcons
