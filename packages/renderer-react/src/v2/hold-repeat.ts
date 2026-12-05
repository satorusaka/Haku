// Hold to repeat (a stepper's − and +): a tap steps once; holding repeats after a delay, then once per interval; a drag
// that starts on the key pages the display instead, stopping any repeat.
import { useEffect, useRef, type PointerEvent } from 'react'
import { dragSlop } from './range-gesture.ts'

export const repeatDelayMs = 400
export const repeatIntervalMs = 120

/** Handlers for one key that steps in `direction`; `step` is read at call time, so it may change every render. */
export function useHoldRepeat(step: (direction: 1 | -1) => void) {
  const latest = useRef(step)
  latest.current = step
  const repeat = useRef<{ timer: ReturnType<typeof setTimeout>; fired: boolean } | null>(null)
  const press = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const stop = () => { if (repeat.current) clearTimeout(repeat.current.timer) }
  useEffect(() => stop, [])
  return (direction: 1 | -1) => ({
    onPointerDown: (event: PointerEvent) => {
      press.current = { x: event.clientX, y: event.clientY, moved: false }
      stop()
      const tick = (delay: number) => {
        repeat.current = { fired: true, timer: setTimeout(() => { latest.current(direction); tick(repeatIntervalMs) }, delay) }
      }
      repeat.current = { fired: false, timer: setTimeout(() => { latest.current(direction); tick(repeatIntervalMs) }, repeatDelayMs) }
    },
    onPointerUp: stop, onPointerLeave: stop, onPointerCancel: stop,
    onPointerMove: (event: PointerEvent) => {
      const p = press.current
      if (p && !p.moved && Math.hypot(event.clientX - p.x, event.clientY - p.y) >= dragSlop) { p.moved = true; stop() }
    },
    onClick: () => {
      // A hold that already repeated has made its changes, and a drag pages; a plain tap (or keyboard press) steps once.
      const held = repeat.current?.fired ?? false
      const moved = press.current?.moved ?? false
      repeat.current = null
      press.current = null
      if (!held && !moved) latest.current(direction)
    },
  })
}
