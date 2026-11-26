import type { GridProfile, Placement } from './display.ts'

export function gridMetrics(profile: GridProfile) {
  const { widthCssPx, heightCssPx, paddingCssPx, gapCssPx, cols, rows } = profile
  return {
    stepX: (widthCssPx - 2 * paddingCssPx + gapCssPx) / cols,
    stepY: (heightCssPx - 2 * paddingCssPx + gapCssPx) / rows,
  }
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
