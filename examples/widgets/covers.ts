// Shared pieces of the cover widgets (ADR-033 amendment, covers; HAK-310): Blind, Cover and Garage door all bind one
// input, `cover`, to cover.position.v1, and read its state the same way. Haku DS "Catalog · Controls · HA proposal".
import { button, disc, icon, input, stack, text, value } from 'haku-sdk/widgets'
import type { WidgetNode, WidgetPredicate, WidgetRef } from 'haku-sdk/widgets'

type Field = Extract<WidgetPredicate, { field: unknown }>
import { secondary, withFailure } from './switches.ts'

export const cover = input('cover', 'cover.position.v1')
export const state = cover.field('state')
export const position = cover.field('position')
export const is = (name: 'open' | 'closed' | 'opening' | 'closing'): Field => ({ field: state, equals: name })
export const supports = (name: 'open' | 'close' | 'stop'): Field => ({ field: cover.field('supports.' + name), equals: true })
export const moving: WidgetPredicate = { any: [is('opening'), is('closing')] }
export const knowsPosition: WidgetPredicate = { field: position, present: true }

/** Words joined as v2's "Opening · 72%": the parts on one baseline, a word space apart. */
const line = (...parts: WidgetNode[]): WidgetNode => stack({ axis: 'horizontal', align: 'baseline', gap: 3 }, ...parts)
const percent = (): WidgetNode => value(position, { unit: '%', digits: 0, typography: { size: 13, weight: 'regular' }, level: 'secondary' })

/** "Opening · 72%", or "Opening" without a position. */
export const movingLine = (word: 'Opening' | 'Closing'): WidgetNode[] => [
  { ...line(secondary(word), secondary('·'), percent()), when: [is(word === 'Opening' ? 'opening' : 'closing'), knowsPosition] },
  { ...secondary(word), when: [is(word === 'Opening' ? 'opening' : 'closing'), { field: position, present: false }] },
]
/** At rest: "60% open" part way, "Open" all the way or without a position, "Closed". */
export const restLines: WidgetNode[] = [
  { ...line(percent(), secondary('open')), when: [is('open'), knowsPosition, { field: position, equals: 100, not: true }] },
  { ...secondary('Open'), when: [is('open'), { any: [{ field: position, present: false }, { field: position, equals: 100 }] }] },
  { ...secondary('Closed'), when: [is('closed')] },
]

/** The name over its state lines: 16 on a 2×2 tile, 14 on a one-row tile, as v2. */
export const nameBlock = (name: WidgetRef, lines: WidgetNode[], size: 14 | 16): WidgetNode =>
  stack({ axis: 'vertical', align: 'start', gap: 2 }, text(name, 'title', { size, weight: 'medium', lines: 1 }), ...withFailure(...lines))

/** The Owner's icon on v2's grey chip. */
export const chip = (glyph: WidgetRef): WidgetNode => disc(icon(glyph, undefined, 20), false)

type Shape = 'round' | 'pill' | 'wide'
/** A filled button: an arrow (and a label on a pill), or a lit Stop. */
export function coverButton(action: 'open' | 'close' | 'stop', shape: Shape, label: string, when: WidgetPredicate[], words?: string): WidgetNode {
  const glyph = action === 'open' ? 'keyboard_arrow_up' : action === 'close' ? 'keyboard_arrow_down' : 'stop'
  const size = shape === 'pill' ? 13 : 24
  return {
    ...button(undefined, cover.action(action), {
      label, shape, ...(action === 'stop' ? { emphasis: 'accent' as const } : {}),
      style: () => words === undefined ? icon(glyph, undefined, size, action === 'stop')
        : stack({ axis: 'horizontal', align: 'center', gap: 9 }, icon(glyph, undefined, size, action === 'stop'), text(words, 'label', { size: 13, weight: 'regular' })),
    }),
    when,
  }
}
