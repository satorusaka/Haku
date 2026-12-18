import { v3FootprintCovers } from './footprints.ts'
import { displayZooms, type DisplayZoom, type GridProfile } from '../display.ts'
import type { V3Layout } from './types.ts'
import { generateGrid, gridGapCssPx, gridPaddingCssPx, gridPitch, gridRect } from '../grid-geometry.ts'

/** The 800 × 480 reference grid at 100% zoom: v3 renders at scale 1 on its pitch (about 77.9 CSS px). */
const referencePitch = gridPitch({ cols: 10, rows: 6, widthCssPx: 800, heightCssPx: 480, paddingCssPx: gridPaddingCssPx, gapCssPx: gridGapCssPx, zoom: 100 })

/** One tile size a footprint takes on a real screen at one display zoom (ADR-028). */
export type V3TileGeometry = {
  /** The display zoom step the Owner picks. */
  displayZoom: DisplayZoom
  /** The grid's cell pitch (cell plus gap) in CSS px. */
  pitch: number
  /** The tile's width and height in CSS px: the footprint's cells and the gaps between them. */
  width: number
  height: number
  /** The renderer's scale as a percentage of the reference pitch: what V3Environment calls zoom. */
  zoom: number
}

/** The renderer scale, as V3Environment's zoom percentage, for a grid profile. */
export function v3GridScale(profile: GridProfile) {
  return 100 * gridPitch(profile) / referencePitch
}

/**
 * The tile a `cols`×`rows` footprint gets on this screen at every display zoom whose grid can hold it, on the
 * grid that zoom generates: its real pitch, padding and gap. A zoom whose grid is too small for the footprint is left out.
 */
export function v3TileGeometry(screen: { widthCssPx: number; heightCssPx: number }, cols: number, rows: number): V3TileGeometry[] {
  const sizes: V3TileGeometry[] = []
  for (const displayZoom of displayZooms) {
    const grid = generateGrid(screen, displayZoom)
    if (!grid || cols > grid.cols || rows > grid.rows) continue
    const { width, height } = gridRect(grid, { col: 0, row: 0, cols, rows })
    sizes.push({ displayZoom, pitch: gridPitch(grid), width, height, zoom: v3GridScale(grid) })
  }
  return sizes
}

/**
 * Doc 32: a Full Page layout renders at real size (scale 1 times the display zoom) and picks its layout by size class:
 * the short side of the safe area in layout units (CSS px divided by the display zoom). Type never shrinks to fit a
 * smaller display; a smaller class shows less instead.
 */
export const v3PageSizes = ['compact', 'regular', 'expanded'] as const
export type V3PageSize = typeof v3PageSizes[number]

/** The smallest short side, in layout units, of each size class. Compact covers everything under regular. */
export const v3PageSizeFloors = { compact: 0, regular: 600, expanded: 960 } as const satisfies Record<V3PageSize, number>

/** The size class of a page `width` × `height` CSS px at the display zoom (75–200%). */
export function v3PageSize(width: number, height: number, zoom = 100): V3PageSize {
  const short = Math.min(width, height) * 100 / zoom
  return short >= v3PageSizeFloors.expanded ? 'expanded' : short >= v3PageSizeFloors.regular ? 'regular' : 'compact'
}

/**
 * The page a Full Page widget fills on a screen at each display zoom it has a grid for, in layout units (CSS px at
 * 100%, `zoom` 100) with its size class (doc 32). A page renders at real size, so zoom only changes how much room the
 * layout has and which class it picks.
 */
export function v3PageGeometry(screen: { widthCssPx: number; heightCssPx: number }): Array<V3TileGeometry & { pageSize: V3PageSize }> {
  const pages: Array<V3TileGeometry & { pageSize: V3PageSize }> = []
  for (const displayZoom of displayZooms) {
    if (!generateGrid(screen, displayZoom)) continue
    const width = Math.floor(screen.widthCssPx * 100 / displayZoom)
    const height = Math.floor(screen.heightCssPx * 100 / displayZoom)
    pages.push({ displayZoom, pitch: 80, width, height, zoom: 100, pageSize: v3PageSize(width, height) })
  }
  return pages
}

/**
 * The smallest shapes of each size class, landscape, in layout units (portrait swaps the sides). A page is measured at
 * these: with type at real size, a larger shape of the same proportions only gives the layout more room. Each class
 * has a 4:3 shape and a wide one: a landscape phone (844 × 390) for compact, 16:9 for regular and expanded. They cover
 * the Pi's 860 × 480 panel, the iPad's 1180 × 820 and a 1920 × 1080 screen.
 */
export const v3PageShapes = {
  compact: [{ width: 640, height: 480 }, { width: 844, height: 390 }],
  regular: [{ width: 800, height: 600 }, { width: 1067, height: 600 }],
  expanded: [{ width: 1280, height: 960 }, { width: 1707, height: 960 }],
} as const satisfies Record<V3PageSize, readonly { width: number; height: number }[]>

/** Named display shapes for page previews, landscape, in CSS px at 100% (doc 32). */
export const v3PagePresets = [
  { id: 'pi', label: 'Raspberry Pi 7″', width: 860, height: 480 },
  { id: 'ipad', label: 'iPad', width: 1180, height: 820 },
  { id: 'tv', label: '1080p screen', width: 1920, height: 1080 },
  { id: '4x3', label: '4:3 screen', width: 1024, height: 768 },
] as const

/** The page a host draws when it has no display size of its own: the iPad preset. */
export const v3DefaultPage = { width: 1180, height: 820 } as const

/**
 * The layout a footprint shows (doc 32). A tile takes the layout covering its placed size, one size or a range (doc 36). A page takes, in order: the layout for its
 * size class, one without a size, then the next smaller declared class; at each step one for its orientation before
 * one without.
 */
export function v3LayoutFor<L extends Pick<V3Layout, 'footprint' | 'orientation' | 'size'>>(layouts: readonly L[], footprint: string,
  orientation: 'landscape' | 'portrait' = 'landscape', size: V3PageSize = 'regular'): L | undefined {
  if (footprint !== 'page') return layouts.find(layout => v3FootprintCovers(layout.footprint, footprint))
  const pages = layouts.filter(layout => layout.footprint === 'page')
  const at = (wanted: V3PageSize | undefined) => pages.find(layout => layout.size === wanted && layout.orientation === orientation)
    ?? pages.find(layout => layout.size === wanted && !layout.orientation)
  const smaller = v3PageSizes.slice(0, v3PageSizes.indexOf(size)).reverse()
  for (const wanted of [size, undefined, ...smaller]) {
    const found = at(wanted)
    if (found) return found
  }
}
