import { createContext, useCallback, useContext, useEffect, useReducer, useRef, type ReactNode } from 'react'
import type { V3MotionLevel } from './model.ts'

/**
 * Catalogue motion for changed values, icons and text (doc 28, HAK-252). Motion only bridges a change: the first render
 * and every render without a change are plain, so pinned previews and visual baselines stay deterministic. Timing comes
 * from the host tokens in style.css; `data-motion` on the article swaps movement for opacity (reduced) or zeroes it (off).
 */

/** True inside a control whose numbers are gliding (control-glide.ts): its digits count instead of rolling. */
export const CountingContext = createContext(false)

/** At most this many elements animate at once in one tile; past it changes snap (doc 28 budget). */
export const motionBudget = 24

/**
 * One animation frame request per tile. Every mark that wants the next frame adds itself and is called once, so all of
 * a tile's glides render in one React pass per frame instead of one each.
 */
export class FrameClock {
  private waiting = new Set<() => void>()
  private id: number | undefined
  next(callback: () => void) {
    this.waiting.add(callback)
    this.id ??= requestAnimationFrame(() => {
      this.id = undefined
      const due = [...this.waiting]
      this.waiting.clear()
      for (const call of due) call()
    })
    return () => { this.waiting.delete(callback) }
  }
}

export type MotionHost = { level: V3MotionLevel; active: { count: number }; clock: FrameClock }
const MotionContext = createContext<MotionHost>({ level: 'off', active: { count: 0 }, clock: new FrameClock() })
export const MotionProvider = MotionContext.Provider
/** The tile's motion level and shared budget, for motion that lives outside this module (scene glides). */
export const useMotionHost = () => useContext(MotionContext)
/**
 * True once the tile has drawn its layout: a glyph button that appears after that (play becoming pause, shuffle turning
 * on) springs in, while the ones drawn with the tile don't.
 */
export const AppearContext = createContext<{ current: boolean }>({ current: false })

/**
 * A change that follows the previous one on the same node within this many milliseconds snaps. Content that changes
 * about once a second or faster (a running counter, a live sensor) would otherwise move all the time, and a change
 * that lands mid-animation would restart it from the old glyph.
 */
export const motionQuietGap = 1500

let changeIds = 0
type Change<T> = { id: number; previous: T }

/**
 * Remember the last committed value and report a change while it plays. A change starts only at full or reduced motion,
 * within the tile's budget, and when the node has been still for `motionQuietGap`; it ends when its animation does.
 * A change that arrives while another plays ends it and snaps, so nothing restarts from the old glyph.
 */
function useChange<T>(value: T, same: (a: T, b: T) => boolean = Object.is): [Change<T> | undefined, () => void] {
  const { level, active } = useContext(MotionContext)
  const last = useRef(value)
  const changedAt = useRef(-Infinity)
  const change = useRef<Change<T> | undefined>(undefined)
  // Whether this node holds one of the tile's budget slots. Released exactly once: on finish, on a newer change, or on unmount.
  const counted = useRef(false)
  const [, rerender] = useReducer((n: number) => n + 1, 0)
  const release = () => {
    if (!counted.current) return
    counted.current = false
    active.count = Math.max(0, active.count - 1)
  }
  if (!same(last.current, value)) {
    const now = performance.now()
    const settled = now - changedAt.current >= motionQuietGap
    changedAt.current = now
    release()
    if (level !== 'off' && settled && active.count < motionBudget) {
      active.count++
      counted.current = true
      change.current = { id: ++changeIds, previous: last.current }
    } else {
      change.current = undefined
    }
    last.current = value
  }
  const id = change.current?.id
  const finish = useCallback(() => {
    if (change.current === undefined || change.current.id !== id) return
    change.current = undefined
    release()
    rerender()
  }, [active, id]) // release reads only refs and the stable `active` object
  // A hidden element never reports animationend: end the change anyway so the budget cannot leak.
  useEffect(() => {
    if (id === undefined) return
    const timer = setTimeout(finish, 1000)
    return () => clearTimeout(timer)
  }, [id, finish])
  // A node removed mid-change gives its slot back; its timer above is cleared with it.
  useEffect(() => release, [active])
  return [change.current, finish]
}

/**
 * A formatted value whose changed characters roll: in from below and out through the top when the number rises,
 * the other way when it falls. Characters are compared from the right so units and decimals stay aligned.
 * While it rolls, the new text is laid out whole and unseen (CSS draws it from data-text) and the rolling parts sit on
 * top without width of their own. Splitting the run into boxes would round each box to the layout unit, which moved
 * the width by up to 1/64 px even with tabular figures.
 */
export function RollingText({ text, numeric }: { text: string; numeric?: number }) {
  const [change, finish] = useChange<{ text: string; numeric?: number }>({ text, numeric }, (a, b) => a.text === b.text)
  // A gliding control's reading counts frame by frame (HAK-350): rolling each step would stutter.
  const counting = useContext(CountingContext)
  if (!change || counting) return <>{text}</>
  const previous = change.previous
  const rising = numeric !== undefined && previous.numeric !== undefined ? numeric >= previous.numeric : true
  const width = Math.max(text.length, previous.text.length)
  const next = text.padStart(width, '\u0000'), old = previous.text.padStart(width, '\u0000')
  const parts: ReactNode[] = []
  let run = ''
  const flush = () => { if (run) { parts.push(run); run = '' } }
  for (let i = 0; i < width; i++) {
    const a = old[i]!, b = next[i]!
    if (b === '\u0000') continue
    if (a === b) { run += b; continue }
    flush()
    parts.push(<span key={`${change.id}-${i}`} className="hv3-roll" data-direction={rising ? 'up' : 'down'}>
      <span className="hv3-roll-in" onAnimationEnd={finish}>{b}</span>
      {/* The outgoing character is drawn by CSS from data-char, so text content and tests only ever read the new value. */}
      {a !== '\u0000' && <span className="hv3-roll-out" data-char={a} aria-hidden/>}
    </span>)
  }
  flush()
  return <span className="hv3-rolling" data-text={text}><span className="hv3-rolling-layer">{parts}</span></span>
}

/** Text that fades in when it changes. The old text leaves at once, so a different length never overlaps. */
export function FadingText({ text, children }: { text: string; children: (fade: { className?: string; onAnimationEnd?: () => void }) => ReactNode }) {
  const [change, finish] = useChange(text)
  return <>{children(change ? { className: 'hv3-fade-in', onAnimationEnd: finish } : {})}</>
}

/**
 * An icon that swaps: the old one shrinks and fades while the new one grows in, in the same box. The wrapper stays the
 * same element before, during and after a swap and carries the node's attributes (`data-path`, `data-priority`), so
 * fitting sees one element per icon and a decision such as `data-fit-removed` outlives the swap.
 */
export function SwappingIcon({ identity, attributes, children }: { identity: string; attributes: Record<string, unknown>; children: (icon: string) => ReactNode }) {
  const [change, finish] = useChange(identity)
  return <span className="hv3-swap" {...attributes}>
    {change ? <>
      <span className="hv3-swap-in" key={change.id} onAnimationEnd={finish}>{children(identity)}</span>
      <span className="hv3-swap-out" aria-hidden>{children(change.previous)}</span>
    </> : children(identity)}
  </span>
}
