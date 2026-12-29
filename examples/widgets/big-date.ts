import { type WidgetNode, backgroundSetting, textSetting, caption, clock, level, paint, stack, text, value, widget } from 'haku-sdk/widgets'
import { pageNumeral, pageCaption, pageInset, pageLayouts, palette, grow } from './clock-date.ts'
import { complicationDials, places } from './complication-line.ts'

// Big date (HAK-273): the day of the month large and zero-padded at regular weight, with the weekday and the month
// (in the key's secondary tone) beside or above it. Proportional figures keep the number centred; it rolls at midnight.

const numeral = (size: number) =>
  value(clock.dayPadded, { typography: { size, weight: 430, numerals: 'proportional', trim: 'cap' } })
const name = (field: typeof clock.weekday, size: number, trim?: 'cap') =>
  text(field, 'body', { size, weight: 550, ...(trim ? { trim } : {}) })
/** "Tue Dec" on one line. */
const header = (size: number) => stack({ axis: 'horizontal', justify: 'center', gap: size * 0.28 },
  name(clock.weekday, size, 'cap'), paint(name(clock.monthShort, size, 'cap'), 'accentSecondary'))
/** The weekday over the month. */
const pair = (weekday: typeof clock.weekday, month: typeof clock.month, size: number, ...more: WidgetNode[]) =>
  stack({ axis: 'vertical', gap: 1 }, name(weekday, size), paint(name(month, size), 'accentSecondary'), ...more)
const beside = (gap: number, ...children: WidgetNode[]) =>
  stack({ axis: 'horizontal', align: 'center', justify: 'center', gap, fill: true }, ...children)

const weekLine = stack({ axis: 'horizontal', gap: 10 }, ...['Week', clock.weekNumber, '·', clock.year]
  .map(part => level(pageCaption(part as Parameters<typeof text>[0], 20), 'tertiary')))

/** The date, and the complications centred at the page's foot. */
const over = (gap: number, date: WidgetNode) => stack({ axis: 'vertical', align: 'stretch', gap: 20, fill: true },
  date, complicationDials(3, { justify: 'center', gap }))

export default widget('haku.big-date', '1.0.0', 'Big date', [], {
  // A 1x1 tile is only about 53 units inside the regular inset at 75% zoom, so it takes the tight one.
  '1x1': { padding: 'tight', root: stack({ axis: 'vertical', align: 'center', justify: 'center', gap: 7, fill: true },
    text(clock.weekday, 'body', { size: 14, weight: 550, trim: 'cap' }), numeral(40)) },
  // Sized for the longest short month ("Sept") inside a 2x1 at 75% zoom, about 121 units wide.
  '2x1': beside(10, numeral(54), pair(clock.weekday, clock.monthShort, 21)),
  // The header is trimmed to its capitals like the numeral, so the pair's ink is centred in the tile (the gap is the
  // mock's, cap to cap).
  '2x2': stack({ axis: 'vertical', align: 'center', justify: 'center', gap: 26, fill: true }, header(24), numeral(104)),
  '4x2, 5x2, 5x3, 6x3, 8x4': grow(beside(18, numeral(120), pair(clock.weekdayLong, clock.monthLong, 24,
    stack({ axis: 'horizontal', gap: 4 }, level(caption('Week'), 'tertiary'), level(caption(clock.weekNumber), 'tertiary'),
      level(caption('·'), 'tertiary'), level(caption(clock.year), 'tertiary'))))),
  // Full Page: the 4x2 and 2x2 faces large. The numeral is scene text there, past the 200 text cap.
  // Beside the longest names on a narrow page they shrink together, so no name is cut short.
  ...pageLayouts({ padding: pageInset(40, 56), root: over(72, grow(beside(44, pageNumeral(clock.dayPadded, 200, { weight: 430 }),
    pair(clock.weekdayLong, clock.monthLong, 52, weekLine)), 1, 0.6)) },
  { padding: pageInset(48, 40), root: over(32, stack({ axis: 'vertical', align: 'center', justify: 'center', gap: 44, fill: true },
    header(44), pageNumeral(clock.dayPadded, 200, { weight: 430 }), weekLine)) }),
}, { label: textSetting('Name', 'Big date'), background: backgroundSetting() }, palette, undefined, places(3))
