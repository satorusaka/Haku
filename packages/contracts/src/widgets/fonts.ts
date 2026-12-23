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
export type WidgetFontFamily = 'sans' | 'rounded' | 'serif' | 'mono'
export type WidgetNamedWeight = 'thin' | 'light' | 'regular' | 'medium' | 'semibold' | 'bold' | 'heavy' | 'black'
/** A named weight, or a number on the family's weight axis (1–1000 for sans and rounded). */
export type WidgetFontWeight = WidgetNamedWeight | number
export type WidgetNamedWidth = 'compressed' | 'condensed' | 'normal' | 'expanded'
/** A named width, or a percentage on the width axis (25–151). Only sans and rounded have a width axis. */
export type WidgetFontWidth = WidgetNamedWidth | number
/**
 * Tabular figures all have the same advance, so a changing number does not shift and columns line up. Proportional
 * figures are spaced for reading. Text bound to data and values default to tabular; literal text defaults to
 * proportional. Figures are always lining.
 */
export type WidgetNumerals = 'tabular' | 'proportional'
export type WidgetNamedRoundness = 'none' | 'soft' | 'full'
/**
 * How round the stroke ends and corners are: a name or a number from 0 (square) to 100 (fully round). Only sans and
 * rounded have the axis; sans defaults to 0 and rounded to 100.
 */
export type WidgetRoundness = WidgetNamedRoundness | number
/**
 * `italic` draws Fraunces and Google Sans Code in their true italics and slants Google Sans Flex (its slant axis, 10°).
 * `caseForms` turns on OpenType case-sensitive forms, which centre colons, dashes and brackets on figures and capitals,
 * such as the colon in 10:42.
 */
export type WidgetFont = { family?: WidgetFontFamily; weight?: WidgetFontWeight; width?: WidgetFontWidth; roundness?: WidgetRoundness; numerals?: WidgetNumerals;
  italic?: boolean; caseForms?: boolean }

export const widgetFontWeights: Readonly<Record<WidgetNamedWeight, number>> =
  { thin: 100, light: 300, regular: 400, medium: 500, semibold: 600, bold: 700, heavy: 800, black: 900 }
export const widgetFontWidths: Readonly<Record<WidgetNamedWidth, number>> = { compressed: 50, condensed: 75, normal: 100, expanded: 125 }
export const widgetFontRoundness: Readonly<Record<WidgetNamedRoundness, number>> = { none: 0, soft: 50, full: 100 }
type Range = readonly [number, number]
/** Each family's face and the axis ranges an author may use. Optical size is listed for the host only. */
export const widgetFontFamilies: Readonly<Record<WidgetFontFamily, { face: string; weight: Range; width?: Range; opticalSize?: Range; roundness?: { range: Range; default: number } }>> = {
  sans: { face: 'Google Sans Flex', weight: [1, 1000], width: [25, 151], opticalSize: [6, 144], roundness: { range: [0, 100], default: 0 } },
  rounded: { face: 'Google Sans Flex', weight: [1, 1000], width: [25, 151], opticalSize: [6, 144], roundness: { range: [0, 100], default: 100 } },
  serif: { face: 'Fraunces', weight: [100, 900], opticalSize: [9, 144] },
  mono: { face: 'Google Sans Code', weight: [300, 800] },
}

export const fontFamilySchema = z.enum(['sans', 'rounded', 'serif', 'mono'])
export const fontWeightSchema = z.union([z.enum(['thin', 'light', 'regular', 'medium', 'semibold', 'bold', 'heavy', 'black']), z.int().min(1).max(1000)])
export const fontWidthSchema = z.union([z.enum(['compressed', 'condensed', 'normal', 'expanded']), z.number().min(25).max(151)])
export const numeralsSchema = z.enum(['tabular', 'proportional'])
export const roundnessSchema = z.union([z.enum(['none', 'soft', 'full']), z.int().min(0).max(100)])

export const fontWeight = (weight: WidgetFontWeight): number => typeof weight === 'number' ? weight : widgetFontWeights[weight]
export const fontWidth = (width: WidgetFontWidth): number => typeof width === 'number' ? width : widgetFontWidths[width]
export const fontRoundness = (roundness: WidgetRoundness): number => typeof roundness === 'number' ? roundness : widgetFontRoundness[roundness]

/** Checks a chosen weight, width and roundness against the chosen family. Named steps always fit: the font clamps them. */
export function checkFont(font: WidgetFont & { trim?: 'cap'; leading?: string }, path: string,
  fail: (code: string, path: string, expected: string, actual: string, hint: string) => void) {
  const family = font.family ?? 'sans'
  const axes = widgetFontFamilies[family]
  if (typeof font.weight === 'number' && (font.weight < axes.weight[0] || font.weight > axes.weight[1]))
    fail('FONT_AXIS', path + '/weight', `${axes.weight[0]}–${axes.weight[1]}`, String(font.weight),
      `${axes.face} draws weights ${axes.weight[0]}–${axes.weight[1]}. Use a number in that range or a named weight.`)
  if (font.width !== undefined && !axes.width)
    fail('FONT_AXIS', path + '/width', 'no width', String(font.width), `${axes.face} has no width axis. Remove width or use sans.`)
  if (font.roundness !== undefined && !axes.roundness)
    fail('FONT_AXIS', path + '/roundness', 'no roundness', String(font.roundness), `${axes.face} has no roundness axis. Remove roundness or use sans or rounded.`)
  if (font.trim && font.leading)
    fail('TYPE_TRIM', path + '/leading', 'no leading on trimmed text', font.leading, 'Trimmed text has no line spacing to set. Remove leading or trim.')
}
