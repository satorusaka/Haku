// Rows that stay a moment after they stop matching, and rows that close up when one leaves or arrives.
import { useEffect, useLayoutEffect, useReducer, useRef, type RefObject } from 'react'
import { useMotionHost } from './motion.tsx'
import { easeInOutCurve, easeOutCurve, moveDuration, quickDuration } from './motion-tokens.ts'

/**
 * Which rows to keep although they no longer match: those drawn before, for `seconds` after they stopped matching.
 * Asks for a redraw when the next one is due to leave.
 */
export function useLinger(matching: readonly string[], known: readonly string[], seconds: number | undefined) {
  const shown = useRef(new Set<string>())
  const until = useRef(new Map<string, number>())
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const now = performance.now()
  const passing = new Set(matching)
  if (seconds) for (const key of shown.current) if (!passing.has(key) && !until.current.has(key)) until.current.set(key, now + seconds * 1000)
  for (const [key, end] of until.current) if (passing.has(key) || !known.includes(key) || end <= now) until.current.delete(key)
  const staying = new Set(until.current.keys())
  shown.current = new Set([...passing, ...staying])
  const next = Math.min(...until.current.values())
  useEffect(() => {
    if (!Number.isFinite(next)) return
    const timer = setTimeout(redraw, Math.max(0, next - performance.now()) + 1)
    return () => clearTimeout(timer)
  }, [next])
  return staying
}

type Place = { x: number; y: number; element: HTMLElement; move?: { x: number; y: number; animation: Animation } }
/** How far a row still is from its place, also once its element has left the page. */
const away = ({ move }: Place) => {
  const progress = move?.animation.effect?.getComputedTiming().progress
  return move && typeof progress === 'number' ? { x: move.x * (1 - progress), y: move.y * (1 - progress) } : { x: 0, y: 0 }
}
const curve = (points: readonly number[]) => `cubic-bezier(${points.join()})`

/**
 * Moves the rows of a keyed list from where they were to where they are now, fades new ones in and leaving ones out.
 * Reduced motion only fades, and Low power does neither. Call it after the effect that decides which rows fit.
 */
export function useRowMotion(box: RefObject<HTMLElement | null>, enabled: boolean) {
  const { level } = useMotionHost()
  const last = useRef<Map<string, Place> | undefined>(undefined)
  const width = useRef(0)
  useLayoutEffect(() => {
    const list = box.current
    if (!enabled || !list) { last.current = undefined; return }
    const before = last.current
    const places = new Map<string, Place>()
    for (const element of Array.from(list.querySelectorAll<HTMLElement>(':scope > .hw-entry[data-row]:not([data-leaving])'))) {
      if (!element.hidden) places.set(element.dataset.row!, { x: element.offsetLeft, y: element.offsetTop, element })
    }
    last.current = places
    const resized = width.current !== list.offsetWidth
    width.current = list.offsetWidth
    // The first draw, and a tile that changed size, only place their rows.
    if (!before || resized || level === 'off') return
    const moved = [...places].some(([key, place]) => { const from = before.get(key); return from && (from.x !== place.x || from.y !== place.y) })
    for (const [key, place] of places) {
      const from = before.get(key)
      if (!from) {
        place.element.animate([{ opacity: 0 }, { opacity: 1 }], { duration: moveDuration, easing: curve(easeOutCurve),
          // It waits for the rows that make room for it.
          ...(moved && level === 'full' ? { delay: moveDuration * 0.75, fill: 'backwards' as const } : {}) })
        continue
      }
      const x = from.x - place.x, y = from.y - place.y
      if (level !== 'full') continue
      if (!x && !y) { place.move = from.move; continue }
      // A row already on its way carries on from where it is drawn.
      const drawn = away(from), start = { x: x + drawn.x, y: y + drawn.y }
      from.move?.animation.cancel()
      place.move = { ...start, animation: place.element.animate([{ transform: `translate(${start.x}px, ${start.y}px)` }, { transform: 'none' }],
        { duration: moveDuration * 1.5, easing: curve(easeInOutCurve) }) }
    }
    for (const [key, place] of before) {
      if (places.has(key)) continue
      const { element } = place, drawn = away(place), x = place.x + drawn.x, y = place.y + drawn.y
      const ghost = element.cloneNode(true) as HTMLElement
      ghost.hidden = false
      ghost.removeAttribute('id')
      ghost.dataset.leaving = ''
      ghost.inert = true
      ghost.style.cssText += `;position:absolute;left:${x}px;top:${y}px;width:${element.offsetWidth ? element.offsetWidth + 'px' : list.dataset.flow ? 'max-content' : '100%'};margin:0;pointer-events:none`
      list.append(ghost)
      const leave = ghost.animate([{ opacity: 1 }, { opacity: 0 }], { duration: quickDuration * 1.4, easing: 'ease-out', fill: 'forwards' })
      leave.onfinish = leave.oncancel = () => ghost.remove()
    }
  })
}
