import { type V3Node, backgroundSetting, hourCycleSetting, textSetting, clock, modify, paint, stack, value, widget } from '@haku/sdk/v3'
import { dayPeriod, palette, weekColumn } from './clock-date.ts'

// Stacked (HAK-273): tall StandBy-style numerals in Google Sans Flex at roundness 40, minutes in the key colour, no
// colon at any size. The week runs down the right side with today lit; its date glides to the new day at midnight.
// Changed digits roll. The 2x1 and 4x2 cut is lighter and narrower so the digits fill the tile's height.

const regular = { family: 'sans', roundness: 40, width: 30, weight: 650, numerals: 'tabular', trim: 'cap' } as const
const light = { ...regular, width: 25, weight: 520 } as const
type Cut = typeof regular | typeof light

const hours = (size: number, cut: Cut = regular) => value(clock.hours, { typography: { ...cut, size } })
const minutes = (size: number, cut: Cut = regular) => paint(value(clock.minutes, { typography: { ...cut, size } }), 'accent')

/** Hours and minutes on one line, split by colour and a small gap, AM/PM beside them on 12-hour households. */
const line = (size: number, gap: number, cut: Cut): V3Node => modify(
  stack({ axis: 'horizontal', align: 'center', gap }, hours(size, cut), minutes(size, cut)),
  dayPeriod(size > 100 ? 14 : 10, size * 0.05))

const face = (digits: V3Node, week: V3Node) =>
  stack({ axis: 'horizontal', align: 'center', justify: 'between', fill: true }, digits, week)

export default widget('haku.stacked', '1.0.0', 'Stacked clock', [], {
  // A 1x1 tile is only about 53 units inside the regular inset at 75% zoom, so it takes the tight one.
  '1x1': { padding: 'tight', root: face(stack({ axis: 'vertical', gap: 5 }, hours(32), minutes(32)), weekColumn(50, 6.5, 2, 2)) },
  '2x1': face(line(60, 5, light), weekColumn(52, 6.5, 3, 2)),
  '2x2': face(stack({ axis: 'vertical', justify: 'center', gap: 9 },
    hours(84), modify(minutes(84), dayPeriod(13, 4.2))), weekColumn(132, 9, 3, 3)),
  '4x2': face(line(168, 8, light), weekColumn(132, 11, 3, 5)),
}, { label: textSetting('Name', 'Stacked clock'), hourCycle: hourCycleSetting(), background: backgroundSetting() }, palette)
