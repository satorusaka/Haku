import { type WidgetNode, backgroundSetting, textSetting, caption, clock, level, modify, padding, paint, stack, text, widget } from 'haku-sdk/widgets'
import { pageCaption, pageInset, pageLayouts, palette, pin } from './clock-date.ts'
import { complicationLines, places } from './complication-line.ts'

// Serif date (HAK-273): the date in Fraunces, set like a letterhead, the month in the key's secondary tone. Words only, so the serif's
// proportional figures never shift; it crossfades at midnight.

// Tight leading: the smallest 2x1 and 4x2 tiles (75% zoom on a 7″ Pi) are 66 and 142 units tall, so they take a
// shallower inset top and bottom to hold the lines whole; text squeezed below its line box would cut its descenders.
// The host keeps room for descenders and accents past a tight line box, so "Thursday" keeps its y.
const shallow = { vertical: 12, start: 14, end: 14 }
const serif = (field: typeof clock.day, size: number, weight: number, lines?: 1 | 2) =>
  text(field, 'body', { family: 'serif', size, weight, numerals: 'proportional', leading: 'tight', ...(lines ? { lines } : {}) })
/** "15 December", the month in the key's secondary tone. */
const dayMonth = (size: number, weight: number) => stack({ axis: 'horizontal', gap: size * 0.25 },
  serif(clock.day, size, weight), paint(serif(clock.monthLong, size, weight), 'accentSecondary'))
/**
 * The year over the date. The mono figures' ink and the serif capital's ink start within half a unit of each other, but
 * a T, W or F sets its stem well in from its thin crossbar or serif, so the year starts a unit in to line up with the
 * weekday by eye rather than by its outermost serif.
 */
const year = stack({ axis: 'horizontal', justify: 'start', gap: 0 }, modify(caption(clock.year), padding({ horizontal: 1, vertical: 0 })))
// No gap under the year: the serif's own leading spaces it, and the smallest 4x2 needs the room.
const page = (...children: WidgetNode[]) => stack({ axis: 'vertical', justify: 'between', gap: 0, fill: true }, year,
  stack({ axis: 'vertical', gap: 2 }, ...children))

const letterhead = (k: number, vertical: number, side: number, size: number) => ({ padding: pageInset(k, vertical, side),
  root: stack({ axis: 'vertical', justify: 'between', gap: 0, fill: true },
    stack({ axis: 'horizontal', justify: 'between', align: 'start', gap: Math.round(20 * k) }, level(pageCaption(clock.year, 22 * k), 'tertiary'),
      stack({ axis: 'vertical', align: 'end', gap: Math.round(4 * k) }, ...complicationLines(2, Math.round(16 * k)))),
    stack({ axis: 'vertical', gap: Math.round(4 * k) }, serif(clock.dateWordsDay, Math.round(size * k), 380, 2),
      paint(serif(clock.dateWordsMonth, Math.round(size * k), 300, 1), 'accentSecondary'))) })

export default widget('haku.serif-date', '1.0.0', 'Serif date', [], {
  '2x1': { padding: shallow, root: stack({ axis: 'vertical', justify: 'center', gap: 0, fill: true }, serif(clock.weekdayLong, 22, 420, 1), dayMonth(14, 320)) },
  // 22 keeps "Wednesday" whole on one line in the 121–127 units inside a 2-wide tile.
  // Wider and taller (doc 36): the year stays at the top and the date grows into the rest, at the foot.
  '2x2..3x3': pin(year, stack({ axis: 'vertical', gap: 2 }, serif(clock.weekdayLong, 22, 400, 1), dayMonth(16, 300)), 3, 0.9),
  '4x2..8x4': { padding: shallow, root: pin(year, stack({ axis: 'vertical', gap: 2 },
    serif(clock.dateWordsDay, 30, 380, 1), paint(serif(clock.dateWordsMonth, 30, 300, 1), 'accentSecondary')), 3, 0.6) },
  // Full Page: the 4x2's letterhead large, the year in quiet mono at the top.
  ...pageLayouts(k => letterhead(k, 40, 64, 84), k => letterhead(k, 56, 32, 56)),
}, { label: textSetting('Name', 'Serif date'), background: backgroundSetting() }, palette, undefined, places(2))
