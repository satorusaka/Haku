import type { CSSProperties } from 'react'
import { fontWeight, fontWidth, v3FontFamilies, type V3Font, type V3Numerals, type V3Typography } from '@haku/contracts/v3'

/** Weight and width as CSS. The variable fonts map them onto their axes and clamp them to each family's range. */
export function fontStyle(font?: V3Font): CSSProperties {
  const style: CSSProperties = {}
  if (font?.weight !== undefined) style.fontWeight = fontWeight(font.weight)
  if (font?.width !== undefined) style.fontStretch = `${fontWidth(font.width)}%`
  return style
}

/**
 * Optical size for text drawn at `pixels` CSS px, clamped to the family's axis, plus roundness for `rounded`. HTML text
 * gets optical size from the browser, which matches it to the font size; scene text is scaled by the SVG viewBox, so
 * the host sets it from the drawn size.
 */
export function fontVariations(family: V3Font['family'], pixels: number | undefined): string | undefined {
  const range = v3FontFamilies[family ?? 'sans'].opticalSize
  const axes = [
    ...(range && pixels !== undefined && Number.isFinite(pixels) ? [`'opsz' ${Math.round(Math.min(range[1], Math.max(range[0], pixels)) * 10) / 10}`] : []),
    ...(family === 'rounded' ? [`'ROND' 100`] : []),
  ]
  return axes.length ? axes.join(', ') : undefined
}

/** `numerals` is the host's default for this text: tabular for values and bound text, proportional for literals. */
export function typeAttributes(font?: V3Typography, numerals?: V3Numerals) {
  const style: Record<string, unknown> = {...fontStyle(font)}
  if (font?.size !== undefined) style['--hv3-type-size'] = font.size
  return {
    'data-family':font?.family, 'data-weight':font?.weight === undefined ? undefined : String(font.weight),
    'data-leading':font?.leading, 'data-tracking':font?.tracking, 'data-numerals':font?.numerals ?? numerals,
    'data-case':font?.transform, 'data-trim':font?.trim, 'data-sized':font?.size!==undefined || undefined,
    style:Object.keys(style).length ? style as CSSProperties : undefined,
  }
}
