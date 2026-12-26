import { fitList, icon, layoutPriority, level, modify, padding, paint, stack, text, value, when } from 'haku-sdk/widgets'
import type { WidgetNode, WidgetPredicate, WidgetRef } from 'haku-sdk/widgets'
import { moreLine } from './more-line.ts'

// Shared by the widgets about Haku itself (HAK-607): Haku status, Integrations, Displays and Updates. A healthy row stays
// quiet; trouble says what is wrong and for how long, in words as well as colour.
export type Item = Readonly<Record<string, WidgetRef>>
type Text = Parameters<typeof text>[0]
type Glyph = Parameters<typeof icon>[0]

export const hakuPalette = {
  good: { light: '#1f9d55', dark: '#4cd97b' }, warn: { light: '#b86e00', dark: '#f5b83d' }, bad: { light: '#d1372c', dark: '#ff6b5e' },
}
export const is = (field: WidgetRef, equals: string | boolean | number, not = false): WidgetPredicate => ({ field, equals, ...(not ? { not: true as const } : {}) })

export const col = (gap: number, justify: 'start' | 'center' | 'end' | 'between', ...children: WidgetNode[]) =>
  stack({ axis: 'vertical', align: 'stretch', justify, gap, fill: true }, ...children)
export const lines = (gap: number, ...children: WidgetNode[]) => stack({ axis: 'vertical', align: 'start', gap }, ...children)
export const row = (gap: number, ...children: WidgetNode[]) => stack({ axis: 'horizontal', align: 'center', justify: 'start', gap }, ...children)
export const between = (gap: number, ...children: WidgetNode[]) => stack({ axis: 'horizontal', align: 'center', justify: 'between', gap }, ...children)
export const onBaseline = (gap: number, ...children: WidgetNode[]) => stack({ axis: 'horizontal', align: 'baseline', gap }, ...children)

export const strong = (words: Text, size = 13) => text(words, 'body', { size, weight: 'medium', lines: 1 })
export const quiet = (words: Text, size = 12, tone: 'secondary' | 'tertiary' = 'tertiary') => level(text(words, 'body', { size, lines: 1, leading: 'normal' }), tone)
export const tinted = (words: Text, color: string, weight: 'regular' | 'medium' = 'regular') => paint(text(words, 'body', { size: 12, weight, lines: 1, leading: 'normal' }), color)

type NumberStyle = { size?: number; weight?: 'light' | 'regular' | 'medium'; paint?: string; level?: 'secondary' | 'tertiary' }
export const count = (field: WidgetRef, { size = 13, weight = 'medium', ...look }: NumberStyle = {}) =>
  ({ ...value(field, { digits: 0, typography: { size, weight } }), ...look }) as WidgetNode
/** How long ago, such as "14 mins". */
export const ago = (field: WidgetRef) => ({ ...value(field, { format: 'duration', direction: 'since', style: 'largest', typography: { size: 12 } }), level: 'tertiary' }) as WidgetNode

/** The title row, with something at its end. The title keeps its width first. */
export const heading = (glyph: Glyph, title: Text, ...end: WidgetNode[]) =>
  between(8, row(6, level(icon(glyph, undefined, 16), 'secondary'), level(modify(strong(title), layoutPriority(1)), 'secondary')), ...end)

/** An item's icon, in the colour of its trouble. */
export const glyphOf = (item: Item, size = 18) => [
  when(paint(icon(item.icon!, undefined, size), 'bad'), is(item.state!, 'down')),
  when(paint(icon(item.icon!, undefined, size), 'warn'), is(item.state!, 'warn')),
  when(level(icon(item.icon!, undefined, size), 'secondary'), is(item.state!, 'ok')),
]
/** The end of an item's row: its state, and how long for one that can't be reached. */
export const stateOf = (item: Item) => stack({ axis: 'horizontal', align: 'center', justify: 'end', gap: 0 },
  when(row(5, tinted(item.word!, 'bad', 'medium'), when(ago(item.since!), { field: item.since!, present: true })), is(item.state!, 'down')),
  when(tinted(item.word!, 'warn', 'medium'), is(item.state!, 'warn')),
  when(quiet(item.word!), is(item.state!, 'ok')))
export const itemLine = (item: Item) => between(8, row(9, ...glyphOf(item), strong(item.name!)), stateOf(item))

type ListOptions = { limit: number; air: number; one: string; many: string }
const inset = (air: number, node: WidgetNode) => modify(col(0, 'start', node), padding({ horizontal: 0, vertical: air }))
/** As many rows as fit, then how many are left. */
export const listOf = (source: WidgetRef, { limit, air, one, many }: ListOptions, draw: (item: Item) => WidgetNode) =>
  fitList(source, { limit, row: item => inset(air, draw(item as Item)), remainder: moreLine({ one, other: many }) })
/** Trouble stays at the top while the rest scrolls by. */
export const troubleFirst = (source: WidgetRef, air: number, draw: (item: Item) => WidgetNode) =>
  fitList(source, { limit: 16, overflow: 'scroll', pin: item => [is((item as Item).state!, 'ok', true)], row: item => inset(air, draw(item as Item)) })
