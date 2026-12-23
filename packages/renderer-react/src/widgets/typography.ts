import type { CSSProperties } from 'react'
import { fontRoundness, fontWeight, fontWidth, widgetFontFamilies, type WidgetFont, type WidgetNumerals, type WidgetRoundness, type WidgetTypography } from '@haku/contracts/widgets'

/**
 * Weight, width and roundness as CSS. The variable fonts map them onto their axes and clamp them to each family's range.
 * Roundness has no CSS property, so it is the one variation set inline; optical size stays automatic.
 */
export function fontStyle(font?: WidgetFont): CSSProperties {
  const style: CSSProperties = {}
  if (font?.weight !== undefined) style.fontWeight = fontWeight(font.weight)
  if (font?.width !== undefined) style.fontStretch = `${fontWidth(font.width)}%`
  if (font?.roundness !== undefined) style.fontVariationSettings = `'ROND' ${fontRoundness(font.roundness)}`
  if (font?.italic !== undefined) style.fontStyle = font.italic ? 'italic' : 'normal'
  return style
}

/**
 * Optical size for text drawn at `pixels` CSS px, clamped to the family's axis, plus roundness: the author's, or 100 for
 * `rounded`. HTML text gets optical size from the browser, which matches it to the font size; scene text is scaled by
 * the SVG viewBox, so the host sets it from the drawn size.
 */
export function fontVariations(family: WidgetFont['family'], pixels: number | undefined, roundness?: WidgetRoundness): string | undefined {
  const range = widgetFontFamilies[family ?? 'sans'].opticalSize
  const round = roundness !== undefined ? fontRoundness(roundness) : family === 'rounded' ? 100 : undefined
  const axes = [
    ...(range && pixels !== undefined && Number.isFinite(pixels) ? [`'opsz' ${Math.round(Math.min(range[1], Math.max(range[0], pixels)) * 10) / 10}`] : []),
    ...(round !== undefined ? [`'ROND' ${round}`] : []),
  ]
  return axes.length ? axes.join(', ') : undefined
}

/** `numerals` is the host's default for this text: tabular for values and bound text, proportional for literals. */
export function typeAttributes(font?: WidgetTypography, numerals?: WidgetNumerals) {
  const style: Record<string, unknown> = {...fontStyle(font)}
  if (font?.size !== undefined) style['--hw-type-size'] = font.size
  return {
    'data-family':font?.family, 'data-weight':font?.weight === undefined ? undefined : String(font.weight),
    'data-leading':font?.leading, 'data-tracking':font?.tracking, 'data-numerals':font?.numerals ?? numerals,
    'data-case':font?.transform, 'data-trim':font?.trim, 'data-case-forms':font?.caseForms, 'data-italic':font?.italic || undefined, 'data-sized':font?.size!==undefined || undefined,
    style:Object.keys(style).length ? style as CSSProperties : undefined,
  }
}
