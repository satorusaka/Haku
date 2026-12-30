import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { WidgetNode } from '@haku/contracts/widgets'
import { useMotionHost } from './motion.tsx'
import { read, type Scope } from './model.ts'

/** Whether a range is a tile-sized slider with its level showing: `meter` hides it (HAK-354). */
export const drawsLevel = (node: WidgetNode, scope: Scope) =>
  node.type === 'range' && node.track === undefined && !(node.meter !== undefined && read(node.meter,scope) === false)

/** A tick keeps shrinking this long after the level passes it, and the ones passed before it are this much further along. */
const settle = 260, stagger = 28

/** Ticks for a ruler this many units long: about 7 apart, 5 on a short one, with one in the middle and at each quarter. */
const tickCount = (length: number) => Math.max(8, Math.round(length / (length < 110 ? 5 : 7) / 4) * 4)

/**
 * The level of a tile-sized slider (HAK-832; level.css): a ruler whose tick at the level stands tall, and a raised, lit
 * piece up to it. The first and last tick are only for the lowest and highest level, where the piece clears or fills the
 * tile. The piece covers the words, so they are drawn again on it in its own ink, cut at its edge. A colour scale
 * has a dot in the level's own colour, `mark`, in place of the tall tick and the piece; it grows while the level is dragged.
 */
export function Level({ at, vertical, raised, mark, children }: { at?: number; vertical: boolean; raised: boolean; mark?: string; children: ReactNode }) {
  const { level } = useMotionHost()
  const ruler = useRef<HTMLSpanElement>(null)
  const last = useRef<number | undefined>(undefined)
  const [count,setCount] = useState(24)
  useLayoutEffect(() => {
    const el = ruler.current
    if (!el) return
    const measure = () => {
      const length = vertical ? el.clientHeight : el.clientWidth
      if (length) setCount(tickCount(length / (parseFloat(getComputedStyle(el).getPropertyValue('--hw-unit')) || 1)))
    }
    measure()
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : undefined
    observer?.observe(el)
    return () => observer?.disconnect()
  },[vertical])
  const index = at === undefined ? undefined : at <= 0 ? 0 : at >= 1 ? count : Math.min(count-1,Math.max(1,Math.round(at*count)))
  // The ticks the level passes settle behind it, as on the iOS photo editor's dial. Several passed within one frame were
  // left at different moments, so they start at different heights; those left longest ago have settled already.
  useLayoutEffect(() => {
    const from = last.current
    last.current = index
    if (from === undefined || index === undefined || from === index || level !== 'full') return
    const step = from < index ? 1 : -1
    const passed = Math.min(Math.abs(index-from), Math.ceil(settle/stagger))
    for (let distance = 1; distance <= passed; distance++) {
      const animation = ruler.current?.children[index-step*distance]?.animate?.(
        [{ transform:'scale(var(--hw-tick-wide),var(--hw-tick-tall))', opacity:1, offset:0 }], { duration:settle, easing:'cubic-bezier(.3,.1,.5,1)' })
      if (animation) animation.currentTime = (distance-1)*stagger
    }
  },[index,level])
  return <div className="hw-level" aria-hidden="true" data-end={index === 0 ? 'min' : index === count ? 'max' : undefined}
    style={{ '--hw-level-at':(index ?? 0)/count } as CSSProperties}>
    {raised && <><span className="hw-level-fill" /><div className="hw-level-copy">{children}</div></>}
    <span className="hw-ticks" ref={ruler}>{Array.from({ length:count+1 },(_,i) =>
      <i key={i} data-now={i === index || undefined} data-past={index !== undefined && i < index || undefined}
        data-major={i % (count/2) === 0 || undefined} style={{ '--hw-tick-at':i/count } as CSSProperties} />)}</span>
    {mark && index !== undefined && <span className="hw-level-mark" style={{ background:mark }} />}
  </div>
}
