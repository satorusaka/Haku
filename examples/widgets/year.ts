import {
  type WidgetNode, type WidgetSceneMark, type WidgetSceneNumber, add, backgroundSetting, textSetting, caption, clock, compare, div, frame, group, level, mul, paint, rect, repeat, scene, sceneText,
  modify, padding, scaleToFill, select, stack, text, widget,
} from 'haku-sdk/widgets'
import { FIGURE_BOX, FIGURE_DROP, frameScene, pageCaption, pageInset, pageLayouts, palette, pin } from './clock-date.ts'
import { complicationLines, places } from './complication-line.ts'

// Year (HAK-273): the year in ISO weeks. 2x2 is a grid of rounded squares, 4x2 an uptime-style row of bars. Weeks gone
// are a faded key colour, this week the full key colour, weeks to come faint. A 52-week year leaves the last cell out.
// The grid and bars fit the real tile's inside (cols × 80 − 8 − 28 units, a little less at 75% zoom).

const round = (n: number) => Math.round(n * 100) / 100
/** Week `n` (1–53): its key-colour mark for gone and current weeks and its faint mark for weeks to come. */
function week(n: WidgetSceneNumber, draw: (paint: string) => WidgetSceneMark): WidgetSceneMark {
  const past = select(compare('lt', n, clock.weekNumber), 0.32, select(compare('eq', n, clock.weekNumber), 1, 0))
  const ahead = select(compare('gt', n, clock.weekNumber), select(compare('gt', n, clock.weeksInYear), 0, 0.08), 0)
  return group([group([draw('accent')], { opacity: past }), group([draw('ink')], { opacity: ahead })])
}

function cellMarks(columns: number, rows: number, w: number, h: number, gap: number, top = 0): WidgetSceneMark[] {
  const cw = round((w - gap * (columns - 1)) / columns), ch = round((h - gap * (rows - 1)) / rows)
  return Array.from({ length: rows }, (_, row) => repeat(Math.min(columns, 53 - row * columns), i =>
    week(add(i, row * columns + 1), paint => rect(mul(i, round(cw + gap)), top + round(row * (ch + gap)), cw, ch, paint, 2.4))))
}
function cells(columns: number, rows: number, w: number, h: number, gap: number): WidgetNode {
  return frameScene(scene([w, h], cellMarks(columns, rows, w, h, gap), { equivalent: clock.weekNumber }), w, h)
}
/** Portrait: the percentage and "of year" right-aligned over the square grid, one scene so they scale together. */
function portraitYear(): WidgetNode {
  const w = 400, size = 80, top = 102
  return scene([w, top + 349], [
    sceneText([w - size * 0.72, size * 0.4], mul(div(clock.dayOfYear, clock.daysInYear), 100), size, 'ink', { weight: 300, anchor: 'end', digits: 0, numerals: 'proportional' }),
    sceneText([w, size * 0.4], '%', size, 'ink', { weight: 300, anchor: 'end' }),
    group([sceneText([w - 40, 86], 'OF', 13, 'ink', { family: 'mono', anchor: 'end' }), sceneText([w, 86], clock.year, 13, 'ink', { family: 'mono', anchor: 'end', grouping: false })], { opacity: 0.45 }),
    ...cellMarks(8, 7, w, 349, 8, top),
  ], { equivalent: clock.dayOfYear, align: 'end' })
}

function bars(w: number, h: number, bare = false): WidgetNode {
  const gap = 1.6, bw = round((w - gap * 52) / 53), bh = h - 11
  const months = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']
  const marks: WidgetSceneMark[] = [
    repeat(53, i => week(add(i, 1), paint => rect(mul(i, bw + gap), 0, bw, bh, paint, bw / 2))),
    // Month initials under the week each month usually starts in.
    group(months.map((m, i) => sceneText([round(Math.floor((i * 30.44 + 3) / 7) * (bw + gap)), h - 2.5], m, 6.5, 'quiet',
      { family: 'mono', anchor: 'start' })), { opacity: 0.58 }),
  ]
  // Bare on a page: it scales to the page's width, at the foot of the room under the words.
  return bare ? scene([w, h], marks, { equivalent: clock.weekNumber, align: 'end' }) : frameScene(scene([w, h], marks, { equivalent: clock.weekNumber }), w, h)
}

/** How far through the year today is, as a whole percentage. */
function percent(size: number): WidgetNode {
  const sign = size * 0.72, w = size * 2.3 + sign, h = Math.ceil(size * FIGURE_BOX) + 1, middle = h / 2 + size * FIGURE_DROP
  return frameScene(scene([w, h], [
    sceneText([w - sign, middle], mul(div(clock.dayOfYear, clock.daysInYear), 100), size, 'ink', { weight: 300, anchor: 'end', digits: 0, numerals: 'proportional' }),
    sceneText([w, middle], '%', size, 'ink', { weight: 300, anchor: 'end' }),
  ], { equivalent: clock.dayOfYear }), w, h)
}

