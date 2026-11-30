import { generateGrid, remapPlacements, withProfile, type DisplayZoom, type GridProfile, type Orientation, type V1Configuration } from "@haku/contracts"

// Changing a display's screen size or zoom (ADR-028). The grid is generated from the size and zoom; placements move
// with the grid and keep their footprint, and only widgets with no room left stay on their page unplaced, so the editor
// asks for them before publishing. Calibrating the display does the same on the server.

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
  /** Placements moved to Unplaced, per orientation. */
  unplaced: Partial<Record<Orientation, number>>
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
  const unplaced: ScreenChange["unplaced"] = {}
  const pages = configuration.pages.map(page => {
    const layouts: typeof page.layouts = { ...page.layouts }
    for (const orientation of ["landscape", "portrait"] as const) {
      const layout = page.layouts[orientation]
      const profile = profiles[orientation]
      if (!layout || !profile) continue
      const remapped = remapPlacements(layout.placements, configuration.profiles[orientation], profile)
      const moved = remapped.unplaced.length
      if (moved) unplaced[orientation] = (unplaced[orientation] ?? 0) + moved
      layouts[orientation] = { ...layout, placements: remapped.placements }
    }
    return { ...page, layouts }
  })
  return { configuration: { ...configuration, profiles, pages }, unplaced, grids }
}

/** "2 widgets move to Unplaced" for the confirmation, or null when every widget keeps its place. */
export function unplacedSummary(unplaced: ScreenChange["unplaced"]) {
  const total = (unplaced.landscape ?? 0) + (unplaced.portrait ?? 0)
  if (!total) return null
  return `${total} ${total === 1 ? "placement moves" : "placements move"} to Unplaced`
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
 * Whether the server's newer draft is this one recalibrated (ADR-028): one orientation has a new grid and nothing
 * else changed. Returns that orientation and how many widgets the new grid unplaced, or null for any other change.
 */
export function recalibration(base: V1Configuration, next: V1Configuration, same: (a: V1Configuration, b: V1Configuration) => boolean) {
  for (const orientation of ["landscape", "portrait"] as const) {
    const profile = next.profiles[orientation]
    if (!profile || JSON.stringify(profile) === JSON.stringify(base.profiles[orientation])) continue
    const applied = withProfile(base, orientation, profile)
    if (same(applied.configuration, next)) return { orientation, profile, unplaced: applied.unplaced }
  }
  return null
}
