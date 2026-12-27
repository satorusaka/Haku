// Dragging a choice track's thumb, as v2's drawer track (HAK-143): past the drag slop the thumb follows the finger,
// clamped to the track, the option under its centre lights, and lifting the finger chooses it. A tap without movement
// is left to the segment's own click.
import { useRef, useState, type PointerEvent } from 'react'

/** How far a finger moves before a press on the track becomes a drag, in px (v2's slop). */
export const thumbDragSlop = 6

type Start = { x: number; offset: number; slot: number; pointer: number; rtl: boolean; scale: number }

export function useThumbDrag(count: number, onDrop: (index: number) => void) {
  // Positions are the thumb's distance from its resting place at the first option, in px, along the reading direction.
  const start = useRef<Start | null>(null)
  const [x, setX] = useState<number | undefined>(undefined)
  const end = () => { start.current = null; setX(undefined) }
  const at = (clientX: number) => {
    const s = start.current!
    const moved = (clientX - s.x) / s.scale * (s.rtl ? -1 : 1)
    return Math.min(s.slot * (count - 1), Math.max(0, s.offset + moved))
  }
  const handlers = {
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      const track = event.currentTarget
      const thumb = track.querySelector<HTMLElement>('[data-thumb]')
      if (!thumb || count < 2 || !event.isPrimary || event.button !== 0) return
      const rtl = getComputedStyle(track).direction === 'rtl'
      const box = thumb.getBoundingClientRect()
      const index = Number(getComputedStyle(thumb).getPropertyValue('--hw-thumb-index')) || 0
      // Where the thumb would rest at the first option, then the press's distance from there along the track.
      const origin = rtl ? box.right + box.width * index : box.left - box.width * index
      const along = rtl ? origin - event.clientX : event.clientX - origin
      // Held on the thumb, it stays where the finger took it; held elsewhere, it centres under the finger once dragged.
      const onThumb = event.clientX >= box.left && event.clientX <= box.right
      // Positions are in the track's own px, so a zoomed drawer (CSS zoom) or a scaled canvas moves the thumb with the finger.
      const scale = thumb.offsetWidth ? box.width / thumb.offsetWidth : 1
      start.current = { x: event.clientX, offset: (onThumb ? box.width * index : along - box.width / 2) / scale, slot: box.width / scale, pointer: event.pointerId, rtl, scale }
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const s = start.current
      if (!s || s.pointer !== event.pointerId) return
      if (x === undefined) {
        if (Math.abs(event.clientX - s.x) < thumbDragSlop) return
        event.currentTarget.setPointerCapture?.(event.pointerId)
      }
      setX(at(event.clientX))
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      const s = start.current
      if (s && x !== undefined && s.slot > 0) {
        onDrop(Math.round(at(event.clientX) / s.slot))
        // The click that follows a drag would choose the segment where the finger lifted: the drop already chose.
        event.currentTarget.addEventListener('click', swallow, { capture: true, once: true })
      }
      end()
    },
    onPointerCancel: end,
    // A finger is held by the segment or glyph it landed on until the track takes it over, and that element's loss bubbles
    // up here: only the track's own ends the drag.
    onLostPointerCapture: (event: PointerEvent<HTMLElement>) => { if (event.target === event.currentTarget) end() },
  }
  const index = x === undefined || !start.current?.slot ? undefined : Math.round(x / start.current.slot)
  return { handlers, x, index }
}

function swallow(event: Event) {
  event.stopPropagation()
  event.preventDefault()
}
