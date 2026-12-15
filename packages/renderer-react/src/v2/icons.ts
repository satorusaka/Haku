import { bundledIconPaths } from './icons.generated.ts'

export type IconWeight = 'regular' | 'fill'
/** A named icon's drawing in both Fill variants: path data on a 24 × 24 grid, filled with currentColor. */
export type IconData = { readonly regular: readonly string[]; readonly fill: readonly string[] }

/** The Material Symbols the renderer bundles: the suggested icons and its own controls, by Material Symbols name. */
export const namedIcons: { readonly [name in BundledIconName]: IconData } = bundledIconPaths
export type BundledIconName = keyof typeof bundledIconPaths

/**
 * The drawing for any Material Symbols name, or undefined when this renderer has no data for it yet. Any Rounded name
 * is valid in a widget; the bundled ones always draw.
 */
export const iconData = (name: unknown): IconData | undefined =>
  typeof name === 'string' && Object.hasOwn(namedIcons, name) ? namedIcons[name as BundledIconName] : undefined

// Match the previous transport's visible height at a 24 px icon size. These square crops preserve Material's proportions.
export const transportIconViewBoxes: ReadonlyMap<IconData, string> = new Map([
  [namedIcons.play_arrow, '4.4 4.4 15.2 15.2'],
  [namedIcons.pause, '2.665 2.665 18.67 18.67'],
  [namedIcons.skip_previous, '4 4 16 16'],
  [namedIcons.skip_next, '4 4 16 16'],
])
