import { frame, joined, modify, padding, repeatList, stack, strip, text, when } from 'haku-sdk/widgets'
import type { WidgetNode, WidgetRef } from 'haku-sdk/widgets'

type Rest = Readonly<Record<'text' | 'count' | 'items', WidgetRef>>
type Options = { one: string; other: string; size?: number; /** A colour field, for a mark in each colour of the rows left out. */ marks?: string; tinted?: 'keep' }

/** The line for the rows that don't fit: "2 more events", with a mark in each of their colours. */
export const moreLine = ({ one, other, size = 11, marks, tinted }: Options) => ({ text: words, count, items }: Rest): WidgetNode => {
  const line = (noun?: string) => text(noun ? joined(' ', words, noun) : words, 'label', { size, leading: 'tight', numerals: 'proportional' })
  // A row of marks starts at the top of the line, so this centres them on the words.
  const inset = padding({ horizontal: 0, vertical: Math.max(0, Math.round(size * 0.55 - 5)) })
  return stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 5 },
    ...(marks ? [when(repeatList(items, { limit: 8, axis: 'horizontal', gap: 2, distinct: marks,
      item: item => modify(strip(item[marks]!, tinted ? { tinted } : {}), frame({ width: 3, height: 10 }), inset) }), { field: count, present: true })] : []),
    when(line(one), { field: count, equals: 1 }), when(line(other), { field: count, above: 1 }), when(line(), { field: count, present: false }))
}
