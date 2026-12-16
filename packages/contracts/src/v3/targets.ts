import { displayZooms, type DisplayZoom, type GridProfile } from '../display.ts'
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

/** The safe area a Full Page layout is designed on (doc 29), in CSS px, landscape. Portrait swaps the sides. */
export const v3ReferencePage = { width: 1180, height: 820 } as const

/**
 * The display shapes a page is measured at, landscape (portrait swaps the sides): the reference, 16:9 and 4:3. Together
 * with each real display a page is published to, they cover the shapes Haku runs on, such as the 860 × 480 Pi panel.
 */
export const v3PageShapes = [v3ReferencePage, { width: 1280, height: 720 }, { width: 1024, height: 768 }] as const

/**
 * A page lays out at the display's real size, with its type and spacing scaled so the reference page would fit: the
 * renderer zoom (V3Environment's percentage) is the household zoom times the smaller of the two side ratios.
 */
export function v3PageZoom(width: number, height: number, zoom = 100): number {
  const [referenceWidth, referenceHeight] = width >= height
    ? [v3ReferencePage.width, v3ReferencePage.height] : [v3ReferencePage.height, v3ReferencePage.width]
  return Math.round(zoom * Math.min(width / referenceWidth, height / referenceHeight) * 100) / 100
}
