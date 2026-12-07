// Paging (ADR-029): the page follows the finger and snaps, and a page change slides the outgoing page off as the next
// one comes in. Every page the pager keeps (current, neighbours, the one sliding out, Home) is a pane keyed by its view
// on one track that never changes shape, so widgets, loaded covers and their state survive a swipe. The track moves
// imperatively, so a drag never re-renders the pages.
import { forwardRef, useCallback, useImperativeHandle, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { releaseTarget, releaseVelocity } from './pager-gesture.ts'
import { paneWindow, type Outgoing, type PaneSlot } from './pager-layout.ts'
import { fade } from './background-fade.ts'
import { createWheelPaging } from './wheel-paging.ts'

export type PagerHandle = {
  /** Holds the track `px` from rest, following a finger. */
  drag(px: number): void
  /** Eases back to rest. */
  snap(): void
  /** Starts `fromPx` from rest (where the outgoing page left the new one) and slides to rest. */
  arrive(fromPx: number): void
  /** Rests at once. */
  jump(): void
  /** Stops a slide or snap where it is and returns how far from rest that is. */
  grab(): number
  /** The width of one page. */
  width(): number
}

export const Pager = forwardRef<PagerHandle, {
  panes: PaneSlot[]
  /** Page order, so panes keep a stable DOM order as the window moves. */
  order: string[]
  render: (view: string, current: boolean) => ReactNode
  /**
   * A page's own background, drawn behind the track instead of in its pane so it stays in place and fades in as its
   * page comes in (null for a page without one). Leave it out and backgrounds travel with their panes.
   */
  background?: (view: string, current: boolean) => ReactNode
  /** Views whose background is a see-through scrim (Settings): it fades in over what is beneath without hiding it. */
  seeThrough?: string[]
  onSettled: () => void
}>(function Pager({ panes, order, render, background, seeThrough, onSettled }, ref) {
  const track = useRef<HTMLDivElement>(null)
  const stack = useRef<HTMLDivElement>(null)
  const settled = useRef(onSettled)
  settled.current = onSettled
  // Where each page is on the track, for its background's fade.
  const slots = useRef(new Map<string, number | null>())
  slots.current = new Map(panes.map(pane => [pane.view, pane.slot]))
  const offset = () => track.current ? new DOMMatrixReadOnly(getComputedStyle(track.current).transform).m41 : 0
  const width = () => track.current?.getBoundingClientRect().width || window.innerWidth
  /** Puts each page background where the track at `px` puts it. */
  const follow = useRef((px: number) => {
    const layers = stack.current?.children
    if (!layers) return
    const page = width()
    const placed = (Array.from(layers) as HTMLElement[]).map(layer => {
      const slot = slots.current.get(layer.dataset.view!)
      return { layer, opacity: slot === null || slot === undefined ? 0 : fade({ offsetPx: slot * page + px, width: page }) }
    })
    placed.forEach(({ layer, opacity }, index) => {
      // Two pages' own backgrounds crossfade: the lower stays opaque while the upper fades over it, so what is beneath
      // never shows through between them. A background beside a page without one, or beside a see-through scrim, fades
      // over what is beneath.
      const covered = placed.slice(index + 1).some(above => above.opacity > 0 && !above.layer.dataset.seeThrough)
      layer.style.opacity = String(opacity > 0 && covered ? 1 : opacity)
    })
  })
  // While the track eases (a snap or a slide) the backgrounds follow it frame by frame.
  const frame = useRef(0)
  const ease = () => {
    cancelAnimationFrame(frame.current)
    if (!stack.current) return
    const tick = () => {
      follow.current(offset())
      if (track.current?.dataset.motion) frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
  }
  useImperativeHandle(ref, () => {
    const element = () => track.current!
    const place = (px: number, motion?: 'slide' | 'snap') => {
      const node = element()
      if (motion) node.dataset.motion = motion
      else delete node.dataset.motion
      node.style.transform = `translateX(${px}px)`
      follow.current(motion ? offset() : px)
      if (motion) ease()
    }
    return {
      drag: px => place(px),
      snap() {
        if (Math.abs(offset()) < 0.5) { place(0); settled.current(); return }
        place(0, 'snap')
      },
      arrive(fromPx) {
        place(fromPx)
        if (Math.abs(fromPx) < 0.5) { settled.current(); return }
        void element().offsetWidth
        place(0, 'slide')
      },
      jump() { place(0); settled.current() },
      grab() {
        const px = offset()
        place(px)
        return px
      },
      width,
    }
  }, [])
  // The window moved (a new current page, a page arriving or leaving): place the backgrounds for it.
  useLayoutEffect(() => { follow.current(offset()) })
  useLayoutEffect(() => () => cancelAnimationFrame(frame.current), [])
  // A slide that ends, or whose transition is cancelled (reduced motion turned on mid-slide), leaves the track at rest.
  const rest = useRef((event: globalThis.TransitionEvent) => {
    const node = track.current
    // A track a swipe has caught (or that has started a new slide) isn't at rest: its motion was already changed.
    if (!node || event.target !== node || event.propertyName !== 'transform' || !node.dataset.motion) return
    // A cancel means rest only if transitions are now off (reduced motion turned on): a new slide replacing a running
    // one cancels the old one too, and that one will end on its own.
    if (event.type === 'transitioncancel' && getComputedStyle(node).transitionDuration.split(',').some(duration => parseFloat(duration) > 0)) return
    delete node.dataset.motion
    follow.current(offset())
    settled.current()
  })
  // React doesn't deliver transitioncancel, so the track listens for both itself.
  useLayoutEffect(() => {
    const node = track.current!
    const listener = (event: globalThis.TransitionEvent) => rest.current(event)
    node.addEventListener('transitionend', listener)
    node.addEventListener('transitioncancel', listener)
    return () => {
      node.removeEventListener('transitionend', listener)
      node.removeEventListener('transitioncancel', listener)
    }
  }, [])
  const rank = (view: string) => order.indexOf(view)
  const sorted = [...panes].sort((a, b) => rank(a.view) - rank(b.view))
  return <div className="react-display-pager">
    {background && <div ref={stack} className="react-display-page-backgrounds" aria-hidden>
      {sorted.map(({ view, slot }) => {
        const drawn = background(view, slot === 0)
        return drawn ? <div key={view} className="react-display-page-background" data-view={view}
          data-see-through={seeThrough?.includes(view) || undefined}>{drawn}</div> : null
      })}
    </div>}
    <div ref={track} className="react-display-track">
      {sorted.map(({ view, slot }) =>
        <div key={view} className="react-display-pane" data-slot={slot ?? 'parked'} aria-hidden={slot !== 0 || undefined} inert={slot !== 0}
          style={slot === null ? undefined : { transform: `translateX(${slot * 100}%)` }}>
          {render(view, slot === 0)}
        </div>)}
    </div>
  </div>
})

type Swipe = { x: number; y: number; id: number; base: number; horizontal?: boolean; samples: { x: number; t: number }[] }

/** A drag is horizontal once it has moved 10 px, mostly sideways. */
function direction(x: number, y: number) {
  return Math.hypot(x, y) > 10 ? Math.abs(x) > Math.abs(y) * 1.2 : undefined
}

/** Every position the browser saw for this event, including the ones it coalesced between frames. */
function positions(event: PointerEvent<HTMLElement>) {
  const native = event.nativeEvent
  const coalesced = typeof native.getCoalescedEvents === 'function' ? native.getCoalescedEvents() : []
  return (coalesced.length ? coalesced : [native]).map(item => ({ x: item.clientX, t: item.timeStamp }))
}

/** React portals bubble through this pager, but a drawer's pointer belongs to its own DOM surface. */
function isPagePointer(event: PointerEvent<HTMLElement>) {
  return event.target instanceof Element && event.currentTarget.contains(event.target)
}

/**
 * Swipes, mouse drags and page changes for a pager over `order` (published pages, then Settings). `navigate` makes
 * `order[target]` current; a change of position that didn't come from here (Smart rotate, idle return, a republish)
 * shows at once and ends any drag in progress. Two-finger trackpad swipes page the same way.
 */
export function usePaging({ order, position, home, live, reducedMotion, navigate, onTap, onIdleMove }: {
  order: string[]
  position: number
  home?: string
  live: boolean
  reducedMotion: boolean
  navigate: (target: number) => void
  /** A press and release that didn't move. */
  onTap?: (event: PointerEvent<HTMLElement>) => void
  /** Pointer movement with no swipe under way, such as a mouse near the bottom edge. */
  onIdleMove?: (event: PointerEvent<HTMLElement>) => void
}) {
  const pager = useRef<PagerHandle>(null)
  const swipe = useRef<Swipe | null>(null)
  // Set when a pointer moved far enough to be a drag, so the click that ends it doesn't press what it ends on.
  const dragged = useRef(false)
  // Pages still sliding out. A second page change before the first settles moves the track one more page, so the
  // pages already leaving move one slot further along and stay on screen until they have gone.
  const [outgoing, setOutgoing] = useState<Outgoing[]>([])
  // True from the start of a drag or slide until the track rests: shaders hold their frame meanwhile.
  const [moving, setMoving] = useState(false)
  const [dragging, setDragging] = useState(false)
  // The slide a page change from here asked for, started once the new page is in place.
  const arrival = useRef<{ target: number; fromPx: number } | null>(null)
  const shown = useRef(position)
  // A trackpad swipe under way: where the track was when it began (non-zero if it caught a page mid-slide).
  const wheelBase = useRef<number | null>(null)
  const wheelPaging = useRef<ReturnType<typeof createWheelPaging>>(null)

  useLayoutEffect(() => {
    if (shown.current === position) return
    shown.current = position
    const wanted = arrival.current
    arrival.current = null
    if (wanted && wanted.target === position && !reducedMotion) { pager.current?.arrive(wanted.fromPx); return }
    // Moved from elsewhere: no slide, and a finger still down no longer drags.
    swipe.current = null
    wheelBase.current = null
    wheelPaging.current?.cancel()
    setDragging(false)
    pager.current?.jump()
  }, [position, reducedMotion])

  function goTo(target: number, offsetPx = 0) {
    if (target < 0 || target >= order.length || target === position) return false
    const from = order[position]
    const step = target > position ? 1 : -1
    if (from !== undefined && !reducedMotion) {
      setOutgoing(leaving => [...leaving.map(page => ({ ...page, slot: page.slot - step })), { view: from, slot: -step }]
        .filter(page => page.view !== order[target] && Math.abs(page.slot) <= 2))
      setMoving(true)
      // The new page starts where the outgoing one leaves it: one page over, plus where the finger let go.
      arrival.current = { target, fromPx: step * (pager.current?.width() ?? window.innerWidth) + offsetPx }
    }
    navigate(target)
    return true
  }

  function settled() {
    setOutgoing([])
    setMoving(false)
  }

  function start(event: PointerEvent<HTMLElement>) {
    if (!isPagePointer(event) || (event.pointerType === 'mouse' && event.button !== 0)) return
    if ((event.target as HTMLElement).closest('select, input, textarea, dialog, .react-display-toolbar, [data-slot="slider-control"], [role="slider"]')) return
    dragged.current = false
    // A swipe that starts while a page still slides carries on from where the page is.
    const base = moving && pager.current ? pager.current.grab() : 0
    swipe.current = { x: event.clientX, y: event.clientY, id: event.pointerId, base, samples: [{ x: event.clientX, t: event.timeStamp }] }
    if (base !== 0) { setMoving(true); setDragging(true) }
  }
  function move(event: PointerEvent<HTMLElement>) {
    if (!isPagePointer(event)) return
    const first = swipe.current
    if (!first) { onIdleMove?.(event); return }
    if (first.id !== event.pointerId || !live) return
    const x = event.clientX - first.x
    const y = event.clientY - first.y
    first.samples.push(...positions(event))
    if (first.samples.length > 32) first.samples.splice(0, first.samples.length - 32)
    if (first.horizontal === undefined && direction(x, y) !== undefined) {
      first.horizontal = direction(x, y)
      dragged.current = true
      // Keep following a mouse that leaves the window mid-drag.
      if (first.horizontal) {
        event.currentTarget.setPointerCapture?.(event.pointerId)
        setMoving(true)
        setDragging(true)
      }
    }
    if (!first.horizontal) return
    pager.current?.drag(resist(first.base + x))
  }
  /** Past the first page or Settings the page resists, and it never goes more than a page, past what is mounted. */
  function resist(px: number) {
    const width = pager.current?.width() ?? window.innerWidth
    const resisted = (px > 0 && position === 0) || (px < 0 && position === order.length - 1) ? px * 0.25 : px
    return Math.max(-width, Math.min(width, resisted))
  }
  function finish(event: PointerEvent<HTMLElement>) {
    const first = swipe.current
    if (!first || first.id !== event.pointerId || !isPagePointer(event)) return
    swipe.current = null
    setDragging(false)
    // The click that follows this release is swallowed below; later clicks, such as from a key, are not.
    window.setTimeout(() => { dragged.current = false })
    const x = event.clientX - first.x
    const y = event.clientY - first.y
    // A flick can be over before any move arrives: a release somewhere new is a sample, and decides the direction if
    // nothing did. A release where the last move was adds nothing, so a moment's hold doesn't erase the flick.
    if (first.samples.at(-1)!.x !== event.clientX) first.samples.push({ x: event.clientX, t: event.timeStamp })
    if (first.horizontal === undefined) {
      first.horizontal = direction(x, y)
      if (first.horizontal !== undefined) dragged.current = true
    }
    const paging = first.horizontal || first.base !== 0
    if (!paging) {
      if (Math.hypot(x, y) < 10) onTap?.(event)
      return
    }
    release(first.base, first.horizontal ? x : 0, first.horizontal ? releaseVelocity(first.samples, event.timeStamp) : 0)
  }
  /** Where the track lets go: the page the release rule picks, or back to rest. */
  function release(base: number, fingerDx: number, velocity: number) {
    const total = resist(base + fingerDx)
    // From rest the release rule judges the finger's own distance; mid-slide, where the track is (never past a page).
    const target = releaseTarget({ position, total: base === 0 ? fingerDx : total, fingerDx, velocity, width: pager.current?.width() ?? window.innerWidth })
    if (target !== position && goTo(target, total)) return
    if (reducedMotion) pager.current?.jump()
    else pager.current?.snap()
  }
  // The trackpad callbacks run from timers and native listeners, so they reach this render's state through a ref.
  const wheelCallbacks = useRef({ drag(_px: number) {}, release(_dx: number, _velocity: number) {} })
  wheelCallbacks.current = {
    drag(px) {
      if (wheelBase.current === null) {
        wheelBase.current = moving && pager.current ? pager.current.grab() : 0
        setMoving(true)
        setDragging(true)
      }
      pager.current?.drag(resist(wheelBase.current + px))
    },
    release(dx, velocity) {
      const base = wheelBase.current ?? 0
      wheelBase.current = null
      setDragging(false)
      release(base, dx, velocity)
    },
  }
  wheelPaging.current ??= createWheelPaging({
    width: () => pager.current?.width() ?? window.innerWidth,
    onDrag: px => wheelCallbacks.current.drag(px),
    onRelease: (_step, { dx, velocity }) => wheelCallbacks.current.release(dx, velocity),
  })
  const wheel = useRef((_event: WheelEvent) => {})
  wheel.current = event => {
    if (!live || swipe.current) return
    // Sliders and the More drawer scroll and drag on their own.
    if ((event.target as Element | null)?.closest?.('.hd2-range, [role="dialog"]')) return
    if (wheelPaging.current!.wheel(event)) event.preventDefault()
  }
  // React listens to wheel passively, so the swipe takes its events from a listener of its own that may prevent them.
  const wheelTarget = useCallback((node: HTMLElement | null) => {
    if (!node) return
    const listener = (event: WheelEvent) => wheel.current(event)
    node.addEventListener('wheel', listener, { passive: false })
    return () => node.removeEventListener('wheel', listener)
  }, [])

  function cancel(event: PointerEvent<HTMLElement>) {
    if (!isPagePointer(event)) return
    swipe.current = null
    dragged.current = false
    setDragging(false)
    pager.current?.snap()
  }

  return {
    pager, dragging, moving,
    panes: paneWindow({ order, position, outgoing, home }),
    goTo, settled,
    handlers: {
      ref: wheelTarget,
      onPointerDown: start, onPointerMove: move, onPointerUp: finish, onPointerCancel: cancel,
      onClickCapture: (event: { stopPropagation(): void; preventDefault(): void }) => { if (dragged.current) { event.stopPropagation(); event.preventDefault() } },
      onDragStart: (event: { preventDefault(): void }) => event.preventDefault(),
    },
  }
}
