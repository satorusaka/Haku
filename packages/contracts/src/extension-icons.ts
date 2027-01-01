// The icons an extension adds (doc 34, HAK-334). An icon is path data on Material's 24 × 24 grid, filled with the
// widget's colour, exactly like a Material Symbol: no SVG markup is ever stored or sent, so there is nothing to
// sanitise but a path string. haku-sdk turns SVG files into this form; the server checks it again at install.
import { z } from 'zod'
import { localIconNamePattern } from './icons.ts'

export const extensionIconLimits = {
  /** Bytes of path data in one glyph, over all of its paths. Material Rounded averages about 0.5 KB. */
  glyphBytes: 8 * 1024,
  /** Path commands in one glyph, over all of its paths. */
  glyphCommands: 1500,
  /** Paths in one glyph. */
  glyphPaths: 16,
  /** Icons in one release. */
  icons: 500,
  /** Bytes of the icons.json file. */
  fileBytes: 1024 * 1024,
  /** The furthest a point may sit outside the 24 × 24 grid. */
  overhang: 24,
  keywords: 8,
} as const

const commandArguments: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 }
const token = /\s*,?\s*([MmLlHhVvCcSsQqTtAaZz]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/y

/**
 * What is wrong with one SVG path's data, or undefined when it is valid: only path commands and numbers, starting
 * with a move, every point within the grid and its overhang. Relative commands are followed to absolute points.
 */
export function pathDataIssue(data: string): string | undefined {
  const low = -extensionIconLimits.overhang, high = 24 + extensionIconLimits.overhang
  const inside = (value: number) => Number.isFinite(value) && value >= low && value <= high
  token.lastIndex = 0
  const items: string[] = []
  while (token.lastIndex < data.length) {
    const at = token.lastIndex
    const match = token.exec(data)
    if (!match) return /^\s*$/.test(data.slice(at)) ? undefined : `Unexpected "${data.slice(at, at + 8)}" in the path.`
    items.push(match[1]!)
  }
  if (!items.length) return 'The path is empty.'
  if (!/^[Mm]$/.test(items[0]!)) return 'A path starts with a move (M).'
  let x = 0, y = 0, startX = 0, startY = 0, command = ''
  let index = 0
  while (index < items.length) {
    if (/^[A-Za-z]$/.test(items[index]!)) command = items[index++]!
    else if (!command || command === 'z' || command === 'Z') return 'A number follows a close (Z).'
    const lower = command.toLowerCase()
    const count = commandArguments[lower]!
    if (lower === 'z') { x = startX; y = startY; continue }
    const values = items.slice(index, index + count).map(Number)
    if (values.length < count || values.some(Number.isNaN)) return `${command} needs ${count} numbers.`
    index += count
    const relative = command === lower
    const point = (px: number, py: number) => relative ? [x + px, y + py] as const : [px, py] as const
    const checks: (readonly [number, number])[] = []
    let end: readonly [number, number]
    switch (lower) {
      case 'h': end = [relative ? x + values[0]! : values[0]!, y]; break
      case 'v': end = [x, relative ? y + values[0]! : values[0]!]; break
      case 'a': {
        const [rx, ry, , large, sweep] = values as [number, number, number, number, number]
        if (Math.abs(rx) > high || Math.abs(ry) > high) return 'An arc radius is larger than the grid.'
        if (![0, 1].includes(large) || ![0, 1].includes(sweep)) return 'An arc flag is 0 or 1.'
        end = point(values[5]!, values[6]!)
        break
      }
      default:
        for (let offset = 0; offset < count - 2; offset += 2) checks.push(point(values[offset]!, values[offset + 1]!))
        end = point(values[count - 2]!, values[count - 1]!)
    }
    for (const [px, py] of [...checks, end]) if (!inside(px) || !inside(py)) return `A point lies outside the 24 × 24 grid by more than ${extensionIconLimits.overhang}.`
    ;[x, y] = end
    if (lower === 'm') { startX = x; startY = y; command = relative ? 'l' : 'L' }
  }
  return undefined
}

/** How many commands a path's data has, counting each repeated set of numbers as one. */
export function pathCommandCount(data: string) {
  let count = 0
  token.lastIndex = 0
  let size = 0, remaining = 0
  for (let match = token.exec(data); match; match = token.exec(data)) {
    const item = match[1]!
    if (/^[A-Za-z]$/.test(item)) {
      size = commandArguments[item.toLowerCase()]!
      remaining = size
      count++
    } else {
      // Numbers past a command's own set repeat it.
      if (remaining === 0 && size) { count++; remaining = size }
      remaining--
    }
  }
  return count
}

const glyphPaths = z.array(z.string().min(1).max(extensionIconLimits.glyphBytes).superRefine((data, context) => {
  const issue = pathDataIssue(data)
  if (issue) context.addIssue({ code: 'custom', message: issue })
})).min(1).max(extensionIconLimits.glyphPaths)
const text = (max: number) => z.string().min(1).max(max).refine(value => !/[\p{Cc}\p{Cs}]/u.test(value) && value.trim() === value)

export const extensionIconSchema = z.strictObject({
  /** What the icon shows, for Studio's search and tooltips, such as "Double-decker bus". */
  label: text(48),
  /** More words Studio's search finds it by. */
  keywords: z.array(text(32)).max(extensionIconLimits.keywords).optional(),
  /** The outline drawing (Fill 0). */
  regular: glyphPaths,
  /** The filled drawing (Fill 1). Without one, the icon draws the same at both. */
  fill: glyphPaths.optional(),
}).superRefine((icon, context) => {
  for (const key of ['regular', 'fill'] as const) {
    const paths = icon[key]
    if (!paths) continue
    if (paths.join('').length > extensionIconLimits.glyphBytes) context.addIssue({ code: 'custom', path: [key], message: `A drawing has at most ${extensionIconLimits.glyphBytes / 1024} KB of path data.` })
    if (paths.reduce((sum, data) => sum + pathCommandCount(data), 0) > extensionIconLimits.glyphCommands) {
      context.addIssue({ code: 'custom', path: [key], message: `A drawing has at most ${extensionIconLimits.glyphCommands} path commands.` })
    }
  }
})
export type ExtensionIcon = z.infer<typeof extensionIconSchema>

/** An extension's icons.json: its icons by their own names, which Haku prefixes with the extension id. */
export const extensionIconSetSchema = z.strictObject({
  formatVersion: z.literal(1),
  icons: z.record(z.string().regex(localIconNamePattern, 'Name an icon in lower case with digits and underscores, such as bus_double_deck.'), extensionIconSchema)
    .refine(icons => Object.keys(icons).length >= 1, 'List at least one icon.')
    .refine(icons => Object.keys(icons).length <= extensionIconLimits.icons, `At most ${extensionIconLimits.icons} icons.`),
})
export type ExtensionIconSet = z.infer<typeof extensionIconSetSchema>

/** One icon's drawing in the renderer's form: both weights, the fill falling back to the outline. */
export const iconDrawingOf = (icon: { readonly regular: readonly string[]; readonly fill?: readonly string[] }) => ({ regular: [...icon.regular], fill: [...(icon.fill ?? icon.regular)] })
