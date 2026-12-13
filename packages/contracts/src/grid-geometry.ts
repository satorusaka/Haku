import type { DisplayZoom, GridProfile, Placement } from './display.ts'
import { displayZooms } from './display.ts'

/** Fixed grid spacing for every profile, in CSS px (decided 30 November 2026). */
export const gridPaddingCssPx = 12
export const gridGapCssPx = 8
/** The cell pitch at 100% zoom: the 800 × 480 reference, (800 − 2 × 12 + 8) / 10. */
export const referencePitchCssPx = 78.4
export const gridCellLimits = { min: 2, max: 40 } as const

/**
 * The grid for a screen at a zoom (ADR-028). Each axis is the usable length divided by the target pitch,
 * rounded; one more and one fewer are tried too, and the pair with the squarest cells nearest the target pitch wins.
 * Returns null when no grid between 2 and 40 cells per axis fits.
 */
export function generateGrid(screen: { widthCssPx: number; heightCssPx: number }, zoom: DisplayZoom = 100): GridProfile | null {
  const { widthCssPx, heightCssPx } = screen
  const target = referencePitchCssPx * zoom / 100
  const spanX = widthCssPx - 2 * gridPaddingCssPx + gridGapCssPx
  const spanY = heightCssPx - 2 * gridPaddingCssPx + gridGapCssPx
  const baseCols = Math.round(spanX / target)
  const baseRows = Math.round(spanY / target)
  let best: { cols: number; rows: number; score: number } | null = null
  for (let cols = baseCols - 1; cols <= baseCols + 1; cols++) {
    for (let rows = baseRows - 1; rows <= baseRows + 1; rows++) {
      if (cols < gridCellLimits.min || rows < gridCellLimits.min || cols > gridCellLimits.max || rows > gridCellLimits.max) continue
      const cellWidth = spanX / cols - gridGapCssPx
      const cellHeight = spanY / rows - gridGapCssPx
      if (cellWidth <= 0 || cellHeight <= 0) continue
      const pitch = Math.sqrt((spanX / cols) * (spanY / rows))
      // Squareness counts twice as much as staying near the target pitch.
      const score = 2 * Math.abs(Math.log(cellWidth / cellHeight)) + Math.abs(Math.log(pitch / target))
      if (!best || score < best.score - 1e-9) best = { cols, rows, score }
    }
  }
  if (!best) return null
  return {
    cols: best.cols, rows: best.rows, widthCssPx, heightCssPx,
    paddingCssPx: gridPaddingCssPx, gapCssPx: gridGapCssPx, zoom,
  }
}

/** The zoom steps that give a valid grid on this screen. */
export function availableZooms(screen: { widthCssPx: number; heightCssPx: number }): DisplayZoom[] {
  return displayZooms.filter(zoom => generateGrid(screen, zoom) !== null)
}

/** Whether a stored profile is the grid generated for its screen and zoom. */
export function isGeneratedGrid(profile: GridProfile) {
  const generated = generateGrid(profile, profile.zoom ?? 100)
  return generated !== null && generated.cols === profile.cols && generated.rows === profile.rows
    && generated.paddingCssPx === profile.paddingCssPx && generated.gapCssPx === profile.gapCssPx
}

export function gridMetrics(profile: GridProfile) {
  const { widthCssPx, heightCssPx, paddingCssPx, gapCssPx, cols, rows } = profile
  return {
    stepX: (widthCssPx - 2 * paddingCssPx + gapCssPx) / cols,
    stepY: (heightCssPx - 2 * paddingCssPx + gapCssPx) / rows,
  }
}

/** The pitch the renderer scales type, spacing and touch targets from: the mean of the two steps. */
export function gridPitch(profile: GridProfile) {
  const { stepX, stepY } = gridMetrics(profile)
  return Math.sqrt(stepX * stepY)
}
export function gridRect(profile: GridProfile, placement: Omit<Placement, 'instanceId'>) {
  const { stepX, stepY } = gridMetrics(profile)
  return {
    x: profile.paddingCssPx + placement.col * stepX,
    y: profile.paddingCssPx + placement.row * stepY,
    width: placement.cols * stepX - profile.gapCssPx,
    height: placement.rows * stepY - profile.gapCssPx,
  }
}

export function gridFits(profile: GridProfile, placement: Omit<Placement, 'instanceId'>) {
  const { col, row, cols, rows } = placement
  return [col, row, cols, rows].every(Number.isInteger) && col >= 0 && row >= 0 && cols > 0 && rows > 0
    && col + cols <= profile.cols && row + rows <= profile.rows
}

/**
 * A placement's rectangle on whole CSS pixels, for drawing. Each edge rounds on its own, so neighbours keep a gap that
 * differs by at most a pixel. On a 1366 px wide screen only 100% zoom puts columns on whole pixels; at other zooms, and
 * for rows at most zooms, tiles sat at fractional positions, and Safari drew some of them (and their glass blur) cut off
 * on the right and bottom. Studio's editor keeps the exact gridRect.
 */
export function gridPixelRect(profile: GridProfile, placement: Omit<Placement, 'instanceId'>) {
  const { x, y, width, height } = gridRect(profile, placement)
  const left = Math.round(x), top = Math.round(y)
  return { x: left, y: top, width: Math.round(x + width) - left, height: Math.round(y + height) - top }
}
