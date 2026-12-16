// Shared pieces of the cover widgets (ADR-033 amendment, covers; HAK-310): Blind, Cover and Garage door all bind one
// input, `cover`, to cover.position.v1, and read its state the same way. Haku DS "Catalog · Controls · HA proposal".
import { button, disc, icon, input, setting, stack, text, value } from '@haku/sdk/v3'
import type { V3Node, V3Predicate, V3Ref } from '@haku/sdk/v3'

type Field = Extract<V3Predicate, { field: unknown }>
import { secondary } from './switches.ts'

export const cover = input('cover', 'cover.position.v1')
export const state = cover.field('state')
export const position = cover.field('position')
export const is = (name: 'open' | 'closed' | 'opening' | 'closing'): Field => ({ field: state, equals: name })
export const supports = (name: 'open' | 'close' | 'stop'): Field => ({ field: cover.field('supports.' + name), equals: true })
export const moving: V3Predicate = { any: [is('opening'), is('closing')] }
export const knowsPosition: V3Predicate = { field: position, present: true }

/** Words joined as v2's "Opening · 72%": the parts on one baseline, a word space apart. */
const line = (...parts: V3Node[]): V3Node => stack({ axis: 'horizontal', align: 'baseline', gap: 3 }, ...parts)
const percent = (): V3Node => value(position, { unit: '%', digits: 0, typography: { size: 13, weight: 'regular' }, level: 'secondary' })

/** "Opening · 72%", or "Opening" without a position. */
export const movingLine = (word: 'Opening' | 'Closing'): V3Node[] => [
  { ...line(secondary(word), secondary('·'), percent()), when: [is(word === 'Opening' ? 'opening' : 'closing'), knowsPosition] },
  { ...secondary(word), when: [is(word === 'Opening' ? 'opening' : 'closing'), { field: position, present: false }] },
]
/** At rest: "60% open" part way, "Open" all the way or without a position, "Closed". */
export const restLines: V3Node[] = [
  { ...line(percent(), secondary('open')), when: [is('open'), knowsPosition, { field: position, equals: 100, not: true }] },
  { ...secondary('Open'), when: [is('open'), { any: [{ field: position, present: false }, { field: position, equals: 100 }] }] },
  { ...secondary('Closed'), when: [is('closed')] },
]

/** The name over its state lines: 16 on a 2×2 tile, 14 on a one-row tile, as v2. */
export const nameBlock = (name: V3Ref, lines: V3Node[], size: 14 | 16): V3Node =>
  stack({ axis: 'vertical', align: 'start', gap: 2 }, text(name, 'title', { size, weight: 'medium', lines: 1 }), ...lines)

/** The Owner's icon on v2's grey chip. */
export const chip = (glyph: V3Ref): V3Node => disc(icon(glyph, undefined, 20), false)

type Shape = 'round' | 'pill' | 'wide'
/** A filled button: an arrow (and a label on a pill), or a lit Stop. */
export function coverButton(action: 'open' | 'close' | 'stop', shape: Shape, label: string, when: V3Predicate[], words?: string): V3Node {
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

export const label = (settings: { label: unknown }) => setting(settings as never, 'label')
