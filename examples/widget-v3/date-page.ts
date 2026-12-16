import { type V3Node, background, backgroundSetting, textSetting, bleed, clock, frame, modify, paint, stack, text, value, widget } from '@haku/sdk/v3'
import { palette } from './clock-date.ts'

// Date page (HAK-273): a tear-off calendar page. A key-colour band bleeds to the tile edge with the month on it; the day
// sits on the page below and rolls at midnight. In tinted mode the band takes the tint.

const day = (size: number, width?: number) => value(clock.day, { typography: {
  size, weight: 640, numerals: 'proportional', trim: 'cap', ...(width ? { width } : {}) } })
const onBand = (field: typeof clock.month, size: number, weight = 600) =>
  paint(text(field, 'caption', { family: 'mono', size, weight, transform: 'uppercase', tracking: 'wider' }), 'onKey')
/** The band across the top, sized from the tile edge: it reaches the tile's top and side edges past the inset. */
const topBand = (height: number, label: V3Node) => modify(
  stack({ axis: 'vertical', align: 'center', justify: 'center', fill: true }, label),
  frame({ height }), background('accent'), bleed('horizontal'), bleed('top'))

export default widget('haku.date-page', '1.0.0', 'Date page', [], {
  '1x1': stack({ axis: 'vertical', align: 'stretch', fill: true },
    topBand(24, onBand(clock.monthShort, 10)),
    stack({ axis: 'vertical', align: 'center', justify: 'center', fill: true }, day(36))),
  '2x1': stack({ axis: 'horizontal', align: 'stretch', justify: 'start', gap: 14, fill: true },
    modify(stack({ axis: 'vertical', align: 'center', justify: 'center', gap: 2, fill: true },
      onBand(clock.monthShort, 11), onBand(clock.weekday, 10, 500)),
    frame({ width: 56 }), background('accent'), bleed('vertical'), bleed('leading')),
    stack({ axis: 'vertical', justify: 'center', fill: true }, day(46))),
  '2x2': stack({ axis: 'vertical', align: 'stretch', fill: true },
    topBand(38, onBand(clock.monthLong, 11)),
    stack({ axis: 'vertical', align: 'center', justify: 'center', gap: 6, fill: true },
      day(80, 96), text(clock.weekdayLong, 'label', { size: 14, weight: 500 }))),
}, { label: textSetting('Name', 'Date page'), background: backgroundSetting() }, palette)
