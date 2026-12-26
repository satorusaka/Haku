// A fitted list that scrolls (HAK-347): rows that don't fit loop as the marquee does, vertically. Pinned rows stay under
// any leading block; the rest pause at the top, scroll up past the last row and a gap until the first row is back in
// place, then pause again, in the tile's shared marquee cycle. A row that becomes pinned, or stops being, shows
// at once. Nothing inside it marquees. FittedList hands over here only at full motion; reduced motion and Low power fit
// rows and say "N more" as before.
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { conditionMatches, type WidgetNode } from '@haku/contracts/widgets'
import { read, type Scope } from './model.ts'
import { listGap, listPause, listSpeed, marqueeFade, marqueeKeyframes, marqueeTravelTime } from './marquee-math.ts'
import { heldRows, pinsOf } from './held-rows.ts'
import { MarqueeGroup, useMarqueeGroup } from './media.tsx'
import { HeldTitles, useStill } from './still.tsx'
import { layoutRect, screenScale } from './measure.ts'

// How long a list's size must hold before it's measured again: longer than a value's roll (--hw-dur-base, 220 ms).
const listSettle = 400

type ListNode = Extract<WidgetNode, { type: 'fitList' }>
type Row = { row: Scope; key?: unknown; heading?: boolean }
type Props = {
  node: ListNode
  rows: Row[]
  path: string
  leading?: ReactNode
  empty?: ReactNode
  entry: (row: Row, index: number) => ReactNode
}

export function ScrollingList({ node, rows, path, leading, empty, entry }: Props) {
  const viewport = useRef<HTMLDivElement>(null)
  const edge = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLDivElement>(null)
  const first = useRef<HTMLDivElement>(null)
  const shared = useMarqueeGroup()
  const [own] = useState(() => new MarqueeGroup())
  const group = shared ?? own
  const [token] = useState(() => ({}))
  // A still preview holds the list at its top, faded where it goes on.
  const stands = useStill()
  // The trip in px (the unpinned rows and the gap) and the tile unit, or no trip while every row fits.
  const [trip, setTrip] = useState<{ travel: number; unit: number }>()
  const pins = {
    pinned: ({ row }: Row) => !!node.pin && conditionMatches(node.pin, row),
    ...(node.key ? { key: ({ row }: Row) => read(node.key, row) } : {}),
  }
  // New rows (a re-sort, a service added or gone) wait for the pause at the top while the list moves, so text never
  // swaps under a moving row and the loop's seam stays where it was measured. Countdowns stay right meanwhile: they
  // count from instants on the host clock. Pinned rows stand still, so what they say is never held back, and a change in
  // which rows are pinned, such as a service that just went down, shows at once and starts the loop from the top.
  const fresh = rows.slice(0, node.limit)
  const signature = JSON.stringify(fresh.map(({ row }) => row.$item ?? null))
  const [held, setHeld] = useState({ rows: fresh, signature })
  const { rows: standing, now } = heldRows(held.rows, fresh, pins)
  useEffect(() => {
    if (held.signature === signature) return
    const next = { rows: fresh, signature }
    let waiting: ReturnType<typeof setTimeout> | undefined
    const take = () => {
      clearTimeout(waiting)
      const wait = trip && !now ? group.untilPause() : 0
      if (wait > 0) waiting = setTimeout(take, wait); else setHeld(next)
    }
    // A cycle that starts over, or stops because the page has gone, puts the list at the top early.
    const stop = group.subscribe(take)
    take()
    return () => { stop(); clearTimeout(waiting) }
  }, [signature, held.signature, now, trip, group])
  const shown = held.signature === signature ? fresh : standing
  const pinned = shown.filter(pins.pinned).length
  const drawnPins = pinsOf(shown, pins)
  const pending = useRef<ReturnType<typeof setTimeout>>(undefined)
  useLayoutEffect(() => {
    const clip = viewport.current, copy = first.current
    if (!clip || !copy) return
    const read = () => {
      const unit = parseFloat(getComputedStyle(clip).getPropertyValue('--u')) || 1
      const scale = screenScale(clip)
      const height = layoutRect(copy, scale).height - (parseFloat(getComputedStyle(copy).paddingBlockEnd) || 0)
      return height - layoutRect(clip, scale).height > 0.5 ? { travel: Math.round((height + listGap * unit) * 100) / 100, unit } : undefined
    }
    // Sizes are read when they're applied, not when they change: a value rolling to its next digit, or anything else
    // that moves a row for a moment, has settled by then, so a passing change never restarts the cycle. New rows
    // mid-scroll also wait for the cycle to come round to the top, so the list never jumps while it moves.
    const apply = (now = false) => {
      const next = read()
      const wait = now ? 0 : group.untilPause()
      if (wait > 0) { pending.current = setTimeout(apply, wait); return }
      setTrip(was => was?.travel === next?.travel && was?.unit === next?.unit ? was : next)
    }
    const measure = () => {
      clearTimeout(pending.current)
      pending.current = setTimeout(apply, listSettle)
    }
    apply(true)
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(measure)
    observer.observe(clip)
    observer.observe(copy)
    return () => { observer.disconnect(); clearTimeout(pending.current) }
  }, [group, drawnPins])
  useEffect(() => {
    const fading = edge.current, line = track.current
    if (stands || !trip || !fading || !line || typeof line.animate !== 'function') return
    const time = marqueeTravelTime(trip.travel, trip.unit, listSpeed)
    let running: Animation[] = []
    const start = () => {
      for (const animation of running) animation.cancel()
      running = []
      if (group.cycle <= 0) return
      const frames = marqueeKeyframes(trip.travel, time, group.cycle, marqueeFade * trip.unit, { axis: 'y', pause: group.pause })
      const timing = { duration: group.cycle * 1000, iterations: Infinity }
      running = [line.animate(frames.track, timing), fading.animate(frames.edge, timing)]
      for (const animation of running) animation.startTime = group.origin
    }
    const stop = group.subscribe(start)
    group.set(token, { time, pause: listPause })
    start()
    return () => { stop(); group.set(token); for (const animation of running) animation.cancel() }
  }, [stands, trip, group, token])
  const moving = !!trip && !stands
  const style = trip ? { '--hw-list-fade': `${marqueeFade * trip.unit}px`, '--hw-list-gap': `${listGap * trip.unit}px` } as CSSProperties : undefined
  return <HeldTitles>
    <div className="hw-list" data-path={path} data-scroll={moving ? 'moving' : trip ? 'held' : 'still'} data-total={rows.length} data-visible={shown.length}
      data-list-leading={!!node.leading}>
      {leading}
      {empty ?? <>
        {shown.slice(0, pinned).map((row, index) => <div className="hw-entry" key={index} data-pinned-end={!!trip && index === pinned - 1 || undefined}>{entry(row, index)}</div>)}
        <div className="hw-list-scroll" ref={viewport} style={style}>
          <div className="hw-list-edge" ref={edge}><div className="hw-list-track" ref={track}>
            <div className="hw-list-copy" ref={first}>
              {shown.slice(pinned).map((row, index) => <div className="hw-entry" key={index}>{entry(row, pinned + index)}</div>)}
            </div>
            {moving && <div className="hw-list-copy" aria-hidden="true">
              {shown.slice(pinned).map((row, index) => <div className="hw-entry" key={index}>{entry(row, pinned + index)}</div>)}
            </div>}
          </div></div>
        </div>
      </>}
    </div>
  </HeldTitles>
}
