import type { DisplayZoom, GridProfile } from './display.ts'
import { fullPageRoom, generateGrid } from './grid-geometry.ts'
import { remapPlacements } from './recalibration.ts'
import type { V1Configuration } from './v1-publication.ts'

// A page may set its own zoom (ADR-028, amended 2 December 2026). Its grid is generated from the display's screen at
// that zoom, so a page of large controls and a page of small readouts can share one display. Without a zoom of its own,
// a page uses the display's grid.

type Orientation = V1Configuration['defaultOrientation']
type Page = V1Configuration['pages'][number]
const orientations = ['landscape', 'portrait'] as const

/**
 * The grid a page lays out on in an orientation: the display's, or the one generated from the display's screen at the
 * page's zoom. Undefined when the display has no grid for the orientation. A zoom with no grid for the screen falls back
 * to the display's grid; publishing reports it (`PAGE_ZOOM_UNAVAILABLE`).
 */
export function pageProfile(configuration: Pick<V1Configuration, 'profiles'>, page: Pick<Page, 'zoom'>, orientation: Orientation): GridProfile | undefined {
  const display = configuration.profiles[orientation]
  if (!display || page.zoom === undefined || page.zoom === (display.zoom ?? 100)) return display
  return generateGrid(display, page.zoom) ?? display
}

/**
 * Whether every grid the display has can be generated at the page's zoom. A Full Page also needs the room its widget is
 * made for, though 100% and under are always there, so a very small screen has a choice.
 */
export function pageZoomAvailable(configuration: Pick<V1Configuration, 'profiles'>, zoom: DisplayZoom, fullPage = false) {
  return orientations.every(orientation => {
    const display = configuration.profiles[orientation]
    if (!display) return true
    if (generateGrid(display, zoom) === null) return false
    if (!fullPage || zoom <= 100) return true
    const { widthCssPx, heightCssPx } = display
    return Math.max(widthCssPx, heightCssPx) * 100 / zoom >= fullPageRoom.long && Math.min(widthCssPx, heightCssPx) * 100 / zoom >= fullPageRoom.short
  })
}

/** A widget a refit had no room for in one orientation, at the size it had there. */
export type LeftOut = { instanceId: string; orientation: Orientation; cols: number; rows: number }

/**
 * Moves each page's placements onto its grid in `next` from its grid in `before`, as a screen or zoom change makes them.
 * Placements keep their footprint; only widgets with no room left are left out, and returned.
 */
export function remapPages(before: Pick<V1Configuration, 'profiles' | 'pages'>, next: V1Configuration) {
  const leftOut: LeftOut[] = []
  const previous = new Map(before.pages.map(page => [page.id, page]))
  const pages = next.pages.map(page => {
    const layouts: Page['layouts'] = { ...page.layouts }
    for (const orientation of orientations) {
      const layout = page.layouts[orientation]
      // The grid the page had: the old screen at its old zoom.
      const from = pageProfile(before, previous.get(page.id) ?? page, orientation)
      const to = pageProfile(next, page, orientation)
      if (!layout || !to || (from && from.cols === to.cols && from.rows === to.rows)) continue
      const result = remapPlacements(layout.placements, from, to)
      leftOut.push(...result.unplaced.map(({ instanceId, cols, rows }) => ({ instanceId, orientation, cols, rows })))
      layouts[orientation] = { ...layout, placements: result.placements }
    }
    return { ...page, layouts }
  })
  return { configuration: { ...next, pages }, leftOut }
}

/**
 * Sets or clears a page's zoom and moves its placements onto the new grid. The display's own zoom clears it, so the
 * page follows the display again.
 */
export function setPageZoom(configuration: V1Configuration, pageId: string, requested: DisplayZoom | undefined) {
  const display = configuration.profiles[configuration.defaultOrientation]?.zoom ?? 100
  const zoom = requested === display ? undefined : requested
  const pages = configuration.pages.map(page => {
    if (page.id !== pageId) return page
    const { zoom: _, ...rest } = page
    return zoom === undefined ? rest : { ...rest, zoom }
  })
  const result = remapPages(configuration, { ...configuration, pages })
  const before = configuration.pages.find(page => page.id === pageId)
  const after = result.configuration.pages.find(page => page.id === pageId)
  return { ...result, changed: before?.zoom !== after?.zoom }
}
