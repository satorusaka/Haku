import { type V3Node, backgroundSetting, textSetting, caption, clock, paint, stack, text, widget } from '@haku/sdk/v3'
import { palette } from './clock-date.ts'

// Serif date (HAK-273): the date in Fraunces, set like a letterhead, the month in sage. Words only, so the serif's
// proportional figures never shift; it crossfades at midnight.

const serif = (field: typeof clock.day, size: number, weight: number, lines?: 1 | 2) =>
  text(field, 'body', { family: 'serif', size, weight, numerals: 'proportional', ...(lines ? { lines } : {}) })
/** "15 December", the month in sage. */
const dayMonth = (size: number, weight: number) => stack({ axis: 'horizontal', gap: size * 0.25 },
  serif(clock.day, size, weight), paint(serif(clock.monthLong, size, weight), 'sage'))
const page = (...children: V3Node[]) => stack({ axis: 'vertical', justify: 'between', fill: true }, caption(clock.year),
  stack({ axis: 'vertical', gap: 2 }, ...children))

export default widget('haku.serif-date', '1.0.0', 'Serif date', [], {
  '2x1': stack({ axis: 'vertical', justify: 'center', fill: true }, serif(clock.weekdayLong, 24, 420, 1), dayMonth(14, 320)),
  '2x2': page(serif(clock.weekdayLong, 24, 400, 1), dayMonth(16, 300)),
  '4x2': page(serif(clock.dateWordsDay, 32, 380, 2), paint(serif(clock.dateWordsMonth, 32, 300, 1), 'sage')),
}, { label: textSetting('Name', 'Serif date'), background: backgroundSetting() }, palette)
