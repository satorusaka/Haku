// Media's pieces on (HAK-312), drawn as v2's: a title that loops when it is too long (HAK-342), the track position with its
// times and a scrub, and the tile painted from the album artwork.
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { conditionMatches, type WidgetLayout, type WidgetNode } from '@haku/contracts/widgets'
import { artworkTone, clampBackground } from '../display/style.ts'
import { useImageColor } from '../display/image-color.ts'
import { read, type Scope, type WidgetIntent, type WidgetResource } from './model.ts'
import { marqueeCycle, marqueeFade, marqueeGap, marqueeKeyframes, marqueeOverflows, marqueePause, marqueeTravelTime, type MarqueeTrip } from './marquee-math.ts'
import { useMotionHost } from './motion.tsx'
import { useScrollingHeld, useTitlesHeld } from './still.tsx'
import { layoutRect, screenScale } from './measure.ts'

/**
 * The marquee lines and scrolling lists of one tile (HAK-342, HAK-347): each reports its trip and pause, and all of them
 * run one shared cycle from one start time, so they pause and start together.
 */
export class MarqueeGroup {
  private lines = new Map<object, MarqueeTrip>()
  private listeners = new Set<() => void>()
  private queued = false
  private held = false
  /** The cycle's length in seconds; 0 while nothing moves. */
  cycle = 0
  /** The shared pause at the start of each cycle, in seconds. */
  pause = 0
  /** When the current cycle started, on the document timeline. */
  origin = 0
  /** Report a trip (nothing while still); the cycle restarts from the pause when the longest trip or pause changes. */
  set(line: object, trip?: MarqueeTrip) {
    const was = this.lines.get(line)
    if (was?.time === trip?.time && was?.pause === trip?.pause) return
    if (trip && trip.time > 0) this.lines.set(line, trip); else this.lines.delete(line)
    if (this.queued) return
    this.queued = true
    queueMicrotask(() => {
      this.queued = false
      this.restart()
    })
  }
  /** While held, everything stands at its start; letting go starts the cycle from its pause. */
  hold(held: boolean) {
    if (held === this.held) return
    this.held = held
    this.restart()
  }
  private restart() {
    ;({ cycle: this.cycle, pause: this.pause } = marqueeCycle(this.held ? [] : this.lines.values()))
    this.origin = timelineNow()
    for (const listener of this.listeners) listener()
  }
  /** Milliseconds until the current cycle ends, or 0 while the cycle is still in its pause or nothing moves. */
  untilPause() {
    if (this.cycle <= 0) return 0
    const into = ((timelineNow() - this.origin) % (this.cycle * 1000) + this.cycle * 1000) % (this.cycle * 1000)
    return into < this.pause * 1000 ? 0 : this.cycle * 1000 - into
  }
  subscribe(listener: () => void) {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }
}
const timelineNow = () => {
  const now = typeof document !== 'undefined' ? document.timeline?.currentTime : undefined
  return typeof now === 'number' ? now : performance.now()
}
const MarqueeContext = createContext<MarqueeGroup | undefined>(undefined)
/** Give every marquee under it one shared cycle: one per tile. It stands at its start while its page isn't shown. */
export function MarqueeProvider({ group, children }: { group: MarqueeGroup; children: ReactNode }) {
  const held = useScrollingHeld()
  useLayoutEffect(() => group.hold(held), [group, held])
  return <MarqueeContext.Provider value={group}>{children}</MarqueeContext.Provider>
}
export const useMarqueeGroup = () => useContext(MarqueeContext)

const reducedMotionQuery = '(prefers-reduced-motion: reduce)'
const prefersReducedMotion = () => typeof matchMedia === 'function' && matchMedia(reducedMotionQuery).matches
/** Whether the device asks for reduced motion, following changes. */
export function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(prefersReducedMotion)
  useEffect(() => {
    if (typeof matchMedia !== 'function') return
    const query = matchMedia(reducedMotionQuery), change = () => setReduced(query.matches)
    query.addEventListener?.('change', change)
    return () => query.removeEventListener?.('change', change)
  }, [])
  return reduced
}

/**
 * One line that loops while it is too long for its box, as iOS does (HAK-342): it pauses with its start showing, scrolls
 * on past its end with a gap and a second copy until the start is back, then pauses again, in step with the tile's
 * other marquee lines. Only at full motion; reduced motion and Low power keep the line still and end it with an ellipsis.
 */
