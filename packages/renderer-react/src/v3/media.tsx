// Media's pieces on v3 (HAK-312), drawn as v2's: a title that slides when it is too long, the track position with its
// times and a scrub, and the tile painted from the album artwork.
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { conditionMatches, type V3Layout, type V3Node } from '@haku/contracts/v3'
import { artworkTone, clampBackground } from '../v2/style.ts'
import { useImageColor } from '../v2/widget.tsx'
import { read, type Scope, type V3Intent, type V3Resource } from './model.ts'

/** One line that slides to its end and back while it is too long for its box (v2's marquee). */
export function Marquee({ text }: { text: string }) {
  const viewport = useRef<HTMLSpanElement>(null)
  const content = useRef<HTMLSpanElement>(null)
  const [overflow, setOverflow] = useState(0)
  useEffect(() => {
    const clip = viewport.current, line = content.current
    if (!clip || !line) return
    const measure = () => setOverflow(Math.max(0, Math.ceil(line.getBoundingClientRect().width - clip.clientWidth)))
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(clip)
    observer.observe(line)
    return () => observer.disconnect()
  }, [text])
  return <span className="hv3-marquee" ref={viewport} data-sliding={overflow > 0 || undefined}
    style={{ '--hv3-marquee-distance': `${overflow}px`, '--hv3-marquee-time': `${Math.max(5, overflow / 16)}s` } as CSSProperties}>
    <span ref={content}>{text}</span>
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

type ProgressContext = { now: number; quiet: boolean; resources: Record<string, V3Resource | undefined>; onIntent?: (intent: V3Intent) => Promise<void> }

/**
 * A track position, counting on from `at` while it runs. With `times` it shows v2's elapsed and −remaining under the bar;
 * with `seek` a 44-unit band over the bar scrubs it and sends the position on release, which holds until the player
 * reports it. Nothing loaded draws an empty bar and --:--.
 */
export function Progress({ node, scope, context, common, redacted }: { node: Extract<V3Node, { type: 'progress' }>; scope: Scope; context: ProgressContext; common: Record<string, unknown>; redacted?: boolean }) {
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
  const elapsed = running && Number.isFinite(measured) ? Math.max(0, (now - measured) / 1000) : 0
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
  const bar = <div className={redacted ? 'hv3-progress hv3-redact-block' : 'hv3-progress'} {...common} data-seekable={seekable || undefined} data-active={dragging !== undefined || undefined}
    role={seekable ? 'slider' : 'progressbar'} tabIndex={seekable ? 0 : undefined} aria-label={label} onKeyDown={seekable ? onKeyDown : undefined}
    aria-valuemin={seekable ? 0 : undefined} aria-valuemax={seekable ? Math.round(timing!.total) : undefined}
    aria-valuenow={fraction === undefined ? undefined : seekable ? Math.round(current!) : Math.round(100 * fraction)}
    aria-valuetext={node.times && timing ? `${played} elapsed, ${remaining} remaining` : undefined}>
    <span style={{ width: (fraction ?? 0) * 100 + '%' }}/>
    {seekable && <span className="hv3-progress-hit"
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
  return <div className="hv3-progress-group">
    {bar}
    <div className="hv3-progress-times" aria-hidden="true">
      <span data-scrubbing={dragging !== undefined || undefined}>{played}</span><span>{timing ? `−${remaining}` : remaining}</span>
    </div>
  </div>
}

/** The artwork's url, read straight from the bound report, so the tile can sample its colour before its scope exists. */
export function artworkUrl(layout: V3Layout | undefined, resources: Record<string, V3Resource | undefined>, resolve?: (source: unknown) => string | undefined) {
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
 * leaves the plain surface.
 */
export function artworkSurface(artwork: V3Layout['artwork'], scope: Scope, sampled: string | undefined, resolve?: (source: unknown) => string | undefined) {
  if (!artwork || (artwork.when && !conditionMatches(artwork.when, scope))) return undefined
  if (artwork.fill === 'image') {
    const source = read(artwork.image, scope)
    const url = typeof source === 'string' && source ? (resolve ? resolve(source) : source) : undefined
    return url ? { image: url } : undefined
  }
  return { brand: clampBackground(sampled ? artworkTone(sampled) : slate) }
}
