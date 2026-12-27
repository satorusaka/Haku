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

type Place = { x: number; y: number; element: HTMLElement; move?: { x: number; y: number; animation: Animation }; fade?: Animation }
const progress = (animation: Animation | undefined) => animation?.effect?.getComputedTiming().progress ?? undefined
/** How far a row still is from its place, also once its element has left the page. */
const away = ({ move }: Place) => {
  const done = progress(move?.animation) ?? 1
  return move ? { x: move.x * (1 - done), y: move.y * (1 - done) } : { x: 0, y: 0 }
}
const curve = (points: readonly number[]) => `cubic-bezier(${points.join()})`

/**
 * Moves the rows of a keyed list from where they were to where they are now, fades new ones in and leaving ones out.
 * Under reduced motion nothing travels: the leaving row fades, then the old arrangement dissolves into the new one.
 * The two add up to one (fitted-list.css), so what they share, such as rings and hairlines, stays as it is.
 * Low power does neither. Call it after the effect that decides which rows fit.
 */
export function useRowMotion(box: RefObject<HTMLElement | null>, enabled: boolean) {
  const { level } = useMotionHost()
  const last = useRef<Map<string, Place> | undefined>(undefined)
  const width = useRef(0)
  // Rows also move without a redraw, such as when a font arrives and makes them wider. The next move starts from there.
  const watched = useRef<{ observer: ResizeObserver; elements: Set<Element> } | undefined>(undefined)
  useEffect(() => () => { watched.current?.observer.disconnect(); watched.current = undefined }, [])
  const watch = (list: HTMLElement, rows: Iterable<Place>) => {
    if (typeof ResizeObserver === 'undefined') return
    watched.current ??= { elements: new Set(), observer: new ResizeObserver(() => {
      if (!box.current || !last.current) return
      width.current = box.current.offsetWidth
      for (const place of last.current.values()) if (place.element.isConnected && !place.element.hidden) {
        place.x = place.element.offsetLeft
        place.y = place.element.offsetTop
      }
    }) }
    const { observer, elements } = watched.current, now = new Set<Element>([list, ...Array.from(rows, ({ element }) => element)])
    for (const element of elements) if (!now.has(element)) observer.unobserve(element)
    for (const element of now) if (!elements.has(element)) observer.observe(element, { box: 'border-box' })
    watched.current.elements = now
  }
  useLayoutEffect(() => {
    const list = box.current
    if (!enabled || !list) { last.current = undefined; return }
    const before = last.current
    const places = new Map<string, Place>()
    for (const element of Array.from(list.querySelectorAll<HTMLElement>(':scope > .hw-entry[data-row]:not([data-leaving])'))) {
      if (!element.hidden) places.set(element.dataset.row!, { x: element.offsetLeft, y: element.offsetTop, element })
    }
    last.current = places
    watch(list, places.values())
    const resized = width.current !== list.offsetWidth
    width.current = list.offsetWidth
    // The first draw, and a tile that changed size, only place their rows.
    if (!before || resized || level === 'off') return
    const reduced = level === 'reduced'
    const moved = [...places].some(([key, place]) => { const from = before.get(key); return from && (from.x !== place.x || from.y !== place.y) })
    const left = [...before.keys()].some(key => !places.has(key))
    // New rows wait for the ones that make room for them.
    const wait = reduced ? left ? quickDuration * 1.2 : 0 : moved ? moveDuration * 0.75 : 0
    const arrive = (element: HTMLElement, delay: number) => element.animate([{ opacity: 0 }, { opacity: 1 }],
      { duration: moveDuration, easing: reduced ? 'linear' : curve(easeOutCurve), delay, fill: 'backwards' })
    // A copy where the row was, which carries on from as visible as the row is.
    const leave = (place: Place, duration: number, delay: number) => {
      const drawn = away(place), ghost = place.element.cloneNode(true) as HTMLElement
      ghost.hidden = false
      ghost.removeAttribute('id')
      ghost.dataset.leaving = ''
      ghost.inert = true
      ghost.style.cssText += `;position:absolute;left:${place.x + drawn.x}px;top:${place.y + drawn.y}px;width:${list.dataset.flow ? 'max-content' : '100%'};margin:0;pointer-events:none`
      list.append(ghost)
      const out = ghost.animate([{ opacity: progress(place.fade) ?? 1 }, { opacity: 0 }], { duration, delay, easing: reduced ? 'linear' : 'ease-out', fill: 'both' })
      out.onfinish = out.oncancel = () => ghost.remove()
    }
    for (const [key, place] of before) if (!places.has(key)) leave(place, quickDuration * 1.4, 0)
    for (const [key, place] of places) {
      const from = before.get(key)
      if (!from) { place.fade = arrive(place.element, wait); continue }
      const x = from.x - place.x, y = from.y - place.y
      if (!x && !y) { place.move = from.move; place.fade = from.fade; continue }
      if (reduced) {
        leave({ ...from, element: place.element }, moveDuration, wait)
        from.fade?.cancel()
        place.fade = arrive(place.element, wait)
        continue
      }
      // A row already on its way carries on from where it is drawn.
      const drawn = away(from), start = { x: x + drawn.x, y: y + drawn.y }
      from.move?.animation.cancel()
      place.fade = from.fade
      place.move = { ...start, animation: place.element.animate([{ transform: `translate(${start.x}px, ${start.y}px)` }, { transform: 'none' }],
        { duration: moveDuration * 1.5, easing: curve(easeInOutCurve) }) }
    }
    // What a list shows once it has no rows comes in after the last one.
    const empty = places.size || !before.size ? null : list.querySelector<HTMLElement>(':scope > .hw-list-empty')
    if (empty) arrive(empty, quickDuration)
  })
}
