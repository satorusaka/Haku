import type { GridProfile, Placement } from './display.ts'
import { overlaps } from './display.ts'
import { generateGrid, gridFits } from './grid-geometry.ts'
import type { V1Configuration, V1DraftParking } from './v1-publication.ts'
import { pageProfile, pageZoomAvailable, remapPages, type LeftOut } from './page-grid.ts'

type Orientation = V1Configuration['defaultOrientation']

/**
 * Moves placements onto a new grid when a display is recalibrated (ADR-028). Widgets keep their footprint, since a
 * footprint is a layout the widget declares. Positions scale with the grid so a layout keeps its shape, and a widget
 * that would clash or no longer fits takes the nearest free spot. When that leaves a widget out, the page is packed
 * again with its largest widgets first, and only widgets with no room even then are left out.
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
  // Top-left first, so the layout settles in reading order.
  const reading = wanted.map((_, index) => index).sort((a, b) => wanted[a]!.row - wanted[b]!.row || wanted[a]!.col - wanted[b]!.col || a - b)
  let placed = settle(wanted, reading, to)
  if (placed.size < wanted.length) {
    const area = (index: number) => wanted[index]!.cols * wanted[index]!.rows
    const largest = [...reading].sort((a, b) => area(b) - area(a))
    const corner = wanted.map(placement => ({ ...placement, col: 0, row: 0 }))
    // Near where they were if that is enough, else packed from the top left.
    for (const spots of [wanted, corner]) {
      const packed = settle(spots, largest, to)
      if (packed.size > placed.size) placed = packed
      if (placed.size === wanted.length) break
    }
  }
  // Keep the original order of the layout for the ones that stay.
  return {
    placements: wanted.flatMap((_, index) => placed.has(index) ? [placed.get(index)!] : []),
    unplaced: placements.filter((_, index) => !placed.has(index)),
  }
}

function settle(wanted: readonly Placement[], order: readonly number[], grid: GridProfile) {
  const placed = new Map<number, Placement>()
  for (const index of order) {
    const spot = nearestFree(wanted[index]!, [...placed.values()], grid)
    if (spot) placed.set(index, spot)
  }
  return placed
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
  // A page zoom the new screen has no grid for, or no room for on a Full Page, is dropped, so the page follows the display.
  next.pages = next.pages.map(page => {
    if (page.zoom === undefined || pageZoomAvailable(next, page.zoom, Boolean(page.fullPage))) return page
    const { zoom: _, ...rest } = page
    return rest
  })
  // A page without a layout for a newly measured orientation starts from its other one, so it never publishes blank.
  const other: Orientation = orientation === 'landscape' ? 'portrait' : 'landscape'
  const left: LeftOut[] = []
  next.pages = next.pages.map((page, index) => {
    if (page.layouts[orientation]) return page
    const to = pageProfile(next, page, orientation)!
    const from = pageProfile(configuration, configuration.pages[index]!, other)
    const { placements, unplaced } = remapPlacements(from ? page.layouts[other]?.placements ?? [] : [], from, to)
    left.push(...unplaced.map(({ instanceId, cols, rows }) => ({ instanceId, orientation, cols, rows })))
    return { ...page, layouts: { ...page.layouts, [orientation]: { type: 'grid' as const, placements } } }
  })
  const result = remapPages(configuration, next)
  return { configuration: result.configuration, leftOut: [...left, ...result.leftOut] }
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

type Screen = { widthCssPx: number; heightCssPx: number }

/**
 * Calibration (ADR-028): a configuration refitted to a measured screen. It takes the grid generated for that screen, in
 * the orientation its shape suggests, at that orientation's zoom (100% for a new one). A screen of a shape it has no
 * layout for, while it has one for the other shape, switches it to the new shape by default: its pages move onto the
 * new grid and the old layout goes. `add` keeps both layouts instead, for a screen that rotates, and the new one starts
 * from the old. Null when no grid fits the screen.
 */
export function calibratedConfiguration(configuration: V1Configuration, screen: Screen, layouts: 'switch' | 'add' = 'switch') {
  const orientation: Orientation = screen.widthCssPx >= screen.heightCssPx ? 'landscape' : 'portrait'
  const other: Orientation = orientation === 'landscape' ? 'portrait' : 'landscape'
  const switching = layouts === 'switch' && !configuration.profiles[orientation] && Boolean(configuration.profiles[other])
  const zoom = configuration.profiles[orientation]?.zoom ?? (switching ? configuration.profiles[other]?.zoom : undefined) ?? 100
  const profile = generateGrid(screen, zoom) ?? generateGrid(screen, 100)
  if (!profile) return null
  const { configuration: next, leftOut } = switching
    ? switchedProfile(configuration, orientation, profile)
    : withProfile(configuration, orientation, profile)
  const change = switching ? 'switched' as const : configuration.profiles[orientation] ? 'resized' as const
    : configuration.profiles[other] ? 'added' as const : 'first' as const
  return { configuration: next, orientation, profile, leftOut, change }
}

/**
 * The work board after a refit: widgets it left out join at the size they had, with no position, which marks them as
 * needing a place until someone moves, places or removes them. When the display moved to its other orientation, the
 * board moves with it.
 */
export function refitParking(parking: V1DraftParking, { configuration, leftOut }: { configuration: V1Configuration; leftOut: readonly LeftOut[] }): V1DraftParking {
  const next = new Map<string, V1DraftParking[number]>()
  const { landscape, portrait } = configuration.profiles
  const only: Orientation | undefined = landscape && portrait ? undefined : portrait ? 'portrait' : 'landscape'
  for (const item of [...parking, ...leftOut]) {
    const orientation = only ?? item.orientation
    next.set(`${orientation}:${item.instanceId}`, { ...item, orientation })
  }
  return [...next.values()]
}

/** How many widgets a refit left out of a layout, counting one left out of both layouts once. */
export const leftOutWidgets = (leftOut: readonly LeftOut[]) => new Set(leftOut.map(item => item.instanceId)).size
