// Optimistic values across a tile (HAK-376): while a control holds a value it asked for under optimistic feedback, the
// whole tile reads that value at the control's field, so a state line ("Cooling") or a glyph moves with the tapped chip.
// Controls themselves read the device's own report, so they still know when it confirms and when to swing back.
import { createContext, useContext, useLayoutEffect, useRef } from 'react'
import type { Scope } from './model.ts'

export type Hold = (owner: object, ref: string, value: unknown) => void
export type Held = ReadonlyMap<string, { owner: object; value: unknown }>

/** Lets a control lay its held value over the tile's scope; absent outside a tile (a bare drawer, a test). */
export const HoldContext = createContext<Hold | undefined>(undefined)

/** The next held map after `owner` holds `value` at `ref` (or lets go with `undefined`); the same map when nothing changes. */
export function nextHeld(held: Held, owner: object, ref: string, value: unknown): Held {
  const current = held.get(ref)
  if (value === undefined) {
    if (current?.owner !== owner) return held
    const next = new Map(held)
    next.delete(ref)
    return next
  }
  if (current?.owner === owner && current.value === value) return held
  return new Map(held).set(ref, { owner, value })
}

/** The scope with each held value laid over its input's report. Only fields of the widget's own inputs are held. */
export function overlayHeld(scope: Scope, held: Held, inputs: readonly string[]): Scope {
  if (!held.size) return scope
  const next = { ...scope }
  for (const [ref, { value }] of held) {
    const [alias, ...path] = ref.split('.')
    if (!alias || !path.length || !inputs.includes(alias)) continue
    const report = next[alias]
    if (!report || typeof report !== 'object') continue
    next[alias] = setPath(report as Record<string, unknown>, path, value)
  }
  return next
}

function setPath(record: Record<string, unknown>, [name, ...rest]: string[], value: unknown): Record<string, unknown> {
  if (!rest.length) return { ...record, [name!]: value }
  const inner = record[name!]
  return inner && typeof inner === 'object' && !Array.isArray(inner) ? { ...record, [name!]: setPath(inner as Record<string, unknown>, rest, value) } : record
}

/** Hold `value` at `ref` across the tile while it is defined; let go when it isn't, or when the control goes. */
export function useHold(ref: string | undefined, value: unknown) {
  const hold = useContext(HoldContext)
  const owner = useRef({})
  useLayoutEffect(() => { if (hold && ref) hold(owner.current, ref, value) }, [hold, ref, value])
  useLayoutEffect(() => () => { if (hold && ref) hold(owner.current, ref, undefined) }, [hold, ref])
}
