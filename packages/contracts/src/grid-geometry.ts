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
