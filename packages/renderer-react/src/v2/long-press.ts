// Long-press opens the More drawer (HAK-143): holding still for 500 ms anywhere on the tile. It listens in the capture
// phase, ahead of a slider that keeps its own drag, and when it fires it cancels the control's gesture and the click
// that would follow, so a held button or slider sends nothing. A stepper's − and + (marked data-long-press="off") keep
// their hold-to-repeat instead.
import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from 'react'

export const longPressMs = 500
/** Moving further than this first makes the press a drag (a slider, a page swipe), and it never opens the drawer. */
export const longPressSlop = 8

type Press = { x: number; y: number; target: Element; pointerId: number; timer: ReturnType<typeof setTimeout> }

/**
 * Handlers for a tile's root, and `holding`: true from the moment a long-press opens the drawer until its finger lifts,
 * so the drawer ignores the release that lands on the dim instead of closing at once.
 */
export function useLongPress(onLongPress: (() => void) | undefined) {
  const press = useRef<Press | null>(null)
  const consumed = useRef(false)
  const [holding, setHolding] = useState(false)
  const latest = useRef(onLongPress)
  latest.current = onLongPress
  const cancel = () => { if (press.current) clearTimeout(press.current.timer); press.current = null }
  useEffect(() => cancel, [])
  if (!onLongPress) return { handlers: {}, holding: false }

  const fire = () => {
    const current = press.current
    press.current = null
    if (!current) return
    consumed.current = true
    setHolding(true)
    // The control under the finger lets go: a slider forgets its drag, so its release sends nothing.
    const Cancel = typeof PointerEvent === 'function' ? window.PointerEvent : MouseEvent
    const event = new (Cancel ?? Event)('pointercancel', { bubbles: true }) as Event
    Object.defineProperty(event, 'pointerId', { value: current.pointerId })
    current.target.dispatchEvent(event)
    latest.current?.()
    // The release and its click land after this; once they have, taps work again.
    const lifted = () => setTimeout(() => { consumed.current = false; setHolding(false) }, 0)
    window.addEventListener('pointerup', lifted, { once: true })
    window.addEventListener('pointercancel', lifted, { once: true })
  }

  return {
    holding,
    handlers: {
      onPointerDownCapture: (event: PointerEvent<HTMLElement>) => {
        const target = event.target as Element
        // Presses in the drawer reach the tile through React's portal; only the tile's own surface counts.
        if (!event.currentTarget.contains(target) || target.closest('[data-long-press="off"]') || event.button > 0) return
        cancel()
        consumed.current = false
        press.current = { x: event.clientX, y: event.clientY, target, pointerId: event.pointerId, timer: setTimeout(fire, longPressMs) }
      },
      onPointerMoveCapture: (event: PointerEvent<HTMLElement>) => {
        const p = press.current
        if (p && Math.hypot(event.clientX - p.x, event.clientY - p.y) > longPressSlop) cancel()
      },
      onPointerUpCapture: cancel,
      onPointerCancelCapture: cancel,
      onClickCapture: (event: MouseEvent<HTMLElement>) => {
        if (!consumed.current) return
        consumed.current = false
        event.stopPropagation()
        event.preventDefault()
      },
    },
  }
}
