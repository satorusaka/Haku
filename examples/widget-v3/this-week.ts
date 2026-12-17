import {
  type V3Node, background, backgroundSetting, textSetting, caption, cell, clip, clock, clockWeekDay, flex, frame, grid, intrinsic, level, modify,
  paint, stack, text, value, when, widget,
} from '@haku/sdk/v3'
import { palette } from './clock-date.ts'

// This week (HAK-273): today inside its week. A strip of seven days in the household's week order, today in a key-colour
// capsule, the weekend quieter. It moves to the next week when the week starts.

const days = [0, 1, 2, 3, 4, 5, 6] as const
function strip(big: boolean): V3Node {
  const size = big ? 15 : 11, disc = big ? 26 : 18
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
      modify(level(text(clockWeekDay(i).narrow, 'caption', { size: 10 }), 'tertiary'), frame({ height: 15 }))))),
    ...days.map(i => cell(2, i + 1, date(i))),
  ]))
}
const name = (field: typeof clock.weekday, size: number) => text(field, 'body', { size, weight: 550 })
const fill = { axis: 'vertical', align: 'stretch', justify: 'between', fill: true } as const

export default widget('haku.this-week', '1.0.0', 'This week', [], {
  '2x1': stack({ axis: 'vertical', align: 'stretch', justify: 'center', fill: true }, strip(false)),
  '2x2': stack(fill,
    stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 12 },
      value(clock.dayPadded, { typography: { size: 50, weight: 430, numerals: 'proportional', trim: 'cap' } }),
      stack({ axis: 'vertical', gap: 1 }, name(clock.weekday, 18), paint(name(clock.monthShort, 18), 'accentSecondary'))),
    strip(false)),
  '4x2': stack(fill,
    stack({ axis: 'horizontal', justify: 'between', align: 'start' },
      stack({ axis: 'vertical', gap: 1 },
        stack({ axis: 'horizontal', gap: 6 }, name(clock.weekdayLong, 24), name(clock.day, 24)),
        paint(name(clock.monthLong, 24), 'accentSecondary')),
      stack({ axis: 'horizontal', gap: 4 }, level(caption('Week'), 'tertiary'), level(caption(clock.weekNumber), 'tertiary'))),
    strip(true)),
}, { label: textSetting('Name', 'This week'), background: backgroundSetting() }, palette)
