// Paging (ADR-029): the page follows the finger and snaps, and a page change slides the outgoing page off as the next
// one comes in. Every page the pager keeps (current, neighbours, the one sliding out, Home) is a pane keyed by its view
// on one track that never changes shape, so widgets, loaded covers and their state survive a swipe. The track moves
// imperatively, so a drag never re-renders the pages.
//
// A page change starts its slide before React re-renders for it: the track departs toward the next page in the window
// it already has, and the new window is committed a frame later, while the compositor runs the slide. Re-rendering
// every pane takes long enough on a tablet that starting the slide after it left the page standing still on release.
// When the new window lands, the track's `translate` shifts by one page so nothing on screen moves, and both reset
// together once the slide ends.
import { flushSync } from 'react-dom'
import { forwardRef, useCallback, useImperativeHandle, useLayoutEffect, useRef, useState, useSyncExternalStore, type PointerEvent, type ReactNode } from 'react'
import { HoldScrolling } from '@haku/renderer-react/widgets'
import { releaseTarget, releaseVelocity } from './pager-gesture.ts'
import { paneWindow, type Outgoing, type PaneSlot } from './pager-layout.ts'
import { fade } from './background-fade.ts'
import { createWheelPaging } from './wheel-paging.ts'

export type PagerHandle = {
  /** Holds the track `px` from rest, following a finger. */
  drag(px: number): void
  /** Eases back to rest. */
  snap(): void
  /**
   * Starts `fromPx` from rest and slides one page toward `step` (+1 the next page), before the pager knows about the
   * page change. `land` follows once the new window is rendered.
   */
  depart(step: -1 | 1, fromPx: number): void
  /** The window moved `step` pages under a departing slide: shifts the track so the slide carries on unbroken. */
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
  // How far the track's `translate` shifts it while a departing slide lands, in px. The pager's offset from rest is the
  // track's transform plus this.
  const shift = useRef(0)
  // A departing slide: `landed` once the new window is in place, `ended` if the slide finished before that.
  const departure = useRef<{ landed: boolean; ended: boolean } | null>(null)
  const offset = () => track.current ? new DOMMatrixReadOnly(getComputedStyle(track.current).transform).m41 + shift.current : 0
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
  useImperativeHandle(ref, () => {
    const element = () => track.current!
    const place = (px: number, motion?: 'slide' | 'snap') => {
      const node = element()
      if (motion) node.dataset.motion = motion
      else delete node.dataset.motion
      shift.current = 0
      node.style.translate = ''
      node.style.transform = `translateX(${px}px)`
      heading.current = motion ? viewAt(Math.round(-px / width())) : null
      follow.current(px, motion ? timing() : undefined, heading.current ?? undefined)
    }
    return {
      drag(px) { departure.current = null; place(px) },
      snap() {
        departure.current = null
        if (Math.abs(offset()) < 0.5) { place(0); settled.current(); return }
        place(0, 'snap')
      },
      depart(step, fromPx) {
        place(fromPx)
        void element().offsetWidth
        departure.current = { landed: false, ended: false }
        place(-step * width(), 'slide')
      },
      land(step) {
        const leaving = departure.current
        if (!leaving) return
        if (leaving.ended) { departure.current = null; place(0); settled.current(); return }
        leaving.landed = true
        shift.current = step * width()
        element().style.translate = `${shift.current}px`
        follow.current(offset(), timing(), heading.current ?? undefined)
      },
      jump() { departure.current = null; place(0); settled.current() },
      grab() {
        const px = offset()
        departure.current = null
        place(px)
        return px
      },
      width,
    }
  }, [])
  // The window moved (a new current page, a page arriving or leaving): place the backgrounds for it.
  useLayoutEffect(() => {
    if (heading.current !== null && track.current?.dataset.motion) follow.current(offset(), timing(), heading.current)
    else follow.current(offset())
  })
  // A slide that ends, or whose transition is cancelled (reduced motion turned on mid-slide), leaves the track at rest.
  const rest = useRef((event: globalThis.TransitionEvent) => {
    const node = track.current
    // A track a swipe has caught (or that has started a new slide) isn't at rest: its motion was already changed.
    if (!node || event.target !== node || event.propertyName !== 'transform' || !node.dataset.motion) return
    // A cancel means rest only if transitions are now off (reduced motion turned on): a new slide replacing a running
    // one cancels the old one too, and that one will end on its own.
    if (event.type === 'transitioncancel' && getComputedStyle(node).transitionDuration.split(',').some(duration => parseFloat(duration) > 0)) return
    delete node.dataset.motion
    // A slide that ends before its new window lands waits for it: the window hasn't moved yet.
    const leaving = departure.current
    if (leaving && !leaving.landed) { leaving.ended = true; return }
    departure.current = null
    heading.current = null
    // The track rests: the transform and translate that together put it there reset to zero, which doesn't move it.
    if (shift.current) {
      shift.current = 0
      node.style.translate = ''
      node.style.transform = 'translateX(0px)'
    }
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
          <PageScrolling current={slot === 0} motion={motion}>{render(view, slot === 0)}</PageScrolling>
        </div>)}
    </div>
  </div>
})

