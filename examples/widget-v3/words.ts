import { backgroundSetting, hourCycleSetting, textSetting, caption, clock, level, stack, text, widget } from '@haku/sdk/v3'
import { palette } from './clock-date.ts'

// Word clock (HAK-273): the time in words, set in Fraunces, with the exact time in mono above it. The phrase
// crossfades when it changes. English households get the phrase; other locales show the time.

const words = (size: number, weight: number, lines: 3 | 4 = 3, field = clock.words) =>
  text(field, 'body', { family: 'serif', size, weight, lines, numerals: 'proportional' })
const fill = { axis: 'vertical', justify: 'between', fill: true } as const
const date = stack({ axis: 'horizontal', gap: 4 },
  level(caption(clock.weekdayLong), 'tertiary'), level(caption(clock.day), 'tertiary'), level(caption(clock.monthShort), 'tertiary'))

export default widget('haku.words', '1.0.0', 'Word clock', [], {
  '2x1': { padding: 'tight', root: stack({ axis: 'vertical', justify: 'center', fill: true }, words(16, 400)) },
  '2x2': stack(fill, caption(clock.shortTime), words(24, 360, 4)),
  '4x2': stack(fill,
    stack({ axis: 'horizontal', justify: 'between', align: 'start' }, caption(clock.shortTime), date),
    words(28, 340, 3, clock.wordsSentence)),
}, { label: textSetting('Name', 'Word clock'), hourCycle: hourCycleSetting(), background: backgroundSetting() }, palette)
