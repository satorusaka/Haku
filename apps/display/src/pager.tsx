// Paging (ADR-029): the page follows the finger and snaps, and a page change slides the outgoing page off as the next
// one comes in. Every page the pager keeps (current, neighbours, the one sliding out, Home) is a pane keyed by its view
// on one track that never changes shape, so widgets, loaded covers and their state survive a swipe. The track moves
// imperatively, so a drag never re-renders the pages.
//
// A page change slides first and is applied once the track rests: the page coming in is already drawn beside this one,
// so React has nothing to render while it moves. Rendering the new window takes long enough on a phone or tablet that
// doing it during the slide froze the page on release, then showed it far along (HAK-846). When the change is applied,
// the panes move one page and the track resets in the same frame, so nothing on screen moves. A new gesture or page
// change during a slide applies the change first and carries on from where the page is.
import { flushSync } from 'react-dom'
import { forwardRef, useCallback, useImperativeHandle, useLayoutEffect, useRef, useState, useSyncExternalStore, type PointerEvent, type ReactNode } from 'react'
import { HoldScrolling } from '@haku/renderer-react/widgets'
import { releaseTarget, releaseVelocity, settle } from './pager-gesture.ts'
import { paneWindow, type PaneSlot } from './pager-layout.ts'
import { fade } from './background-fade.ts'
import { createWheelPaging } from './wheel-paging.ts'

