import { clock, level, preview, setting, stack, value, when, widget } from 'haku-sdk/widgets'
import type { WidgetNode, WidgetPredicate, WidgetRef } from 'haku-sdk/widgets'
import { moment } from './samples.ts'
import { allDone, check, due, left, line, lists, name, named, onlyToday, palette, sampleLists, serif, settings, tasks, unnamed } from './to-do-parts.ts'

// To-do (HAK-737): the day's tasks in a serif, crossed out by hand. The heading is the weekday, until it has a name.

const heading = (size: number): WidgetNode[] => {
  const words = (field: WidgetRef, ...when_: WidgetPredicate[]) => when(serif(field, size, 300, { italic: true, tracking: 'tight', lines: 1 }), ...when_)
  return [words(clock.weekdayLong, unnamed), words(setting(settings, 'label'), named)]
}
const remaining = (size: number) => left(count => stack({ axis: 'horizontal', align: 'baseline', gap: size * 0.3 },
  value(count, { digits: 0, level: 'secondary', typography: { family: 'serif', size, weight: 320 } }), level(serif('left', size, 320), 'secondary')))
const list = (size: number, count: number, row: Parameters<typeof line>[0], done: number) => ({ root: stack({ axis: 'vertical', align: 'stretch', gap: size / 3, fill: true },
  stack({ axis: 'horizontal', align: 'baseline', justify: 'between', gap: 12 }, ...heading(size), remaining(count)),
  tasks({ limit: 40, row: line(row), empty: allDone(done) })) })

const quiet = (words: string) => level(serif(words, 14, 320), 'secondary')
const toDo = widget('haku.to-do', '1.0.0', 'To-do', [lists], {
  '2x2': { root: stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 6, fill: true }, ...heading(24),
    tasks({ limit: 1, more: 11, empty: allDone(28),
      row: task => check(task, on => stack({ axis: 'vertical', align: 'start', gap: 4 }, ...due(task, 11), name(task, on, 18, 3))) })) },
  '4x2, 5x2, 6x2': { root: stack({ axis: 'horizontal', gap: 18, fill: true },
    stack({ axis: 'vertical', justify: 'between' },
      left(count => value(count, { digits: 0, typography: { family: 'serif', size: 76, weight: 300, trim: 'cap', numerals: 'proportional' } })),
      when(quiet('left today'), onlyToday), when(quiet('left'), { ...onlyToday, not: true })),
    tasks({ limit: 12, row: line({ size: 15.5, box: 18, inset: 5, gap: 10, due: false }), empty: allDone(34), more: 11 })) },
  '3x3..6x3': list(28, 14, { size: 15.5, box: 18, inset: 5.5, gap: 10 }, 38),
  '3x4..6x10': list(36, 15, { size: 16.5, box: 19, inset: 6.5, gap: 11 }, 46),
}, settings, palette)

export default preview(toDo, { ...moment, reports: { lists: sampleLists } })
