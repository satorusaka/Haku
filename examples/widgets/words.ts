import { type WidgetNode, backgroundSetting, hourCycleSetting, textSetting, caption, clock, frame, level, modify, rule, scaleToFill, stack, text, widget } from 'haku-sdk/widgets'
import { pageCaption, pageInset, pageLayouts, palette } from './clock-date.ts'
import { complicationLines, places } from './complication-line.ts'

// Word clock (HAK-273): the time in words, set in Fraunces, with the exact time in mono above it. The phrase
// crossfades when it changes. English households get the phrase; other locales show the time.

const words = (size: number, weight: number, lines: 3 | 4 = 3, field = clock.words) =>
  text(field, 'body', { family: 'serif', size, weight, lines, numerals: 'proportional' })
const fill = { axis: 'vertical', justify: 'between', fill: true } as const
const date = stack({ axis: 'horizontal', gap: 4 },
  level(caption(clock.weekdayLong), 'tertiary'), level(caption(clock.day), 'tertiary'), level(caption(clock.monthShort), 'tertiary'))

const pageDate = (k: number) => stack({ axis: 'horizontal', gap: Math.round(10 * k) },
  level(pageCaption(clock.weekdayLong, 20 * k), 'tertiary'), level(pageCaption(clock.day, 20 * k), 'tertiary'), level(pageCaption(clock.monthShort, 20 * k), 'tertiary'))

/** The sentence, and the complications under a rule. */
const foot = (k: number, sentence: WidgetNode) => modify(stack({ axis: 'vertical', align: 'stretch', gap: Math.round(14 * k) }, sentence,
  stack({ axis: 'vertical', align: 'stretch', gap: Math.round(14 * k) }, rule(), stack({ axis: 'horizontal', justify: 'between', gap: Math.round(16 * k) }, ...complicationLines(3, Math.round(16 * k))))), frame({ width: 'fill' }))

export default widget('haku.words', '1.0.0', 'Word clock', [], {
  '2x1': { padding: 'tight', root: stack({ axis: 'vertical', justify: 'center', fill: true }, words(16, 400)) },
  '2x2': stack(fill, caption(clock.shortTime), words(24, 360, 4)),
  '4x2': stack(fill,
    stack({ axis: 'horizontal', justify: 'between', align: 'start' }, caption(clock.shortTime), date),
    words(28, 340, 3, clock.wordsSentence)),
  // Wider and taller (doc 36): the time and date stay on top; the sentence grows to fill the rest, sitting at the
  // bottom, and a long one shrinks to fit.
  '5x2..8x4': stack(fill,
    stack({ axis: 'horizontal', justify: 'between', align: 'start' }, caption(clock.shortTime), date),
    modify(words(28, 340, 3, clock.wordsSentence), scaleToFill({ min: 0.6, max: 3, align: 'start', vertical: 'end' }))),
  // Full Page: the 4x2's sentence large, the time and date in mono capitals over it.
  ...pageLayouts(k => ({ padding: pageInset(k, 40, 56), root: stack(fill,
    stack({ axis: 'horizontal', justify: 'between', align: 'start' }, pageCaption(clock.shortTime, 20 * k), pageDate(k)),
    foot(k, words(Math.round(72 * k), 300, 3, clock.wordsSentence))) }),
  k => ({ padding: pageInset(k, 48, 40), root: stack(fill,
    stack({ axis: 'vertical', gap: Math.round(6 * k) }, pageCaption(clock.shortTime, 20 * k), pageDate(k)),
    foot(k, words(Math.round(60 * k), 300, 4, clock.wordsSentence))) })),
}, { label: textSetting('Name', 'Word clock'), hourCycle: hourCycleSetting(), background: backgroundSetting() }, palette, undefined, places(3))
