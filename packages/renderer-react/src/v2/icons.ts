import type { V2IconName } from '@haku/contracts'
import { alwaysFilled } from './icon-sources.ts'
import { chromeIconPaths, iconPaths } from './icons.generated.ts'

export type IconWeight = 'regular' | 'fill'
/** A named icon's drawing in both Fill variants: path data on a 24 × 24 grid, filled with currentColor. */
export type IconData = { readonly regular: readonly string[]; readonly fill: readonly string[] }

export const namedIcons: Record<V2IconName, IconData> = iconPaths
export const transportIcons: ReadonlySet<IconData> = new Set(alwaysFilled.map(name => namedIcons[name]))

/** The Display Runtime's own controls: the widget icons plus its chrome and state drawings. */
export const chromeIcons = { ...namedIcons, ...chromeIconPaths } satisfies Record<string, IconData>
export type ChromeIconName = keyof typeof chromeIcons