/**
 * Whether the pages are moving (a drag or a slide), kept outside React state so a swipe starting or ending doesn't
 * re-render every page: only what reads it with `useMoving` (shaders holding their frame) updates.
 */
export type Motion = { get(): boolean; set(moving: boolean): void; subscribe(listener: () => void): () => void }

function createMotion(): Motion {
  let moving = false
  const listeners = new Set<() => void>()
  return {
    get: () => moving,
    set(next) {
      if (next === moving) return
      moving = next
      listeners.forEach(listener => listener())
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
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
  // Pages still sliding out. A second page change before the first settles moves the track one more page, so the
  // pages already leaving move one slot further along and stay on screen until they have gone.
  const [outgoing, setOutgoing] = useState<Outgoing[]>([])
  // The pages in `outgoing` have all gone, though it still lists them (see `settled`).
  const gone = useRef(false)
  // From the start of a drag or slide until the track rests: shaders hold their frame meanwhile.
  const motion = useRef<Motion>(null)
  motion.current ??= createMotion()
  const moving = motion.current
  const dragStarted = useRef(onDrag)
  dragStarted.current = onDrag
  // A page change from here whose slide has departed: it lands once the new page is in place.
  const arrival = useRef<{ target: number; step: -1 | 1 } | null>(null)
  // State changes held back a frame so a slide or snap starts before React re-renders for them (see the top of file).
  const pending = useRef<{ run(): void; cancel(): void } | null>(null)
  const shown = useRef(position)
  // A trackpad swipe under way: where the track was when it began (non-zero if it caught a page mid-slide).
  const wheelBase = useRef<number | null>(null)
  const wheelPaging = useRef<ReturnType<typeof createWheelPaging>>(null)

  useLayoutEffect(() => {
    if (shown.current === position) return
    shown.current = position
    const wanted = arrival.current
    arrival.current = null
    if (wanted && wanted.target === position && !reducedMotion) { pager.current?.land(wanted.step); return }
    // Moved from elsewhere: no slide, and a finger still down no longer drags.
    pending.current?.cancel()
    pending.current = null
    swipe.current = null
    wheelBase.current = null
    wheelPaging.current?.cancel()
    pager.current?.jump()
  }, [position, reducedMotion])

  useLayoutEffect(() => () => pending.current?.cancel(), [])

  /**
   * Runs `change` once the browser has drawn a frame, so a slide or snap just started is already running on the
   * compositor when React re-renders every pane for it. A new gesture or page change runs it at once first.
   */
  function defer(change: () => void) {
    pending.current?.run()
    let timer: ReturnType<typeof setTimeout> | undefined
    const frame = requestAnimationFrame(() => { timer = setTimeout(entry.run, 0) })
    const entry = {
      run() {
        if (pending.current !== entry) return
        entry.cancel()
        change()
      },
      cancel() {
        cancelAnimationFrame(frame)
        clearTimeout(timer)
        if (pending.current === entry) pending.current = null
      },
    }
    pending.current = entry
  }
  /** Applies a held-back change now, before a new gesture reads the page or the track. True if there was one. */
  function flush() {
    const held = pending.current
    if (!held) return false
    flushSync(() => held.run())
    return true
  }

  /** `gesture` for the release of a drag, which may page while an earlier change is still being applied. */
  function goTo(target: number, offsetPx = 0, gesture = false) {
    // A page change still being applied has the page this was asked from out of date.
    if (pending.current && !gesture) return false
    if (target < 0 || target >= order.length || target === position) return false
    const from = order[position]
    const step = target > position ? 1 : -1
    const slides = from !== undefined && !reducedMotion && pager.current
    const change = () => {
      if (slides) {
        setOutgoing(leaving => [...(gone.current ? [] : leaving).map(page => ({ ...page, slot: page.slot - step })), { view: from, slot: -step }]
          .filter(page => page.view !== order[target] && Math.abs(page.slot) <= 2))
        gone.current = false
        moving.set(true)
        arrival.current = { target, step }
      }
      navigate(target)
    }
    if (!slides) { change(); return true }
    // The slide leaves from where the finger let go, toward the new page where it already is beside this one.
    pager.current!.depart(step, offsetPx)
    defer(change)
    return true
  }

  function settled() {
    // After a single swipe the page that slid out is the new page's neighbour anyway: forgetting it changes nothing on
    // screen, so it is only marked gone instead of re-rendering every page for it.
    if (outgoing.some(page => Math.abs(page.slot) !== 1 || order[position + page.slot] !== page.view)) setOutgoing([])
    else gone.current = true
    moving.set(false)
  }

  function start(event: PointerEvent<HTMLElement>) {
    if (!isPagePointer(event) || (event.pointerType === 'mouse' && event.button !== 0)) return
    if ((event.target as HTMLElement).closest('select, input, textarea, dialog, .react-display-toolbar, [data-slot="slider-control"], [role="slider"]')) return
    dragged.current = false
    // A swipe that starts while a page still slides carries on from where the page is.
    const caught = flush() || moving.get()
    const base = caught && pager.current ? pager.current.grab() : 0
    swipe.current = { x: event.clientX, y: event.clientY, id: event.pointerId, base, samples: [{ x: event.clientX, t: event.timeStamp }] }
    if (base !== 0) { moving.set(true); dragStarted.current?.() }
  }
  function move(event: PointerEvent<HTMLElement>) {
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
      dragged.current = true
      // Keep following a mouse that leaves the window mid-drag.
      if (first.horizontal) {
        event.currentTarget.setPointerCapture?.(event.pointerId)
        moving.set(true)
        dragStarted.current?.()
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
    if (!paging) return
    release(first.base, first.horizontal ? x : 0, first.horizontal ? releaseVelocity(first.samples, event.timeStamp) : 0)
  }
  /** Where the track lets go: the page the release rule picks, or back to rest. */
  function release(base: number, fingerDx: number, velocity: number) {
    const total = resist(base + fingerDx)
    // From rest the release rule judges the finger's own distance; mid-slide, where the track is (never past a page).
    const target = releaseTarget({ position, total: base === 0 ? fingerDx : total, fingerDx, velocity, width: pager.current?.width() ?? window.innerWidth })
    if (target !== position && goTo(target, total, true)) return
    if (reducedMotion) { pager.current?.jump(); return }
    pager.current?.snap()
  }
  // The trackpad callbacks run from timers and native listeners, so they reach this render's state through a ref.
  const wheelCallbacks = useRef({ drag(_px: number) {}, release(_dx: number, _velocity: number) {} })
  wheelCallbacks.current = {
    drag(px) {
      if (wheelBase.current === null) {
        const caught = flush() || moving.get()
        wheelBase.current = caught && pager.current ? pager.current.grab() : 0
        moving.set(true)
        dragStarted.current?.()
      }
      pager.current?.drag(resist(wheelBase.current + px))
    },
    release(dx, velocity) {
      const base = wheelBase.current ?? 0
      wheelBase.current = null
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
    flush()
    swipe.current = null
    dragged.current = false
    pager.current?.snap()
  }

  return {
    pager, motion: moving,
    panes: paneWindow({ order, position, outgoing: gone.current ? [] : outgoing, home }),
    goTo, settled,
    handlers: {
      ref: wheelTarget,
      onPointerDown: start, onPointerMove: move, onPointerUp: finish, onPointerCancel: cancel,
      onClickCapture: (event: { stopPropagation(): void; preventDefault(): void }) => { if (dragged.current) { event.stopPropagation(); event.preventDefault() } },
      onDragStart: (event: { preventDefault(): void }) => event.preventDefault(),
    },
  }
}
