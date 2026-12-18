import { useEffect, useRef } from 'react'

// The display toolbar opens only on an intentional swipe up from the bottom edge (HAK-414), never on a tap, so a
// widget in the bottom row always gets its taps. The swipe may start anywhere along the bottom edge, over a widget
// too; once it is recognised it belongs to the toolbar and the widget's click is swallowed, like a page drag's.

/** How high above the bottom edge (and above the device's safe area, such as an iPad's Home indicator) a swipe may start. */
export const edgeBand = 32
/** How far up the pointer must move before the swipe opens the toolbar. */
export const swipeDistance = 32
/** A pointer that moved this far mostly sideways is a page swipe, not this one. */
const decideAfter = 10

/** True if a pointer pressed at `y` starts at the bottom edge of a screen `height` tall with `inset` px of safe area. */
export function startsAtBottomEdge(y: number, height: number, inset = 0) {
  return y >= height - inset - edgeBand
}

/** What a pointer that started at the edge and moved by (dx, dy) is so far: still undecided, the swipe, or not it. */
export function edgeSwipe(dx: number, dy: number): 'pending' | 'swipe' | 'other' {
  const up = -dy
  if (up >= swipeDistance && up > Math.abs(dx) * 1.5) return 'swipe'
  if (Math.hypot(dx, dy) >= decideAfter && up <= Math.abs(dx)) return 'other'
  return 'pending'
}

/** Controls that keep their own drags, as they do for paging, plus the toolbar and covers themselves. */
const ownDrags = 'select, input, textarea, dialog, .hd2-range, [data-slot="slider-control"], [role="slider"], .react-display-toolbar, .cover-layer, .cover-pill'

/** The bottom safe area in px, read from a probe styled with env(), since script can't read env() directly. */
function safeAreaBottom() {
  const probe = document.createElement('div')
  probe.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding-bottom:env(safe-area-inset-bottom,0px)'
  document.body.append(probe)
  const inset = parseFloat(getComputedStyle(probe).paddingBottom) || 0
  probe.remove()
  return inset
}

/**
 * Calls `onSwipe` when a finger, pen or mouse drag starts at the bottom edge and moves up `swipeDistance`. Listens on
 * the window in the capture phase so it works over any widget; the click that ends a recognised swipe is swallowed.
 */
export function useEdgeSwipe(enabled: boolean, onSwipe: () => void) {
  const callback = useRef(onSwipe)
  callback.current = onSwipe
  useEffect(() => {
    if (!enabled) return
    let inset = safeAreaBottom()
    let pointer: { id: number; x: number; y: number; claimed: boolean } | undefined
    let swallowUntil = 0
    const resize = () => { inset = safeAreaBottom() }
    const down = (event: PointerEvent) => {
      // Only the click that ends the swipe itself is swallowed; a new press is always its own.
      pointer = undefined
      swallowUntil = 0
      if (event.pointerType === 'mouse' && event.button !== 0) return
      if ((event.target as Element | null)?.closest?.(ownDrags)) return
      if (!startsAtBottomEdge(event.clientY, window.innerHeight, inset)) return
      pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, claimed: false }
    }
    const move = (event: PointerEvent) => {
      if (!pointer || pointer.id !== event.pointerId || pointer.claimed) return
      const seen = edgeSwipe(event.clientX - pointer.x, event.clientY - pointer.y)
      if (seen === 'other') { pointer = undefined; return }
      if (seen === 'pending') return
      pointer.claimed = true
      callback.current()
    }
    const up = (event: PointerEvent) => {
      if (!pointer || pointer.id !== event.pointerId) return
      if (pointer.claimed) swallowUntil = performance.now() + 400
      pointer = undefined
    }
    const click = (event: MouseEvent) => {
      if (performance.now() >= swallowUntil) return
      swallowUntil = 0
      event.stopPropagation()
      event.preventDefault()
    }
    window.addEventListener('pointerdown', down, { capture: true, passive: true })
    window.addEventListener('pointermove', move, { capture: true, passive: true })
    window.addEventListener('pointerup', up, { capture: true, passive: true })
    window.addEventListener('pointercancel', up, { capture: true, passive: true })
    window.addEventListener('click', click, { capture: true })
    window.addEventListener('resize', resize)
    return () => {
      window.removeEventListener('pointerdown', down, { capture: true })
      window.removeEventListener('pointermove', move, { capture: true })
      window.removeEventListener('pointerup', up, { capture: true })
      window.removeEventListener('pointercancel', up, { capture: true })
      window.removeEventListener('click', click, { capture: true })
      window.removeEventListener('resize', resize)
    }
  }, [enabled])
}
