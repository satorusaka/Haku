/**
 * Tile footprints (doc 36). A layout is keyed by one size, `4x2`, by a range of sizes, `4x4..6x8` (every size from 4 to
 * 6 columns and 4 to 8 rows), by a list of either, `4x2, 6x3, 8x3` (HAK-814), or by `page`. A placed tile always has one
 * exact size, `5x7`, and shows the one layout that covers it. No two layouts of a widget cover the same size, so the
 * pick never depends on order.
 */
export type WidgetFootprintSpan = { cols: [number, number]; rows: [number, number] }

const cell = '(?:[1-9]|[1-3]\\d|40)'
const entry = `${cell}x${cell}(?:\\.\\.${cell}x${cell})?`
/** A layout key: one size, a range, a list of them, or `page`. Shared with the wire schema. */
export const widgetFootprintPattern = new RegExp(`^(?:${entry}(?:, ${entry})*|page)$`)
const size = /^(\d+)x(\d+)$/
const range = /^(\d+)x(\d+)\.\.(\d+)x(\d+)$/

/** The sizes and ranges a layout key lists: `4x2, 6x3` is `4x2` and `6x3`. Any other key is itself. */
export const widgetFootprintEntries = (key: string) => key.split(', ')

/** The sizes one size or range covers, or undefined for a list, `page` and anything that isn't a footprint. */
export function widgetFootprintSpan(entry: string): WidgetFootprintSpan | undefined {
  const one = size.exec(entry)
  if (one) { const c = Number(one[1]), r = Number(one[2]); return { cols: [c, c], rows: [r, r] } }
  const many = range.exec(entry)
  if (many) return { cols: [Number(many[1]), Number(many[3])], rows: [Number(many[2]), Number(many[4])] }
  return undefined
}

/** What a layout key covers, one span for each size or range it lists. Empty for `page`. */
export const widgetFootprintSpans = (key: string): WidgetFootprintSpan[] =>
  widgetFootprintEntries(key).flatMap(entry => widgetFootprintSpan(entry) ?? [])

/** Whether `key` is a range or a list rather than one size or `page`. */
export const isFootprintGroup = (key: string) => key.includes(', ') || range.test(key)

/** A placed size as a footprint, `5x7`. */
export const widgetFootprint = (cols: number, rows: number) => `${cols}x${rows}`

/** Every size a layout key covers, in the key's order and row by row inside a range. Empty for `page`. */
export function widgetFootprintSizes(key: string): { cols: number; rows: number }[] {
  const sizes: { cols: number; rows: number }[] = []
  for (const { cols: [c0, c1], rows: [r0, r1] } of widgetFootprintSpans(key))
    for (let rows = r0; rows <= r1; rows++) for (let cols = c0; cols <= c1; cols++) sizes.push({ cols, rows })
  return sizes
}

/** Whether the layout key covers the placed footprint (`page` covers only `page`). */
export function widgetFootprintCovers(key: string, footprint: string): boolean {
  if (key === footprint) return true
  const placed = size.exec(footprint)
  if (!placed) return false
  const c = Number(placed[1]), r = Number(placed[2])
  return widgetFootprintSpans(key).some(({ cols, rows }) => c >= cols[0] && c <= cols[1] && r >= rows[0] && r <= rows[1])
}

/** Whether two layout keys share a size. */
export function widgetFootprintsOverlap(a: string, b: string): boolean {
  const others = widgetFootprintSpans(b)
  return a === b || widgetFootprintSpans(a).some(x => others.some(y =>
    x.cols[0] <= y.cols[1] && y.cols[0] <= x.cols[1] && x.rows[0] <= y.rows[1] && y.rows[0] <= x.rows[1]))
}

/** The layout key among `keys` that covers a placed footprint, if any. */
export function widgetFootprintKey(keys: Iterable<string>, footprint: string): string | undefined {
  for (const key of keys) if (widgetFootprintCovers(key, footprint)) return key
  return undefined
}

/**
 * The size a tile shrinks to when its own is no longer among `keys`: the largest that fits inside it, and of two as
 * large the one closer to its shape. Undefined when none fits.
 */
export function widgetFootprintWithin(keys: Iterable<string>, placed: { cols: number; rows: number }): { cols: number; rows: number } | undefined {
  const off = (at: { cols: number; rows: number }) => Math.abs(Math.log(at.cols / at.rows) - Math.log(placed.cols / placed.rows))
  return [...keys].flatMap(widgetFootprintSizes).filter(at => at.cols <= placed.cols && at.rows <= placed.rows)
    .sort((a, b) => b.cols * b.rows - a.cols * a.rows || off(a) - off(b))[0]
}

/**
 * The sizes a layout key is checked and previewed at: each size it lists, and for a range its corners, smallest first
 * (least room), then widest-short and narrowest-tall (the aspect extremes), then the largest.
 */
export function widgetFootprintCorners(key: string): string[] {
  const spans = widgetFootprintSpans(key)
  if (!spans.length) return [key]
  return [...new Set(spans.flatMap(({ cols: [c0, c1], rows: [r0, r1] }) =>
    [widgetFootprint(c0, r0), widgetFootprint(c1, r0), widgetFootprint(c0, r1), widgetFootprint(c1, r1)]))]
}

/** "4×4 to 6×8", "4×2", "4×2, 6×3" or "Full Page", for people. */
export function widgetFootprintLabel(key: string): string {
  if (key === 'page') return 'Full Page'
  const spans = widgetFootprintSpans(key)
  if (!spans.length) return key
  const one = (c: number, r: number) => `${c}×${r}`
  return spans.map(({ cols, rows }) => cols[0] === cols[1] && rows[0] === rows[1] ? one(cols[0], rows[0])
    : `${one(cols[0], rows[0])} to ${one(cols[1], rows[1])}`).join(', ')
}
