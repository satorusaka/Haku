import { type V3Node, backgroundSetting, textSetting, caption, clock, level, paint, stack, text, value, widget } from '@haku/sdk/v3'
import { palette } from './clock-date.ts'

// Big date (HAK-273): the day of the month large and zero-padded at regular weight, with the weekday and the month
// (in sage) beside or above it. Proportional figures keep the number centred; it rolls at midnight.

const numeral = (size: number) =>
  value(clock.dayPadded, { typography: { size, weight: 430, numerals: 'proportional', trim: 'cap' } })
const name = (field: typeof clock.weekday, size: number) => text(field, 'body', { size, weight: 550 })
/** "Tue Dec" on one line. */
const header = (size: number) => stack({ axis: 'horizontal', justify: 'center', gap: size * 0.28 },
  name(clock.weekday, size), paint(name(clock.monthShort, size), 'sage'))
/** The weekday over the month. */
const pair = (weekday: typeof clock.weekday, month: typeof clock.month, size: number, ...more: V3Node[]) =>
  stack({ axis: 'vertical', gap: 1 }, name(weekday, size), paint(name(month, size), 'sage'), ...more)
const beside = (gap: number, ...children: V3Node[]) =>
  stack({ axis: 'horizontal', align: 'center', justify: 'center', gap, fill: true }, ...children)

export default widget('haku.big-date', '1.0.0', 'Big date', [], {
  // A 1x1 tile is only about 53 units inside the regular inset at 75% zoom, so it takes the tight one.
  '1x1': { padding: 'tight', root: stack({ axis: 'vertical', align: 'center', justify: 'center', gap: 7, fill: true },
    text(clock.weekday, 'body', { size: 14, weight: 550, trim: 'cap' }), numeral(40)) },
  '2x1': beside(12, numeral(58), pair(clock.weekday, clock.monthShort, 24)),
  '2x2': stack({ axis: 'vertical', align: 'center', justify: 'center', gap: 12, fill: true }, header(24), numeral(104)),
  '4x2': beside(18, numeral(120), pair(clock.weekdayLong, clock.monthLong, 24,
    stack({ axis: 'horizontal', gap: 4 }, level(caption('Week'), 'tertiary'), level(caption(clock.weekNumber), 'tertiary'),
      level(caption('·'), 'tertiary'), level(caption(clock.year), 'tertiary')))),
}, { label: textSetting('Name', 'Big date'), background: backgroundSetting() }, palette)