const name = (field: typeof clock.weekday, size: number) => text(field, 'body', { size, weight: 550 })
const heading = (weekday: typeof clock.weekday, month: typeof clock.month, size: number) => stack({ axis: 'vertical', gap: 1 },
  stack({ axis: 'horizontal', gap: size * 0.28 }, name(weekday, size), name(clock.day, size)), paint(name(month, size), 'accentSecondary'))
/** A heading that shrinks (to 70%) rather than spill when the date's words are long: "Wednesday 27". */
const shrinks = (node: WidgetNode) => modify(node, scaleToFill({ min: 0.7, max: 1, align: 'start', vertical: 'start' }))
const quiet = (...children: WidgetNode[]) => stack({ axis: 'horizontal', gap: 4 }, ...children.map(child => level(child, 'tertiary')))
const page = (head: WidgetNode, aside: WidgetNode, body: WidgetNode) => stack({ axis: 'vertical', justify: 'between', fill: true },
  stack({ axis: 'horizontal', justify: 'between', align: 'start', gap: 16 }, shrinks(head), aside), body)

const smallHead = () => stack({ axis: 'horizontal', justify: 'between', align: 'start', gap: 4 }, shrinks(heading(clock.weekday, clock.monthShort, 18)),
  stack({ axis: 'vertical', align: 'end' }, quiet(caption('Week'), caption(clock.weekNumber)), quiet(caption('of'), caption(clock.weeksInYear))))
const wideHead = () => stack({ axis: 'horizontal', justify: 'between', align: 'start', gap: 8 }, shrinks(heading(clock.weekdayLong, clock.monthLong, 24)),
  stack({ axis: 'vertical', align: 'end', gap: 2 }, percent(24), quiet(caption('of'), caption(clock.year))))

/** The page's bars, with the complications in a line over them. */
const barsUnder = (k: number) => stack({ axis: 'vertical', align: 'stretch', justify: 'end', gap: Math.round(10 * k), fill: true },
  modify(stack({ axis: 'horizontal', justify: 'between', gap: Math.round(16 * k) }, ...complicationLines(3, Math.round(16 * k))), padding({ horizontal: 0, vertical: Math.round(8 * k) })),
  // On a larger page the bars take only the height they need at its usual widths, so the line sits near them.
  k === 1 ? bars(280, 68, true) : modify(bars(280, 68, true), frame({ height: Math.round(210 * k) })))

export default widget('haku.year', '1.0.0', 'Year', [], {
  // Ranges by shape (doc 36): wide tiles take the bars; 2×2 and tall tiles the grid, 7 weeks across on tall ones so it
  // runs down the tile. The date stays at the top and the weeks grow into the rest, at the foot. (A fourth
  // layout, 3×2 bars, goes past the package size limit: each draws all 53 weeks.)
  '2x2': pin(smallHead(), cells(9, 6, 120, 74, 2), 3, 0.9),
  '2x3..3x6': pin(smallHead(), cells(7, 8, 120, 140, 2), 3, 0.9),
  '4x2..8x4': pin(wideHead(), bars(280, 56), 3, 0.9),
  // Full Page: the 4x2's bars across the page, as wide as the words over them and kept at its foot; portrait sets the
  // percentage right-aligned over a grid of square weeks, drawn together so they scale as one.
  ...pageLayouts(k => ({ padding: pageInset(k, 40, 48), root: page(heading(clock.weekdayLong, clock.monthLong, Math.round(52 * k)),
    stack({ axis: 'vertical', align: 'end', gap: Math.round(6 * k) }, percent(Math.round(64 * k)),
      stack({ axis: 'horizontal', gap: Math.round(8 * k) }, level(pageCaption('of', 20 * k), 'tertiary'), level(pageCaption(clock.year, 20 * k), 'tertiary'))),
    barsUnder(k)) }),
  k => ({ padding: pageInset(k, 48, 40), root: stack({ axis: 'vertical', align: 'stretch', gap: Math.round(4 * k), fill: true },
    stack({ axis: 'vertical', align: 'stretch', gap: Math.round(10 * k) }, stack({ axis: 'horizontal' }, shrinks(heading(clock.weekdayLong, clock.monthLong, Math.round(52 * k)))),
      stack({ axis: 'vertical', align: 'start', gap: Math.round(4 * k) }, ...complicationLines(3, Math.round(16 * k)))), portraitYear()) })),
}, { label: textSetting('Name', 'Year'), background: backgroundSetting() }, palette, undefined, places(3))
