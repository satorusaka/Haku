import {
  type WidgetNode, type WidgetSceneMark, add, clock, clockWeekDay, compare, frame, glide, group, mul, overlay, scene, sceneText, select, text,
  when, modify, scaleToFill, stack,
} from 'haku-sdk/widgets'

// Shared parts of the Clock and Date widgets (HAK-273, approved mock round 12).

/**
 * Palette (the month on the date faces paints `accentSecondary`, the key in a secondary tone): `warm` is the sun, `ink` and `quiet` are the primary and secondary
 * text colours for scenes (a scene's own `primary` is the key colour), and `onKey` is text on a key-colour band.
 */
export const palette = {
  warm: { light: '#c9771a', dark: '#f2b45a' },
  ink: { light: '#101214', dark: '#fafafc' },
  quiet: { light: '#44464e', dark: '#bac0c9' },
  groove: { light: '#d0d0cc', dark: '#38393d' },
  onKey: { light: '#fafafc', dark: '#0d1514' },
}

/** Tertiary text in a scene: the secondary colour at the strength the layout's tertiary level uses. */
export const TERTIARY = 0.58
/** Advance of one Google Sans Code character, in ems. */
export const MONO_ADVANCE = 0.6

/** The time's AM/PM, beside it at its top, on 12-hour households only. Takes no layout space. */
export const dayPeriod = (size: number, inset: number) => overlay(
  when(text(clock.dayPeriod, 'caption', { family: 'mono', weight: 600, size, transform: 'uppercase', tracking: 'wide' }),
    { field: clock.h12, equals: true }),
  'trailingTop', inset)

const days = [0, 1, 2, 3, 4, 5, 6] as const

/**
 * The week as a column beside the Stacked clock: seven weekday labels spread over `height`, today lit with its date in
 * the key colour. At midnight the date glides to the new day and the lit label crossfades, so the column is a scene.
 */
export function weekColumn(height: number, size: number, letters: 2 | 3, gap: number): WidgetNode {
  const label = size * MONO_ADVANCE * letters
  const width = Math.ceil(label + gap + size * MONO_ADVANCE * 2)
  const pitch = (height - size) / 6
  const y = (i: number) => Math.round((size / 2 + i * pitch) * 100) / 100
  const font = { family: 'mono', weight: 600, anchor: 'start', case: 'upper' } as const
  const name = (i: typeof days[number]) => letters === 2 ? clockWeekDay(i).weekdayMin : clockWeekDay(i).weekday
  const marks: WidgetSceneMark[] = [
    ...days.map(i => group([sceneText([0, y(i)], name(i), size, 'quiet', font)],
      { opacity: select(clockWeekDay(i).weekend, TERTIARY * 0.6, TERTIARY) })),
    ...days.map(i => glide(group([sceneText([0, y(i)], name(i), size, 'ink', font)],
      { opacity: select(clockWeekDay(i).today, 1, 0) }))),
    // The date sits on today's row, so at midnight it glides to the new day.
    glide(sceneText([label + gap, add(size / 2, mul(clock.weekdayIndex, pitch))], clock.day, size, 'accent', font)),
  ]
  return frameScene(scene([width, height], marks, { equivalent: clock.weekdayLong }), width, height)
}

/** A fixed scene drawn at one scene unit per layout unit. */
export const frameScene = (node: WidgetNode, width: number, height: number): WidgetNode =>
  ({ ...node, modifiers: [...(node.modifiers ?? []), frame({ width, height })] })

/** A scene mark shown only while `on` is true (a fade when wrapped in `glide`). */
export const showWhen = (on: Parameters<typeof select>[0], ...children: WidgetSceneMark[]) =>
  group(children, { opacity: select(on, 1, 0) })
export const isEqual = (a: Parameters<typeof compare>[1], b: Parameters<typeof compare>[2]) => compare('eq', a, b)

/**
 * Full Page (17 Dec): each Clock and Date design also fills a page, replacing the Typography clock. The page layouts are
 * drawn once at the compact size and stepped up by size class (doc 32): `k` scales every size, inset and gap, so type
 * grows with the display instead of staying tile-sized. The steps are the classes' 4:3 shapes over compact's (640 × 480 to
 * 800 × 600 and 1280 × 960), so a layout that fits compact fits each class. Numerals past the text cap are scene text, which has no cap.
 * The pages show the page background (the default), as every Full Page page does.
 */
export const pageScales = { compact: 1, regular: 1.25, expanded: 2 } as const
export function pageLayouts<L>(landscape: (k: number) => L, portrait: (k: number) => L): Record<string, L> {
  const layouts: Record<string, L> = {}
  for (const [size, k] of Object.entries(pageScales)) {
    layouts[`page/${size}/landscape`] = landscape(k)
    layouts[`page/${size}/portrait`] = portrait(k)
  }
  return layouts
}
/** A page inset scaled by `k`. */
export const pageInset = (k: number, vertical: number, side: number) =>
  ({ vertical: Math.round(vertical * k), start: Math.round(side * k), end: Math.round(side * k) })
/**
 * The quiet mono capitals the pages caption with: weekday, week number, sunset. Wide tracking only up to 24: above it
 * the last letter's .04em hangs past the end of a right-aligned line by a unit or more.
 */
export const pageCaption = (field: Parameters<typeof text>[0], size: number) =>
  text(field, 'caption', { family: 'mono', size: Math.round(size), transform: 'uppercase', ...(size <= 24 ? { tracking: 'wide' as const } : {}) })

/**
 * How far below a point scene text sits, in ems, for its digits to centre on that point: scene text centres its em box,
 * and Google Sans Flex figures stand .725 em tall with their middle .025 em above the em box's.
 */
export const FIGURE_DROP = 0.025
/** A scene's height for one line of digits, in ems: the figures and their overshoot, so round tops and bottoms aren't cut off. */
export const FIGURE_BOX = 0.78

/**
 * A page's big numeral as scene text, so it isn't held to the 200 text cap, centred in its box like trimmed text. `width` is the box's, in ems.
 */
export function pageNumeral(field: Parameters<typeof sceneText>[1], size: number, font: Parameters<typeof sceneText>[4] = {}, anchor: 'start' | 'middle' = 'middle', width = 1.4): WidgetNode {
  const w = Math.round(size * width), h = Math.round(size * FIGURE_BOX)
  return frameScene(scene([w, h], [sceneText([anchor === 'start' ? 0 : w / 2, h / 2 + size * FIGURE_DROP], field, size, 'ink', { numerals: 'proportional', ...font, anchor })],
    { equivalent: field as Parameters<typeof scene>[2]['equivalent'] }), w, h)
}

/**
 * A tile face that grows with its tile (doc 36): authored at its smallest size, scaled up to `max` times to fill a
 * bigger tile in its range, centred. It may shrink a little (`min` 0.9) where the smallest size is a few pixels short at
 * 75% zoom. Text inside keeps to one line, so a face that wraps sets a lower `min` to shrink for long words.
 */
export const grow = (node: WidgetNode, max = 2, min = 0.9): WidgetNode =>
  stack({ axis: 'vertical', align: 'stretch', justify: 'center', fill: true }, modify(node, scaleToFill({ min, max })))
/**
 * Range faces (doc 36) that fill the tile: `top` stays at its size at the top, and `bottom` grows into the rest of the
 * tile, sitting at its foot and start.
 */
export const pin = (top: WidgetNode, bottom: WidgetNode, max = 3, min = 0.9): WidgetNode =>
  stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 8, fill: true }, top,
    modify(bottom, scaleToFill({ min, max, align: 'start', vertical: 'end' })))
