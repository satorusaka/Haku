import type { V2IconName } from '@haku/contracts'
import { chromeIconPaths, iconPaths } from './icons.generated.ts'

export type IconWeight = 'regular' | 'fill'
/** A named icon's drawing in both Fill variants: path data on a 24 × 24 grid, filled with currentColor. */
export type IconData = { readonly regular: readonly string[]; readonly fill: readonly string[] }

export const namedIcons: Record<V2IconName, IconData> = iconPaths
// Match the previous transport's visible height at a 24 px icon size. These square crops preserve Material's proportions.
export const transportIconViewBoxes: ReadonlyMap<IconData, string> = new Map([
  [namedIcons.play, '4.4 4.4 15.2 15.2'],
  [namedIcons.pause, '2.665 2.665 18.67 18.67'],
  [namedIcons.previous, '4 4 16 16'],
  [namedIcons.next, '4 4 16 16'],
])

/** The Display Runtime's own controls: the widget icons plus its chrome and state drawings. */
export const chromeIcons = { ...namedIcons, ...chromeIconPaths } satisfies Record<string, IconData>
export type ChromeIconName = keyof typeof chromeIcons
