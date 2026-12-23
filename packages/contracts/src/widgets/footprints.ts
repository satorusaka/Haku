/**
 * Tile footprints (doc 36). A layout is keyed by one size, `4x2`, by a range of sizes, `4x4..6x8` (every size from 4 to
 * 6 columns and 4 to 8 rows), or by `page`. A placed tile always has one exact size, `5x7`, and shows the one layout
 * that covers it. No two layouts of a widget cover the same size, so the pick never depends on order.
 */
export type WidgetFootprintSpan = { cols: [number, number]; rows: [number, number] }

const cell = '(?:[1-9]|[1-3]\\d|40)'
/** A layout key: one size, a range, or `page`. Shared with the wire schema. */
export const widgetFootprintPattern = new RegExp(`^(?:${cell}x${cell}(?:\\.\\.${cell}x${cell})?|page)$`)
const size = /^(\d+)x(\d+)$/
const range = /^(\d+)x(\d+)\.\.(\d+)x(\d+)$/

/** The sizes a layout key covers, or undefined for `page` and anything that isn't a footprint. */
export function widgetFootprintSpan(key: string): WidgetFootprintSpan | undefined {
  const one = size.exec(key)
  if (one) { const c = Number(one[1]), r = Number(one[2]); return { cols: [c, c], rows: [r, r] } }
  const many = range.exec(key)
  if (many) return { cols: [Number(many[1]), Number(many[3])], rows: [Number(many[2]), Number(many[4])] }
  return undefined
}

/** Whether `key` is a range (`4x4..6x8`) rather than one size or `page`. */
export const isFootprintRange = (key: string) => range.test(key)

/** A placed size as a footprint, `5x7`. */
export const widgetFootprint = (cols: number, rows: number) => `${cols}x${rows}`

/** Whether the layout key covers the placed footprint (`page` covers only `page`). */
export function widgetFootprintCovers(key: string, footprint: string): boolean {
  if (key === footprint) return true
  const span = widgetFootprintSpan(key), placed = size.exec(footprint)
  if (!span || !placed) return false
  const c = Number(placed[1]), r = Number(placed[2])
  return c >= span.cols[0] && c <= span.cols[1] && r >= span.rows[0] && r <= span.rows[1]
}

/** Whether two layout keys share a size. */
export function widgetFootprintsOverlap(a: string, b: string): boolean {
  const x = widgetFootprintSpan(a), y = widgetFootprintSpan(b)
  if (!x || !y) return a === b
  return x.cols[0] <= y.cols[1] && y.cols[0] <= x.cols[1] && x.rows[0] <= y.rows[1] && y.rows[0] <= x.rows[1]
}

/** The layout key among `keys` that covers a placed footprint, if any. */
export function widgetFootprintKey(keys: Iterable<string>, footprint: string): string | undefined {
  for (const key of keys) if (widgetFootprintCovers(key, footprint)) return key
  return undefined
}

/**
 * The sizes a range is checked and previewed at: its corners, smallest first (least room), then widest-short and
 * narrowest-tall (the aspect extremes), then the largest. One size checks once.
 */
export function widgetFootprintCorners(key: string): string[] {
  const span = widgetFootprintSpan(key)
  if (!span) return [key]
  const [c0, c1] = span.cols, [r0, r1] = span.rows
  return [...new Set([widgetFootprint(c0, r0), widgetFootprint(c1, r0), widgetFootprint(c0, r1), widgetFootprint(c1, r1)])]
}

/** "4×4 to 6×8", "4×2" or "Full Page", for people. */
export function widgetFootprintLabel(key: string): string {
  if (key === 'page') return 'Full Page'
  const span = widgetFootprintSpan(key)
  if (!span) return key
  const one = (c: number, r: number) => `${c}×${r}`
  return span.cols[0] === span.cols[1] && span.rows[0] === span.rows[1] ? one(span.cols[0], span.rows[0])
    : `${one(span.cols[0], span.rows[0])} to ${one(span.cols[1], span.rows[1])}`
}