export function Marquee({ text }: { text: string }) {
  const viewport = useRef<HTMLSpanElement>(null)
  const edge = useRef<HTMLSpanElement>(null)
  const track = useRef<HTMLSpanElement>(null)
  const content = useRef<HTMLSpanElement>(null)
  const { level } = useMotionHost()
  const shared = useContext(MarqueeContext)
  const [own] = useState(() => new MarqueeGroup())
  const group = shared ?? own
  const [token] = useState(() => ({}))
  // The trip in px (the text and its gap) and the tile unit, or no trip while the line fits.
  const [trip, setTrip] = useState<{ travel: number; unit: number; rtl: boolean }>()
  useEffect(() => {
    const clip = viewport.current, line = content.current
    if (!clip || !line) return
    const measure = () => {
      const style = getComputedStyle(clip)
      const unit = parseFloat(style.getPropertyValue('--u')) || 1
      // In the tile's own px, so a tile scaled on screen loops exactly when it would on a display.
      const scale = screenScale(clip)
      const width = layoutRect(line, scale).width - (parseFloat(getComputedStyle(line).paddingInlineEnd) || 0)
      const overflow = marqueeOverflows(width, layoutRect(clip, scale).width)
      setTrip(was => {
        const next = overflow ? { travel: Math.round((width + marqueeGap * unit) * 100) / 100, unit, rtl: style.direction === 'rtl' } : undefined
        return was?.travel === next?.travel && was?.unit === next?.unit && was?.rtl === next?.rtl ? was : next
      })
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(clip)
    observer.observe(line)
    return () => observer.disconnect()
  }, [text])
  const reduced = usePrefersReducedMotion()
  const still = useTitlesHeld()
  const moving = !!trip && level === 'full' && !reduced && !still
  useEffect(() => {
    const fading = edge.current, line = track.current
    if (!moving || !trip || !fading || !line || typeof line.animate !== 'function') return
    const time = marqueeTravelTime(trip.travel, trip.unit)
    let running: Animation[] = []
    const start = () => {
      for (const animation of running) animation.cancel()
      running = []
      if (group.cycle <= 0) return
      const frames = marqueeKeyframes(trip.travel, time, group.cycle, marqueeFade * trip.unit, { rtl: trip.rtl, pause: group.pause })
      const timing = { duration: group.cycle * 1000, iterations: Infinity }
      running = [line.animate(frames.track, timing), fading.animate(frames.edge, timing)]
      for (const animation of running) animation.startTime = group.origin
    }
    const stop = group.subscribe(start)
    group.set(token, { time, pause: marqueePause })
    start()
    return () => { stop(); group.set(token); for (const animation of running) animation.cancel() }
  }, [moving, trip, group, token])
  return <span className="hw-marquee" ref={viewport} data-sliding={trip ? true : undefined} data-moving={moving || undefined}
    style={moving ? { '--hw-marquee-fade': `${marqueeFade * trip!.unit}px`, '--hw-marquee-gap': `${marqueeGap * trip!.unit}px` } as CSSProperties : undefined}>
    <span className="hw-marquee-edge" ref={edge}>
      <span className="hw-marquee-track" ref={track}>
        <span ref={content}>{text}</span>
        {moving && <span aria-hidden="true">{text}</span>}
      </span>
    </span>
  </span>
}

/** A track time as v2 writes it: 3:20, or 1:02:05 past an hour. */
export function trackTime(seconds: number) {
  const whole = Math.max(0, Math.floor(seconds))
  const minutes = Math.floor(whole / 60)
  const tail = String(whole % 60).padStart(2, '0')
  return minutes < 60 ? `${minutes}:${tail}` : `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${tail}`
}

/** Keys a scrubbing bar answers, in seconds: arrows skip 5, Page Up and Page Down skip 30. */
const seekSteps: Record<string, number> = { ArrowUp: 5, ArrowRight: 5, ArrowDown: -5, ArrowLeft: -5, PageUp: 30, PageDown: -30 }

type ProgressContext = { now: number; quiet: boolean; resources: Record<string, WidgetResource | undefined>; onIntent?: (intent: WidgetIntent) => Promise<void> }

/**
 * A track position, counting on from `at` while it runs. With `times` it shows v2's elapsed and −remaining under the bar;
 * with `seek` a 44-unit band over the bar scrubs it and sends the position on release, which holds until the player
 * reports it. Nothing loaded draws an empty bar and --:--.
 */
/** When the input behind a position was last known to be right, while it is stale or unavailable; otherwise undefined. */
function lastConfirmed(node: Extract<WidgetNode, { type: 'progress' }>, resources: ProgressContext['resources']) {
  const expr = node.at ?? node.value
  const alias = typeof expr === 'object' && expr && 'ref' in expr ? expr.ref.split('.')[0] : undefined
  const resource = alias && Object.hasOwn(resources, alias) ? resources[alias] : undefined
  if (!resource || resource.availability === 'ready' || resource.availability === 'loading') return undefined
  const asOf = Date.parse(resource.asOf ?? String(resource.report?.asOf ?? ''))
  // With no time of its own, a stale position holds where it was reported.
  return Number.isFinite(asOf) ? asOf : -Infinity
}

export function Progress({ node, scope, context, common, redacted }: { node: Extract<WidgetNode, { type: 'progress' }>; scope: Scope; context: ProgressContext; common: Record<string, unknown>; redacted?: boolean }) {
  const value = read(node.value, scope), total = read(node.total, scope)
  const timing = typeof value === 'number' && typeof total === 'number' && total > 0 && value >= 0 ? { value, total } : undefined
  const running = !!timing && (node.running === undefined || conditionMatches([node.running], scope))
  const [tick, setTick] = useState(() => Date.now())
  useEffect(() => {
    if (!running || !node.times) return
    const timer = setInterval(() => setTick(Date.now()), context.quiet ? 5000 : 1000)
    return () => clearInterval(timer)
  }, [running, node.times, context.quiet])
  // A host clock pinned far from real time (previews, baselines) counts from the pinned time instead.
  const now = node.times && Math.abs(tick - context.now) < 120_000 ? tick : context.now
  const at = read(node.at, scope)
  const measured = typeof at === 'string' ? Date.parse(at) : NaN
  // A stale or unavailable player may have stopped long ago: the position counts only to when its report was last
  // confirmed, and a fresh report puts it back on the player's own position (doc 07, HAK-256).
  const confirmed = lastConfirmed(node, context.resources)
  const until = confirmed === undefined ? now : Math.min(now, confirmed)
  const elapsed = running && Number.isFinite(measured) ? Math.max(0, (until - measured) / 1000) : 0
  const reported = timing && Math.min(timing.total, timing.value + elapsed)

  const seek = node.seek
  const resource = seek && context.resources[seek.action.input]
  const seekable = !!timing && !!seek && !!context.onIntent && resource?.availability === 'ready' && resource.actions.includes(seek.action.name)
    && (!seek.when || conditionMatches(seek.when, scope))
  const [dragging, setDragging] = useState<number>()
  const [held, setHeld] = useState<{ at: number; since: number; reported: unknown }>()
  // A released position holds until the player reports a new one, counting on while it plays.
  useEffect(() => { if (held && held.reported !== value) setHeld(undefined) }, [value, held])
  const gesture = useRef<{ id: number; x: number; moved: boolean }>(undefined)
  const send = (seconds: number) => {
    if (!seekable || !seek) return
    const position = Math.round(Math.min(timing!.total, Math.max(0, seconds)))
    setHeld({ at: position, since: now, reported: value })
    void context.onIntent!({ input: seek.action.input, action: seek.action.name, args: { [seek.arg]: position } }).catch(() => setHeld(undefined))
  }
  const current = !timing ? undefined : dragging ?? (held ? Math.min(timing.total, held.at + (running ? Math.max(0, now - held.since) / 1000 : 0)) : reported)
  const fraction = timing && current !== undefined ? current / timing.total : undefined
  const played = current === undefined ? '--:--' : trackTime(current)
  const remaining = timing && current !== undefined ? trackTime(Math.ceil(timing.total - current)) : '--:--'
  const position = (event: PointerEvent<HTMLSpanElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl'
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / (rect.width || 1)))
    return (rtl ? 1 - ratio : ratio) * timing!.total
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = seekSteps[event.key]
    const to = event.key === 'Home' ? 0 : event.key === 'End' ? timing?.total : undefined
    if (step === undefined && to === undefined) return
    event.preventDefault()
    send(to ?? (current ?? 0) + step!)
  }
  const label = node.times || seekable ? 'Playback position' : 'Progress'
  const bar = <div className={redacted ? 'hw-progress hw-redact-block' : 'hw-progress'} {...common} data-seekable={seekable || undefined} data-active={dragging !== undefined || undefined}
    role={seekable ? 'slider' : 'progressbar'} tabIndex={seekable ? 0 : undefined} aria-label={label} onKeyDown={seekable ? onKeyDown : undefined}
    aria-valuemin={seekable ? 0 : undefined} aria-valuemax={seekable ? Math.round(timing!.total) : undefined}
    aria-valuenow={fraction === undefined ? undefined : seekable ? Math.round(current!) : Math.round(100 * fraction)}
    aria-valuetext={node.times && timing ? `${played} elapsed, ${remaining} remaining` : undefined}>
    <span style={{ width: (fraction ?? 0) * 100 + '%' }}/>
    {seekable && <span className="hw-progress-hit"
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return
        gesture.current = { id: event.pointerId, x: event.clientX, moved: false }
        event.currentTarget.setPointerCapture(event.pointerId)
      }}
      onPointerMove={event => {
        const g = gesture.current
        if (!g || g.id !== event.pointerId || (!g.moved && Math.abs(event.clientX - g.x) < 4)) return
        g.moved = true
        setDragging(position(event))
      }}
      onPointerUp={event => {
        const g = gesture.current
        if (!g || g.id !== event.pointerId) return
        gesture.current = undefined
        setDragging(undefined)
        send(position(event))
      }}
      onPointerCancel={() => { gesture.current = undefined; setDragging(undefined) }}/>}
  </div>
  if (!node.times) return bar
  return <div className="hw-progress-group">
    {bar}
    <div className="hw-progress-times" aria-hidden="true">
      <span data-scrubbing={dragging !== undefined || undefined}>{played}</span><span>{timing ? `−${remaining}` : remaining}</span>
    </div>
  </div>
}

