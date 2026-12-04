// Target-size guidance (ADR-032, HAK-139): a target aims for one grid cell (1u) and never drops below 44 CSS px; three
// targets in 2u are fine. The SDK preview measures each layout and warns; validation never rejects on size.
import { targetFits, targetFloor } from '@haku/contracts'

export { targetFloor, targetRowsFit } from '@haku/contracts'

export type TargetRect = { left: number; top: number; width: number; height: number }

/**
 * Warnings for a layout's targets, measured in CSS px. `cell` is the 1u cell size and `scale` the zoom (1 at 100%).
 * A target below the floor, a target that runs outside its tile, or a row packing more than three targets per 2u
 * (with a little grace for the tile's inset) gets a warning.
 */
export function targetWarnings(tile: TargetRect, targets: TargetRect[], cell: number, scale = 1): string[] {
  const warnings: string[] = []
  const px = (value: number) => Math.round(value / scale)
  targets.forEach((target, index) => {
    const name = `Target ${index + 1}`
    if (!targetFits(target.width, target.height)) {
      const cssPx = (value: number) => Number(value.toFixed(2))
      warnings.push(`${name} is ${cssPx(target.width)} × ${cssPx(target.height)} px, under the ${targetFloor} px floor.`)
    }
    const outside = target.left < tile.left - 0.5 || target.top < tile.top - 0.5
      || target.left + target.width > tile.left + tile.width + 0.5 || target.top + target.height > tile.top + tile.height + 0.5
    if (outside) warnings.push(`${name} runs outside the tile.`)
  })
  // Rows: targets whose vertical centres line up.
  const rows = new Map<number, TargetRect[]>()
  for (const target of targets) {
    const centre = Math.round((target.top + target.height / 2) / 4)
    rows.set(centre, [...(rows.get(centre) ?? []), target])
  }
  for (const row of rows.values()) {
    if (row.length < 2) continue
    const span = Math.max(...row.map(t => t.left + t.width)) - Math.min(...row.map(t => t.left))
    const allowed = 3 * (span / (2 * cell + 8 * scale)) * 1.08
    if (row.length > Math.max(3, allowed)) {
      warnings.push(`${row.length} targets share ${px(span)} px; the 1u guideline allows about three in 2u.`)
    }
  }
  return warnings
}

/** Measures the targets inside rendered widget articles (`.hd2`), for the preview. */
export function measureTargets(article: Element, cell: number, scale = 1): string[] {
  const rect = (element: Element): TargetRect => {
    const r = element.getBoundingClientRect()
    return { left: r.left, top: r.top, width: r.width, height: r.height }
  }
  const targets = Array.from(article.querySelectorAll('.hd2-button, .hd2-half, .hd2-toggle, .hd2-slider, .hd2-stepper button, .hd2-segment'))
  return targetWarnings(rect(article), targets.map(rect), cell, scale)
}