export type PagerHandle = {
  /** Holds the track `px` from rest, following a finger. */
  drag(px: number): void
  /** Eases back to rest, from the finger's `velocity` (px/ms) if it has one. */
  snap(velocity?: number): void
  /**
   * Starts `fromPx` from rest and slides one page toward `step` (+1 the next page), carrying on at `velocity`. The
   * window moves once the slide has ended (`onSettled`), or when something interrupts it.
   */
  depart(step: -1 | 1, fromPx: number, velocity?: number): void
  /** The window has moved `step` pages: moves the track back by as much, so nothing on screen moves. */
  land(step: -1 | 1): void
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
  /** Whether the pages are moving: a page that leaves keeps scrolling its titles and lists until they rest. */
  motion: Motion
  /**
   * A page's own background, drawn behind the track instead of in its pane so it stays in place and fades in as its
   * page comes in (null for a page without one). Leave it out and backgrounds travel with their panes.
   */
  background?: (view: string, current: boolean) => ReactNode
  /** Views whose background is a see-through scrim (Settings): it fades in over what is beneath without hiding it. */
  seeThrough?: string[]
  onSettled: () => void
}>(function Pager({ panes, order, render, motion, background, seeThrough, onSettled }, ref) {
  const track = useRef<HTMLDivElement>(null)
  const stack = useRef<HTMLDivElement>(null)
  const settled = useRef(onSettled)
  settled.current = onSettled
  // Where each page is on the track, for its background's fade.
  const slots = useRef(new Map<string, number | null>())
  slots.current = new Map(panes.map(pane => [pane.view, pane.slot]))
  const offset = () => track.current ? new DOMMatrixReadOnly(getComputedStyle(track.current).transform).m41 : 0
  const width = () => track.current?.getBoundingClientRect().width || window.innerWidth
  /**
   * Puts each page background where the track at `px` puts it. With `timing` (the track's own transition) and the
   * view the track is heading for, the backgrounds head there on the compositor alongside the track instead of
   * following it frame by frame, so a busy main thread doesn't stall the fade.
   */
  const follow = useRef((px: number, timing?: string, toward?: string) => {
    const layers = stack.current?.children
    if (!layers) return
    const page = width()
    const placed = (Array.from(layers) as HTMLElement[]).map(layer => {
      const slot = slots.current.get(layer.dataset.view!)
      const opacity = timing !== undefined ? (layer.dataset.view === toward ? 1 : 0)
        : slot === null || slot === undefined ? 0 : fade({ offsetPx: slot * page + px, width: page })
      // Mid-fade, what shows now (a finger catching a slide reads it once, not every frame).
      const now = timing === undefined ? 0 : Number(getComputedStyle(layer).opacity)
      return { layer, opacity, now, opaque: !layer.dataset.seeThrough }
    })
    placed.forEach(({ layer, opacity, now }, index) => {
      // Two pages' own backgrounds crossfade: the lower stays opaque while the upper fades over it, so what is beneath
      // never shows through between them. A background beside a page without one, or beside a see-through scrim, fades
      // over what is beneath.
      const above = placed.slice(index + 1).filter(item => item.opaque)
      const covered = above.some(item => item.opacity > 0 || (timing !== undefined && item.now > 0))
      if (timing === undefined) { layer.style.transition = 'none'; layer.style.opacity = String(opacity > 0 && covered ? 1 : opacity); return }
      if (covered) {
        // Under a background that fades: show at once if it stays, hold until rest if it goes.
        layer.style.transition = 'none'
        if (opacity > 0) layer.style.opacity = '1'
        return
      }
      layer.style.transition = `opacity ${timing}`
      layer.style.opacity = String(opacity)
    })
  })
  // The view the track is heading for while it eases (a snap or a slide); null when it rests or follows a finger.
  const heading = useRef<string | null>(null)
  const viewAt = (slot: number) => [...slots.current].find(([, at]) => at === slot)?.[0] ?? null
  const timing = () => {
    const style = getComputedStyle(track.current!)
    return `${style.transitionDuration} ${style.transitionTimingFunction}`
  }
  const overdue = useRef<ReturnType<typeof setTimeout>>(undefined)
  /** The track has stopped where it was heading. */
  const finish = useRef(() => {
    clearTimeout(overdue.current)
    if (track.current) delete track.current.dataset.motion
    heading.current = null
    follow.current(offset())
    settled.current()
  })
  useImperativeHandle(ref, () => {
    const element = () => track.current!
    const place = (px: number) => {
      const node = element()
      clearTimeout(overdue.current)
      delete node.dataset.motion
      node.style.transform = `translateX(${px}px)`
      heading.current = null
      follow.current(px)
    }
    const ease = (from: number, to: number, velocity?: number) => {
      const node = element()
      place(from)
      if (Math.abs(to - from) < 0.5) { place(to); finish.current(); return }
      void node.offsetWidth
      const { ms, easing } = settle({ distance: to - from, velocity })
      node.style.setProperty('--pager-settle', `${ms}ms ${easing}`)
      node.dataset.motion = ''
      node.style.transform = `translateX(${to}px)`
      heading.current = viewAt(Math.round(-to / width()))
      follow.current(to, timing(), heading.current ?? undefined)
      // No transitionend comes while the browser doesn't draw (a hidden tab), and a page change waits for it.
      overdue.current = setTimeout(finish.current, ms + 200)
    }
    return {
      drag: place,
      snap(velocity) { ease(offset(), 0, velocity ?? 0) },
      depart(step, fromPx, velocity) { ease(fromPx, -step * width(), velocity) },
      land(step) {
        const px = element().dataset.motion === undefined ? 0 : offset() + step * width()
        place(px)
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
  useLayoutEffect(() => () => clearTimeout(overdue.current), [])
  // The window moved (a new current page, a page arriving or leaving): place the backgrounds for it.
  useLayoutEffect(() => {
    if (heading.current !== null && track.current?.dataset.motion !== undefined) follow.current(offset(), timing(), heading.current)
    else follow.current(offset())
  })
  // A slide that ends, or whose transition is cancelled (reduced motion turned on mid-slide), leaves the track where it was heading.
  const rest = useRef((event: globalThis.TransitionEvent) => {
    const node = track.current
    // A track a swipe has caught (or that has started a new slide) isn't at rest: its motion was already changed.
    if (!node || event.target !== node || event.propertyName !== 'transform' || node.dataset.motion === undefined) return
    // A cancel means rest only if transitions are now off (reduced motion turned on): a new slide replacing a running
    // one cancels the old one too, and that one will end on its own.
    if (event.type === 'transitioncancel' && getComputedStyle(node).transitionDuration.split(',').some(duration => parseFloat(duration) > 0)) return
    finish.current()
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
          <PageScrolling current={slot === 0} motion={motion}>{render(view, slot === 0)}</PageScrolling>
        </div>)}
    </div>
  </div>
})

/**
 * Whether the pages are moving (a drag or a slide), kept outside React state so a swipe starting or ending doesn't
 * re-render every page: only what reads it with `useMoving` (shaders holding their frame) updates.
 */
export type Motion = Store<boolean>
type Store<T> = { get(): T; set(next: T): void; subscribe(listener: () => void): () => void }

export function createStore<T>(value: T): Store<T> {
  const listeners = new Set<() => void>()
  return {
    get: () => value,
    set(next) {
      if (next === value) return
      value = next
      listeners.forEach(listener => listener())
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}

/** The position the pages are at or sliding to. It changes at release, before the page change itself is applied. */
export type Heading = Store<number>
export function useHeading(heading: Heading) {
  return useSyncExternalStore(heading.subscribe, heading.get, heading.get)
}

/** True while the pages move. */
export function useMoving(motion: Motion) {
  return useSyncExternalStore(motion.subscribe, motion.get)
}

/**
 * Long titles and scrolling lists run only on the page being shown (HAK-721): a page beside it waits with their starts
 * showing, and they begin once it becomes the current page. The page that leaves keeps them running until it has slid
 * off, so nothing jumps in sight. It reads the motion itself, so its page isn't re-rendered.
 */
function PageScrolling({ current, motion, children }: { current: boolean; motion: Motion; children: ReactNode }) {
  const moving = useMoving(motion)
  const [running, setRunning] = useState(current)
  const runs = current || (running && moving)
  if (runs !== running) setRunning(runs)
  return <HoldScrolling held={!runs}>{children}</HoldScrolling>
}

/** `origin` is how far the finger had moved when the drag began to move the page, which starts from rest there. */
type Swipe = { x: number; y: number; id: number; base: number; origin: number; horizontal?: boolean; samples: { x: number; t: number }[] }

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
export function usePaging({ order, position, home, live, reducedMotion, navigate, onDrag }: {
  order: string[]
  position: number
  home?: string
  live: boolean
  reducedMotion: boolean
  navigate: (target: number) => void
  /** A drag or trackpad swipe started moving the pages. */
  onDrag?: () => void
}) {
  const pager = useRef<PagerHandle>(null)
  const swipe = useRef<Swipe | null>(null)
  // Set when a pointer moved far enough to be a drag, so the click that ends it doesn't press what it ends on.
  const dragged = useRef(false)
  // From the start of a drag or slide until the track rests: shaders hold their frame meanwhile.
  const motion = useRef<Motion>(null)
  motion.current ??= createStore(false)
  const moving = motion.current
  const headingStore = useRef<Heading>(null)
  const heading = headingStore.current ??= createStore(position)
  const dragStarted = useRef(onDrag)
  dragStarted.current = onDrag
  // A page change whose slide is running: applied once the track rests, or before whatever interrupts it.
  const arrival = useRef<{ view: string; step: -1 | 1 } | null>(null)
  // What the latest render has, for calls that outlive the one they were made in.
  const latest = useRef({ order, position, navigate })
  latest.current = { order, position, navigate }
  const shown = useRef(position)
  // A trackpad swipe under way: where the track was when it began (non-zero if it caught a page mid-slide).
  const wheelBase = useRef<number | null>(null)
  const wheelPaging = useRef<ReturnType<typeof createWheelPaging>>(null)

  useLayoutEffect(() => {
    if (shown.current === position) return
    shown.current = position
    const wanted = arrival.current
    arrival.current = null
    heading.set(position)
    if (wanted && wanted.view === order[position]) { pager.current?.land(wanted.step); return }
    // Moved from elsewhere: no slide, and a finger still down no longer drags.
    swipe.current = null
    wheelBase.current = null
    wheelPaging.current?.cancel()
    pager.current?.jump()
  }, [position])

  /** Applies a page change whose slide is running (or has just ended). True if there was one. */
  function apply() {
    const wanted = arrival.current
    if (!wanted) return false
    const target = latest.current.order.indexOf(wanted.view)
    if (target >= 0) flushSync(() => latest.current.navigate(target))
    // The page has gone, or the change was refused: stay.
    if (arrival.current === wanted) drop()
    return true
  }
  /** Forgets a page change whose slide is running, and eases back: the display is going somewhere else instead. */
  function drop() {
    if (!arrival.current) return
    arrival.current = null
    heading.set(latest.current.position)
    pager.current?.snap()
  }

  /** Slides to `target`, a page beside this one, from `offsetPx` at the finger's `velocity`. */
  function slideTo(target: number, offsetPx: number, velocity?: number) {
    const { order, position, navigate } = latest.current
    const view = order[target]
    if (view === undefined || target === position) return false
    if (reducedMotion || !pager.current) { navigate(target); return true }
    const step = target > position ? 1 : -1
    arrival.current = { view, step }
    moving.set(true)
    pager.current.depart(step, offsetPx, velocity)
    heading.set(target)
    return true
  }

  /** Pages one step, from a button or key. During a slide it carries on from where the page is. */
  function move(step: -1 | 1) {
    const caught = apply() || moving.get()
    const from = caught && pager.current ? pager.current.grab() : 0
    if (slideTo(latest.current.position + step, from)) return true
    if (from !== 0) pager.current?.snap()
    return false
  }

  function settled() {
    apply()
    moving.set(false)
  }

  function start(event: PointerEvent<HTMLElement>) {
    if (!isPagePointer(event) || (event.pointerType === 'mouse' && event.button !== 0)) return
    if ((event.target as HTMLElement).closest('select, input, textarea, dialog, .react-display-toolbar, [data-slot="slider-control"], [role="slider"]')) return
    dragged.current = false
    // A swipe that starts while a page still slides carries on from where the page is.
    const caught = apply() || moving.get()
    const base = caught && pager.current ? pager.current.grab() : 0
    swipe.current = { x: event.clientX, y: event.clientY, id: event.pointerId, base, origin: 0, samples: [{ x: event.clientX, t: event.timeStamp }] }
    if (base !== 0) { moving.set(true); dragStarted.current?.() }
  }
  function follow(event: PointerEvent<HTMLElement>) {
    if (!isPagePointer(event)) return
    const first = swipe.current
    if (!first) return
    if (first.id !== event.pointerId || !live) return
    const x = event.clientX - first.x
    const y = event.clientY - first.y
    first.samples.push(...positions(event))
    if (first.samples.length > 32) first.samples.splice(0, first.samples.length - 32)
    if (first.horizontal === undefined && direction(x, y) !== undefined) {
      first.horizontal = direction(x, y)
      // The page starts from rest here: catching up with what the finger has already moved would be a jump.
      first.origin = x
      dragged.current = true
      // Keep following a mouse that leaves the window mid-drag.
      if (first.horizontal) {
        event.currentTarget.setPointerCapture?.(event.pointerId)
        moving.set(true)
        dragStarted.current?.()
      }
    }
    if (!first.horizontal) return
    pager.current?.drag(resist(first.base + x - first.origin))
  }
  /** Past the first page or Settings the page resists, and it never goes more than a page, past what is mounted. */
  function resist(px: number) {
    const { order, position } = latest.current
    const width = pager.current?.width() ?? window.innerWidth
    const resisted = (px > 0 && position === 0) || (px < 0 && position === order.length - 1) ? px * 0.25 : px
    return Math.max(-width, Math.min(width, resisted))
  }
  function finish(event: PointerEvent<HTMLElement>) {
    const first = swipe.current
    if (!first || first.id !== event.pointerId || !isPagePointer(event)) return
    swipe.current = null
    // The click that follows this release is swallowed below; later clicks, such as from a key, are not.
    window.setTimeout(() => { dragged.current = false })
    const x = event.clientX - first.x
    const y = event.clientY - first.y
    // A flick can be over before any move arrives: a release somewhere new is a sample, and decides the direction if
    // nothing did. A release where the last move was adds nothing, so a moment's hold doesn't erase the flick.
    if (first.samples.at(-1)!.x !== event.clientX) first.samples.push({ x: event.clientX, t: event.timeStamp })
    if (first.horizontal === undefined) {
      first.horizontal = direction(x, y)
      first.origin = x
      if (first.horizontal !== undefined) dragged.current = true
    }
    const paging = first.horizontal || first.base !== 0
    if (!paging) return
    release(first.base, first.horizontal ? x : 0, first.horizontal ? x - first.origin : 0, first.horizontal ? releaseVelocity(first.samples, event.timeStamp) : 0)
  }
  /** Where the track lets go: the page the release rule picks, or back to rest. The page has moved `pageDx` of the finger's `fingerDx`. */
  function release(base: number, fingerDx: number, pageDx: number, velocity: number) {
    const { position } = latest.current
    const total = resist(base + pageDx)
    // From rest the release rule judges the finger's own distance; mid-slide, where the track is (never past a page).
    const target = releaseTarget({ position, total: base === 0 ? fingerDx : total, fingerDx, velocity, width: pager.current?.width() ?? window.innerWidth })
    if (slideTo(target, total, velocity)) return
    if (reducedMotion) { pager.current?.jump(); return }
    pager.current?.snap(velocity)
  }
  // The trackpad callbacks run from timers and native listeners, so they reach this render's state through a ref.
  const wheelCallbacks = useRef({ drag(_px: number) {}, release(_dx: number, _velocity: number) {} })
  wheelCallbacks.current = {
    drag(px) {
      if (wheelBase.current === null) {
        const caught = apply() || moving.get()
        wheelBase.current = caught && pager.current ? pager.current.grab() : 0
        moving.set(true)
        dragStarted.current?.()
      }
      pager.current?.drag(resist(wheelBase.current + px))
    },
    release(dx, velocity) {
      const base = wheelBase.current ?? 0
      wheelBase.current = null
      release(base, dx, dx, velocity)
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
    // A slide the browser's own gesture didn't interrupt carries on.
    if (!arrival.current) pager.current?.snap()
  }

  return {
    pager, motion: moving,
    panes: paneWindow({ order, position, home }),
    heading, move, drop, settled,
    handlers: {
      ref: wheelTarget,
      onPointerDown: start, onPointerMove: follow, onPointerUp: finish, onPointerCancel: cancel,
      onClickCapture: (event: { stopPropagation(): void; preventDefault(): void }) => { if (dragged.current) { event.stopPropagation(); event.preventDefault() } },
      onDragStart: (event: { preventDefault(): void }) => event.preventDefault(),
    },
  }
}
