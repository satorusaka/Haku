import type { GridProfile, Placement } from './display.ts'
import { overlaps } from './display.ts'
import { gridFits } from './grid-geometry.ts'
import type { V1Configuration } from './v1-publication.ts'
import { pageProfile, pageZoomAvailable, remapPages } from './page-grid.ts'

type Orientation = V1Configuration['defaultOrientation']

/**
 * Moves placements onto a new grid when a display is recalibrated (ADR-028). Widgets keep their footprint, since a
 * footprint is a layout the widget declares. Positions scale with the grid so a layout keeps its shape, and a widget
 * that would clash or no longer fits takes the nearest free spot; only a widget with no room left is unplaced.
 * Without a previous grid, or when the grid is unchanged, positions stay as they are.
 */
export function remapPlacements(placements: readonly Placement[], from: Pick<GridProfile, 'cols' | 'rows'> | undefined, to: GridProfile) {
  const scaleX = from && from.cols !== to.cols ? to.cols / from.cols : 1
  const scaleY = from && from.rows !== to.rows ? to.rows / from.rows : 1
  const wanted = placements.map(placement => {
    const col = Math.max(0, Math.min(Math.round(placement.col * scaleX), to.cols - placement.cols))
    const row = Math.max(0, Math.min(Math.round(placement.row * scaleY), to.rows - placement.rows))
    return { ...placement, col, row }
  })
  const kept: Placement[] = []
  const unplaced: string[] = []
  // Top-left first, so the layout settles in reading order.
  const order = wanted.map((_, index) => index).sort((a, b) => wanted[a]!.row - wanted[b]!.row || wanted[a]!.col - wanted[b]!.col || a - b)
  const placed = new Map<number, Placement>()
  for (const index of order) {
    const spot = nearestFree(wanted[index]!, kept, to)
    if (spot) { kept.push(spot); placed.set(index, spot) } else unplaced.push(wanted[index]!.instanceId)
  }
  // Keep the original order of the layout for the ones that stay.
  return { placements: wanted.flatMap((_, index) => placed.has(index) ? [placed.get(index)!] : []), unplaced }
}

function nearestFree(wanted: Placement, taken: readonly Placement[], grid: GridProfile): Placement | null {
  const free = (candidate: Placement) => gridFits(grid, candidate) && !taken.some(other => overlaps(candidate, other))
  if (free(wanted)) return wanted
  let best: Placement | null = null
  let bestDistance = Infinity
  for (let row = 0; row + wanted.rows <= grid.rows; row++) {
    for (let col = 0; col + wanted.cols <= grid.cols; col++) {
      const candidate = { ...wanted, col, row }
      const distance = Math.hypot(col - wanted.col, row - wanted.row)
      if (distance < bestDistance && free(candidate)) { best = candidate; bestDistance = distance }
    }
  }
  return best
}

/**
 * A configuration with a new grid for one orientation, as calibration makes it: every page's layout for that
 * orientation is remapped onto its grid (a page with its own zoom gets the grid for its zoom on the new screen), and the
 * first measured screen becomes the default orientation.
 */
export function withProfile(configuration: V1Configuration, orientation: Orientation, profile: GridProfile) {
  const next: V1Configuration = {
    ...configuration,
    // A display calibrated in its other orientation keeps its default.
    defaultOrientation: configuration.profiles[configuration.defaultOrientation] ? configuration.defaultOrientation : orientation,
    profiles: { ...configuration.profiles, [orientation]: profile },
  }
  // A page zoom the new screen has no grid for is dropped, so the page follows the display.
  next.pages = next.pages.map(page => {
    if (page.zoom === undefined || pageZoomAvailable(next, page.zoom)) return page
    const { zoom: _, ...rest } = page
    return rest
  })
  // A page without a layout for a newly measured orientation starts from its other one, so it never publishes blank.
  const other: Orientation = orientation === 'landscape' ? 'portrait' : 'landscape'
  let left = 0
  next.pages = next.pages.map((page, index) => {
    if (page.layouts[orientation]) return page
    const to = pageProfile(next, page, orientation)!
    const from = pageProfile(configuration, configuration.pages[index]!, other)
    const { placements, unplaced } = remapPlacements(from ? page.layouts[other]?.placements ?? [] : [], from, to)
    left += unplaced.length
    return { ...page, layouts: { ...page.layouts, [orientation]: { type: 'grid' as const, placements } } }
  })
  const result = remapPages(configuration, next)
  return { configuration: result.configuration, unplaced: left + (result.unplaced[orientation] ?? 0) }
}

/**
 * A configuration moved to the other orientation, as calibrating a screen of a new shape makes it: every page's layout
 * for the old orientation becomes its layout for the new one, remapped onto the new grid, and the old orientation is
 * dropped. The new one becomes the default. Only widgets with no room left are unplaced.
 */
export function switchedProfile(configuration: V1Configuration, orientation: Orientation, profile: GridProfile) {
  const from: Orientation = orientation === 'landscape' ? 'portrait' : 'landscape'
  const previous = configuration.profiles[from]
  if (!previous) return withProfile(configuration, orientation, profile)
  // The old layouts and grid under the new orientation's name, so withProfile remaps them like a size change.
  const turned: V1Configuration = {
    ...configuration,
    defaultOrientation: orientation,
    profiles: { [orientation]: previous },
    pages: configuration.pages.map(page => {
      const { [from]: layout, ...rest } = page.layouts
      return { ...page, layouts: layout ? { ...rest, [orientation]: layout } : rest }
    }),
  }
  return withProfile(turned, orientation, profile)
}