/** The artwork's url, read straight from the bound report, so the tile can sample its colour before its scope exists. */
export function artworkUrl(layout: WidgetLayout | undefined, resources: Record<string, WidgetResource | undefined>, resolve?: (source: unknown) => string | undefined) {
  if (!layout?.artwork || (layout.artwork.fill ?? 'tint') !== 'tint') return undefined
  const [alias, ...field] = layout.artwork.image.ref.split('.')
  let source: unknown = resources[alias!]?.availability === 'unavailable' ? undefined : resources[alias!]?.report
  for (const part of field) source = source && typeof source === 'object' ? (source as Record<string, unknown>)[part] : undefined
  return typeof source === 'string' && source ? (resolve ? resolve(source) : source) : undefined
}

/** The image's average colour, once it loads (v2's sampling). */
export const useArtworkColor = useImageColor

/** v2's Media slate, the artwork surface until the artwork's colour is known. */
const slate = '#3f4b58'

/**
 * v2's artwork surface (HAK-312): while the layout's artwork applies, the tile's brand colour from the image's average,
 * darkened and clamped as v2's (a slate until it is known), or the image itself under v2's edge scrim. No image to draw
 * leaves the plain surface. A layout that says when to shade gets `scrim` in place of the edge scrim; on a page
 * showing the wallpaper that shade can stand alone over it.
 */
export function artworkSurface(artwork: WidgetLayout['artwork'], scope: Scope, sampled: string | undefined, resolve?: (source: unknown) => string | undefined, onWallpaper = false):
  { brand?: string; image?: string; scrim?: 'bottom' | 'none' } | undefined {
  if (!artwork || (artwork.when && !conditionMatches(artwork.when, scope))) return undefined
  if (artwork.fill === 'image') {
    const source = read(artwork.image, scope)
    const url = typeof source === 'string' && source ? (resolve ? resolve(source) : source) : undefined
    const scrim = artwork.scrim && (conditionMatches(artwork.scrim, scope) ? 'bottom' as const : 'none' as const)
    return url ? { image: url, ...(scrim ? { scrim } : {}) } : onWallpaper && scrim === 'bottom' ? { scrim } : undefined
  }
  return { brand: clampBackground(sampled ? artworkTone(sampled) : slate) }
}
