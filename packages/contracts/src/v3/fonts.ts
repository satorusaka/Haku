import { z } from 'zod'

/**
 * The runtime's curated type families (doc 28, HAK-255 step 6c). Each is one variable font, so a design is a set of
 * axis values, the way SF has default, rounded, serif and mono designs:
 * - `sans`: Google Sans Flex, the default.
 * - `rounded`: Google Sans Flex with full roundness. It shows most at heavy weights.
 * - `serif`: Fraunces.
 * - `mono`: Google Sans Code.
 * Authors pick weight and width by name or by number inside each family's range. The host sets optical size from the
 * drawn pixel size and never lets an author set it. Custom fonts are not accepted.
 */
export type V3FontFamily = 'sans' | 'rounded' | 'serif' | 'mono'
export type V3NamedWeight = 'thin' | 'light' | 'regular' | 'medium' | 'semibold' | 'bold' | 'heavy' | 'black'
/** A named weight, or a number on the family's weight axis (1–1000 for sans and rounded). */
export type V3FontWeight = V3NamedWeight | number
export type V3NamedWidth = 'compressed' | 'condensed' | 'normal' | 'expanded'
/** A named width, or a percentage on the width axis (25–151). Only sans and rounded have a width axis. */
export type V3FontWidth = V3NamedWidth | number
/**
 * Tabular figures all have the same advance, so a changing number does not shift and columns line up. Proportional
 * figures are spaced for reading. Text bound to data and values default to tabular; literal text defaults to
 * proportional. Figures are always lining.
 */
export type V3Numerals = 'tabular' | 'proportional'
export type V3Font = { family?: V3FontFamily; weight?: V3FontWeight; width?: V3FontWidth; numerals?: V3Numerals }

export const v3FontWeights: Readonly<Record<V3NamedWeight, number>> =
  { thin: 100, light: 300, regular: 400, medium: 500, semibold: 600, bold: 700, heavy: 800, black: 900 }
export const v3FontWidths: Readonly<Record<V3NamedWidth, number>> = { compressed: 50, condensed: 75, normal: 100, expanded: 125 }
type Range = readonly [number, number]
/** Each family's face and the axis ranges an author may use. Optical size is listed for the host only. */
export const v3FontFamilies: Readonly<Record<V3FontFamily, { face: string; weight: Range; width?: Range; opticalSize?: Range }>> = {
  sans: { face: 'Google Sans Flex', weight: [1, 1000], width: [25, 151], opticalSize: [6, 144] },
  rounded: { face: 'Google Sans Flex', weight: [1, 1000], width: [25, 151], opticalSize: [6, 144] },
  serif: { face: 'Fraunces', weight: [100, 900], opticalSize: [9, 144] },
  mono: { face: 'Google Sans Code', weight: [300, 800] },
}

export const fontFamilySchema = z.enum(['sans', 'rounded', 'serif', 'mono'])
export const fontWeightSchema = z.union([z.enum(['thin', 'light', 'regular', 'medium', 'semibold', 'bold', 'heavy', 'black']), z.int().min(1).max(1000)])
export const fontWidthSchema = z.union([z.enum(['compressed', 'condensed', 'normal', 'expanded']), z.number().min(25).max(151)])
export const numeralsSchema = z.enum(['tabular', 'proportional'])

export const fontWeight = (weight: V3FontWeight): number => typeof weight === 'number' ? weight : v3FontWeights[weight]
export const fontWidth = (width: V3FontWidth): number => typeof width === 'number' ? width : v3FontWidths[width]

/** Checks a chosen weight and width against the chosen family. Named steps always fit: the font clamps them. */
export function checkFont(font: V3Font & { trim?: 'cap'; leading?: string }, path: string,
  fail: (code: string, path: string, expected: string, actual: string, hint: string) => void) {
  const family = font.family ?? 'sans'
  const axes = v3FontFamilies[family]
  if (typeof font.weight === 'number' && (font.weight < axes.weight[0] || font.weight > axes.weight[1]))
    fail('FONT_AXIS', path + '/weight', `${axes.weight[0]}–${axes.weight[1]}`, String(font.weight),
      `${axes.face} draws weights ${axes.weight[0]}–${axes.weight[1]}. Use a number in that range or a named weight.`)
  if (font.width !== undefined && !axes.width)
    fail('FONT_AXIS', path + '/width', 'no width', String(font.width), `${axes.face} has no width axis. Remove width or use sans.`)
  if (font.trim && font.leading)
    fail('TYPE_TRIM', path + '/leading', 'no leading on trimmed text', font.leading, 'Trimmed text has no line spacing to set. Remove leading or trim.')
}
