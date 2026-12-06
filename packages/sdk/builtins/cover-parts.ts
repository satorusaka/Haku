// Shared pieces of the cover widgets (ADR-033 amendment, covers): Blind, Cover and Garage door all bind one input,
// `cover`, to cover.position.v1, and read its state the same way. Haku DS "Catalog · Controls · HA proposal".
import type { V2Expression, V2WidgetNode } from '@haku/contracts'
import { and, bind, eq, format, join, Label, ne, not, or, setting, Title, VStack } from '../src/index.ts'

export const field = (name: string) => bind(`cover.${name}`)
export const state = field('state')
export const position = field('position')
export const opening = eq(state, 'opening')
export const closing = eq(state, 'closing')
export const moving = or(opening, closing)
export const isOpen = eq(state, 'open')
export const isClosed = eq(state, 'closed')
/** Whether the cover reports a position: a cover that only opens and closes doesn't. */
export const knowsPosition = ne(position, null)
/** Stop shows only while the cover moves, and only for a cover that takes it. */
export const canStop = and(moving, field('supports.stop'))
export const name = setting('label')
const status: V2Expression = { bind: 'status' }

/** A state line: the widget's status (Sending, No reply, Stale) takes its place while there is one. */
export function stateLine(lines: [V2Expression, V2Expression][]): V2WidgetNode[] {
  return [Label(status, { when: status, lines: 1 }), ...lines.map(([text, when]) => Label(text, { when: and(not(status), when), lines: 1 }))]
}

/** "Opening · 72%", or "Opening" without a position. */
export const movingWords = (word: 'Opening' | 'Closing') => join(' · ', word, format.percent(position))

/** At rest: "60% open" part way, "Open" all the way or without a position, "Closed". */
export const restLines: [V2Expression, V2Expression][] = [
  [join(' ', format.percent(position), 'open'), and(isOpen, knowsPosition, ne(position, 100))],
  ['Open', and(isOpen, or(not(knowsPosition), eq(position, 100)))],
  ['Closed', isClosed],
]

/** The name over its state line. */
export const nameBlock = (lines: V2WidgetNode[], nameLines: 1 | 2 = 1) => VStack([Title(name, { lines: nameLines }), ...lines], { gap: 0 })
