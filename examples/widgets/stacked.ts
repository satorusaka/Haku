import { scene, sceneText, type WidgetNode, backgroundSetting, hourCycleSetting, textSetting, clock, frame, modify, paint, scaleToFill, stack, text, value, when, widget } from 'haku-sdk/widgets'
import { FIGURE_DROP, MONO_ADVANCE, dayPeriod, pageInset, pageLayouts, palette, weekColumn } from './clock-date.ts'
import { complicationDials, places } from './complication-line.ts'

// Stacked (HAK-273): tall StandBy-style numerals in Google Sans Flex at roundness 40, minutes in the key colour, no
// colon at any size. The week runs down the right side with today lit; its date glides to the new day at midnight.
// Changed digits roll. The 2x1 and 4x2 cut is lighter and narrower so the digits fill the tile's height.
// Sizes fit the real tile (cols × 80 − 8 units, about 3 less at 75% zoom), not the mock's 80-unit cells: the digits' cap
// height fills the inside of the tile and the week column's capitals line up with the digits' top and baseline.

const regular = { family: 'sans', roundness: 40, width: 30, weight: 650, numerals: 'tabular', trim: 'cap' } as const
const light = { ...regular, width: 25, weight: 520 } as const
type Cut = typeof regular | typeof light

const hours = (size: number, cut: Cut = regular) => value(clock.hours, { typography: { ...cut, size } })
const minutes = (size: number, cut: Cut = regular) => paint(value(clock.minutes, { typography: { ...cut, size } }), 'accent')

/** Hours and minutes on one line, split by colour and a small gap, AM/PM beside them on 12-hour households. */
const line = (size: number, gap: number, cut: Cut): WidgetNode => modify(
  stack({ axis: 'horizontal', align: 'center', gap }, hours(size, cut), minutes(size, cut)),
  dayPeriod(size > 100 ? 14 : 10, size * 0.05))

// Doc 36: the digits grow into all the room beside the week, so they fill the tile whatever its real size on the display
// (cells aren't square, and zoom changes them): the sizes below are the authored size, scaled from half to three times.
const face = (digits: WidgetNode, week: WidgetNode, gap = 4) =>
  stack({ axis: 'horizontal', align: 'center', justify: 'between', gap, fill: true },
    modify(digits, scaleToFill({ min: 0.5, max: 3, align: 'start' })), week)

// Full Page: the 4x2's light cut drawn as scene text, so the numerals scale to fill the page past the text cap; the week
// down the right. Landscape keeps the 4x2's one line; portrait stacks hours over minutes.
const S = 100, G = 3.5, W = 190, H = 76
type Anchor = 'start' | 'middle' | 'end'
/** The hours and minutes, each centred on its point: a round digit's top would be cut off without the drop. */
const time = (size: [number, number], h: [number, number, Anchor], m: [number, number, Anchor]) => scene(size, [
  sceneText([h[0], h[1] + S * FIGURE_DROP], clock.hours, S, 'ink', { family: 'sans', roundness: 40, width: 25, weight: 520, anchor: h[2] }),
  sceneText([m[0], m[1] + S * FIGURE_DROP], clock.minutes, S, 'accent', { family: 'sans', roundness: 40, width: 25, weight: 520, anchor: m[2] }),
], { equivalent: clock.shortTime, cadence: 'minute' })
/** The numerals fill the room beside the week. */
const numerals = (digits: WidgetNode) => stack({ axis: 'vertical', align: 'stretch', justify: 'center', fill: true }, digits)
/** The week down the side, smaller on a low page with complications under it, AM/PM over it on 12-hour households (an overlay on the numerals would stop them filling). */
const pageWeek = (k: number, size: number, gap: number) => modify(stack({ axis: 'vertical', align: 'stretch' }, modify(stack({ axis: 'vertical', justify: 'center', gap: Math.round(14 * k) },
  when(text(clock.dayPeriod, 'caption', { family: 'mono', weight: 600, size: Math.round(size * k), transform: 'uppercase', tracking: 'wide' }), { field: clock.h12, equals: true }),
  weekColumn(Math.round(300 * k), Math.round(size * k), 3, Math.round(gap * k))), scaleToFill({ min: 0.7, max: 1, align: 'end' }))),
  frame({ width: Math.ceil((size * MONO_ADVANCE * 5 + gap) * k) + 2, height: 'fill' }))
/** The clock, and the complications along the page's foot. */
const over = (k: number, clock: WidgetNode, dials: WidgetNode) => stack({ axis: 'vertical', align: 'stretch', gap: Math.round(20 * k), fill: true }, clock, dials)
export default widget('haku.stacked', '1.0.0', 'Stacked clock', [], {
  // A 1x1 tile is only about 53 units inside the regular inset at 75% zoom, so it takes the tight one.
  '1x1': { padding: 'tight', root: face(stack({ axis: 'vertical', gap: 5 }, hours(32), minutes(32)), weekColumn(50, 6.5, 2, 2)) },
  // A 2x1 is only 44 units inside the regular inset, so the digits take a shallower one top and bottom: their ink then
  // sits as far from the top and bottom edges as from the sides.
  '2x1': { padding: { vertical: 8, start: 14, end: 14 }, root: face(line(60, 5, light), weekColumn(46, 6.5, 3, 2)) },
  '2x2..3x3': face(stack({ axis: 'vertical', justify: 'center', gap: 8 },
    hours(78), modify(minutes(78), dayPeriod(13, 3.9))), weekColumn(124, 9, 3, 3)),
  // The 2x2 drawn at the 4x4's inside (256 units against 124) with a 28-unit inset: hours over minutes, the week down the right.
  '4x4..6x6': { padding: 28, root: face(stack({ axis: 'vertical', justify: 'center', gap: 17 },
    hours(161), modify(minutes(161), dayPeriod(27, 8.1))), weekColumn(256, 19, 3, 6), 12) },
  '4x2..6x3': face(line(168, 8, light), weekColumn(126, 11, 3, 5)),
  ...pageLayouts(k => ({ padding: pageInset(k, 32, 48), root: over(k, stack({ axis: 'horizontal', align: 'stretch', gap: Math.round(48 * k), fill: true },
    numerals(time([W, H], [W / 2 - G, H / 2, 'end'], [W / 2 + G, H / 2, 'start'])), pageWeek(k, 22, 10)), complicationDials(4, k, { justify: 'between', gap: 24 })) }),
  k => ({ padding: pageInset(k, 48, 36), root: over(k, stack({ axis: 'horizontal', align: 'stretch', gap: Math.round(28 * k), fill: true },
    numerals(time([100, 172], [50, 42, 'middle'], [50, 130, 'middle'])), pageWeek(k, 20, 8)), complicationDials(4, k, { justify: 'between', gap: 16, size: 24 })) })),
}, { label: textSetting('Name', 'Stacked clock'), hourCycle: hourCycleSetting(), background: backgroundSetting() }, palette, undefined, places(4))
