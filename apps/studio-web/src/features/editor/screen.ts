import { generateGrid, leftOutWidgets, pageZoomAvailable, remapPages, switchedProfile, withProfile, type DisplayZoom, type GridProfile, type LeftOut, type Orientation, type V1Configuration } from "@haku/contracts"

// Changing a display's screen size or zoom (ADR-028). The grid is generated from the size and zoom; placements move
// with the grid and keep their footprint, and only widgets with no room left go to the work board. Calibrating the display does the same on the server.

export type ScreenPreset = { id: string; label: string; widthCssPx: number; heightCssPx: number }

/** Common panels, in landscape CSS px. Portrait swaps the sides. */
export const screenPresets: ScreenPreset[] = [
  { id: "7in", label: "7″ · 800 × 480", widthCssPx: 800, heightCssPx: 480 },
  { id: "10in", label: "10″ · 1024 × 600", widthCssPx: 1024, heightCssPx: 600 },
  { id: "wxga", label: "1280 × 800", widthCssPx: 1280, heightCssPx: 800 },
  { id: "fhd", label: "1920 × 1080", widthCssPx: 1920, heightCssPx: 1080 },
]

export type Screen = { widthCssPx: number; heightCssPx: number }

/** The screen in the orientation's shape: landscape is wider than tall, portrait taller than wide. */
export function orientScreen(screen: Screen, orientation: Orientation): Screen {
  const long = Math.max(screen.widthCssPx, screen.heightCssPx)
  const short = Math.min(screen.widthCssPx, screen.heightCssPx)
  return orientation === "landscape" ? { widthCssPx: long, heightCssPx: short } : { widthCssPx: short, heightCssPx: long }
}

/** The preset matching a profile's screen in either orientation, or "custom". */
export function presetFor(screen: Screen | undefined) {
  if (!screen) return "custom"
  const { widthCssPx, heightCssPx } = orientScreen(screen, "landscape")
  return screenPresets.find(preset => preset.widthCssPx === widthCssPx && preset.heightCssPx === heightCssPx)?.id ?? "custom"
}

export type ScreenChange = {
  configuration: V1Configuration
  /** Widgets with no room left, per orientation. */
  leftOut: LeftOut[]
  /** The new grid for each enabled orientation. */
  grids: Partial<Record<Orientation, GridProfile>>
}

/**
 * Applies a screen size and zoom to every enabled orientation. Returns null when no grid fits that screen at that zoom.
 * The screen is given in landscape or portrait shape; each orientation uses it turned to match.
 */
export function changeScreen(configuration: V1Configuration, screen: Screen, zoom: DisplayZoom): ScreenChange | null {
  const profiles: V1Configuration["profiles"] = {}
  const grids: ScreenChange["grids"] = {}
  for (const orientation of ["landscape", "portrait"] as const) {
    if (!configuration.profiles[orientation]) continue
    const grid = generateGrid(orientScreen(screen, orientation), zoom)
    if (!grid) return null
    profiles[orientation] = grid
    grids[orientation] = grid
  }
  // Pages with their own zoom keep it, on the grid it generates for the new screen; a zoom the new screen has no grid
  // for is dropped, so the page follows the display.
  const pages = configuration.pages.map(page => {
    if (page.zoom === undefined || pageZoomAvailable({ profiles }, page.zoom, Boolean(page.fullPage))) return page
    const { zoom: _, ...rest } = page
    return rest
  })
  return { ...remapPages(configuration, { ...configuration, profiles, pages }), grids }
}

/** "2 widgets no longer fit" for the confirmation, or null when every widget keeps its place. */
export function unplacedSummary(leftOut: readonly LeftOut[]) {
  const total = leftOutWidgets(leftOut)
  if (!total) return null
  return `${total} ${total === 1 ? "widget no longer fits" : "widgets no longer fit"}`
}

/**
 * The first screen size for a display that has none (ADR-028): its shape picks the orientation, which becomes the
 * default, at 100% zoom. Calibrating the display does the same on the server.
 */
export function firstScreen(configuration: V1Configuration, screen: Screen): V1Configuration | null {
  const orientation: Orientation = screen.widthCssPx >= screen.heightCssPx ? "landscape" : "portrait"
  const grid = generateGrid(screen, 100)
  if (!grid) return null
  return {
    ...configuration,
    defaultOrientation: orientation,
    profiles: { [orientation]: grid },
    pages: configuration.pages.map(page => ({
      ...page, layouts: { ...page.layouts, [orientation]: page.layouts[orientation] ?? { type: "grid" as const, placements: [] } },
    })),
  }
}

/** Whether a draft has no screen size yet, so the display needs calibrating or a size chosen in Studio. */
export const needsScreen = (configuration: V1Configuration) => !configuration.profiles.landscape && !configuration.profiles.portrait

/**
 * Whether the server's newer draft is this one recalibrated (ADR-028): one orientation has a new grid, or the display
 * switched to its other shape, and nothing else changed. Returns that orientation, how many widgets no longer fit, and
 * the same refit for unsaved edits; or null for any other change.
 */
export function recalibration(base: V1Configuration, next: V1Configuration, same: (a: V1Configuration, b: V1Configuration) => boolean) {
  for (const orientation of ["landscape", "portrait"] as const) {
    const profile = next.profiles[orientation]
    if (!profile || JSON.stringify(profile) === JSON.stringify(base.profiles[orientation])) continue
    for (const refit of [withProfile, switchedProfile]) {
      const applied = refit(base, orientation, profile)
      if (same(applied.configuration, next)) {
        return { orientation, profile, unplaced: leftOutWidgets(applied.leftOut), refit: (edited: V1Configuration) => refit(edited, orientation, profile) }
      }
    }
  }
  return null
}

/**
 * A display's layout for one orientation (doc: re-pair alternate layouts). Adding one generates its grid from the
 * display's screen turned to that shape, and starts every page's layout from its other one; removing one drops the grid and every
 * page's placements in it. The widgets stay on their pages. Removing the default makes the other one the default.
 */
export function addOrientation(configuration: V1Configuration, orientation: Orientation) {
  const other = configuration.profiles[orientation === "landscape" ? "portrait" : "landscape"]
  if (!other || configuration.profiles[orientation]) return null
  const grid = generateGrid(orientScreen(other, orientation), other.zoom ?? 100)
  return grid ? withProfile(configuration, orientation, grid) : null
}

export function removeOrientation(configuration: V1Configuration, orientation: Orientation): V1Configuration | null {
  const other: Orientation = orientation === "landscape" ? "portrait" : "landscape"
  if (!configuration.profiles[other]) return null
  const { [orientation]: _, ...profiles } = configuration.profiles
  return {
    ...configuration,
    defaultOrientation: other,
    profiles,
    pages: configuration.pages.map(page => {
      const { [orientation]: _layout, ...layouts } = page.layouts
      return { ...page, layouts }
    }),
  }
}

/** How many placements a layout holds across every page. */
export const placementsIn = (configuration: V1Configuration, orientation: Orientation) =>
  configuration.pages.reduce((total, page) => total + (page.layouts[orientation]?.placements.length ?? 0), 0)
