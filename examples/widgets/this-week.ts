import {
  type WidgetNode, background, backgroundSetting, textSetting, caption, cell, clip, clock, clockWeekDay, flex, frame, grid, intrinsic, level, modify,
  padding, paint, stack, text, value, when, widget,
} from 'haku-sdk/widgets'
import { pageNumeral, pageCaption, pageInset, pageLayouts, palette } from './clock-date.ts'
import { complicationLines, places } from './complication-line.ts'

// This week (HAK-273): today inside its week. A strip of seven days in the household's week order, today in a key-colour
// capsule, the weekend quieter. It moves to the next week when the week starts. `big` scales the strip (a number on pages).

const days = [0, 1, 2, 3, 4, 5, 6] as const
function strip(big: boolean | number): WidgetNode {
  const k = typeof big === 'number' ? big : 1
  const size = typeof big === 'number' ? 15 * k : big ? 15 : 11, disc = typeof big === 'number' ? 26 * k : big ? 26 : 18
  const number = (day: ReturnType<typeof clockWeekDay>, weight: number) =>
    text(day.day, 'body', { size, weight, numerals: 'proportional' })
  const date = (i: typeof days[number]) => {
    const day = clockWeekDay(i)
    return stack({ axis: 'vertical', align: 'center' },
      when(modify(stack({ axis: 'vertical', align: 'center', justify: 'center', fill: true }, paint(number(day, 650), 'onKey')),
        frame({ width: disc, height: disc }), background('accent'), clip(disc / 2)), { field: day.today, equals: true }),
      when(modify(stack({ axis: 'vertical', align: 'center', justify: 'center' }, number(day, 400)), frame({ height: disc })),
        { field: day.today, equals: false }, { field: day.weekend, equals: false }),
      when(modify(stack({ axis: 'vertical', align: 'center', justify: 'center' }, level(number(day, 400), 'secondary')), frame({ height: disc })),
        { field: day.today, equals: false }, { field: day.weekend, equals: true }))
  }
  // Wrapped so the grid keeps its own height in a column that spreads its children apart.
  return stack({ axis: 'vertical', align: 'stretch' }, grid(days.map(() => flex()), [intrinsic(), intrinsic()], [
    // No grid gap: on 2x1 a column is barely wider than today's disc. The labels' frame spaces the rows instead.
    ...days.map(i => cell(1, i + 1, stack({ axis: 'vertical', align: 'center' },
      modify(level(text(clockWeekDay(i).narrow, 'caption', { size: 10 * k }), 'tertiary'), frame({ height: 15 * k }))))),
    ...days.map(i => cell(2, i + 1, date(i))),
  ]))
}
const name = (field: typeof clock.weekday, size: number) => text(field, 'body', { size, weight: 550 })
const fill = { axis: 'vertical', align: 'stretch', justify: 'between', fill: true } as const

const weekLine = (k: number) => stack({ axis: 'horizontal', justify: 'start', gap: Math.round(8 * k) },
  level(pageCaption('Week', 20 * k), 'tertiary'), level(pageCaption(clock.weekNumber, 20 * k), 'tertiary'))

export default widget('haku.this-week', '1.0.0', 'This week', [], {
  '2x1': stack({ axis: 'vertical', align: 'stretch', justify: 'center', fill: true }, strip(false)),
  // Wider and taller (doc 36): the date stays at the top; the week strip spans the foot.
  '2x2..3x3': stack(fill,
    stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 12 },
      value(clock.dayPadded, { typography: { size: 50, weight: 430, numerals: 'proportional', trim: 'cap' } }),
      stack({ axis: 'vertical', gap: 1 }, name(clock.weekday, 18), paint(name(clock.monthShort, 18), 'accentSecondary'))),
    strip(false)),
  '4x2..8x4': stack(fill,
    stack({ axis: 'horizontal', justify: 'between', align: 'start' },
      stack({ axis: 'vertical', gap: 1 },
        stack({ axis: 'horizontal', gap: 6 }, name(clock.weekdayLong, 24), name(clock.day, 24)),
        paint(name(clock.monthLong, 24), 'accentSecondary')),
      stack({ axis: 'horizontal', gap: 4 }, level(caption('Week'), 'tertiary'), level(caption(clock.weekNumber), 'tertiary'))),
    strip(true)),
  // Full Page: the 4x2 large, the strip across the page; portrait adds the day as a large numeral (scene text, past the cap).
  ...pageLayouts(k => ({ padding: pageInset(k, 44, 52), root: stack(fill,
    stack({ axis: 'horizontal', justify: 'between', align: 'start' },
      stack({ axis: 'vertical', gap: Math.round(2 * k) },
        stack({ axis: 'horizontal', gap: Math.round(14 * k) }, name(clock.weekdayLong, Math.round(56 * k)), name(clock.day, Math.round(56 * k))),
        paint(name(clock.monthLong, Math.round(56 * k)), 'accentSecondary')),
      stack({ axis: 'vertical', align: 'end', gap: Math.round(10 * k) }, weekLine(k), ...complicationLines(3, Math.round(17 * k)))),
    strip(2.8 * k)) }),
  k => ({ padding: pageInset(k, 56, 36), root: stack(fill,
    stack({ axis: 'vertical', align: 'stretch', gap: Math.round(12 * k) }, weekLine(k),
      stack({ axis: 'vertical', gap: Math.round(2 * k) }, name(clock.weekdayLong, Math.round(64 * k)), paint(name(clock.monthLong, Math.round(64 * k)), 'accentSecondary')),
      // In a row of its own: a framed scene in a column centres across it.
      stack({ axis: 'horizontal', justify: 'start' }, pageNumeral(clock.dayPadded, 200 * k, { weight: 430 }, 'start')),
      modify(stack({ axis: 'vertical', align: 'start', gap: Math.round(10 * k) }, ...complicationLines(3, Math.round(17 * k))), padding({ horizontal: 0, vertical: Math.round(10 * k) }))),
    strip(1.9 * k)) })),
}, { label: textSetting('Name', 'This week'), background: backgroundSetting() }, palette, undefined, places(3))
