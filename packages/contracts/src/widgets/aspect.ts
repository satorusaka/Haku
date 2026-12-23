import type { WidgetAspect } from './types.ts'

/** An image's `aspect` as a width-to-height number, or undefined when it isn't a ratio between 1:10 and 10:1 (HAK-356). */
export function widgetAspectRatio(aspect: WidgetAspect | undefined): number | undefined {
  if (aspect === undefined) return undefined
  const match = typeof aspect === 'string' ? /^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(aspect) : undefined
  const ratio = typeof aspect === 'number' ? aspect : match ? Number(match[1]) / Number(match[2]) : NaN
  return Number.isFinite(ratio) && ratio >= 0.1 && ratio <= 10 ? ratio : undefined
}
