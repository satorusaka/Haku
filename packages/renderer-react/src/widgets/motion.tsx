import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useReducer, useRef, type ReactNode } from 'react'
import { restColumns, rollFrames, rolling, rollTo, type RollColumn } from './digit-roll.ts'
import type { WidgetMotionLevel } from './model.ts'
import { useStill } from './still.tsx'
import { baseDuration, easeOutCurve, quickDuration } from './motion-tokens.ts'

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

export type MotionHost = { level: WidgetMotionLevel; active: { count: number }; clock: FrameClock }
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
 * A change to text, an icon or a chart that follows the previous one on the same node within this many milliseconds
 * snaps: a change that lands mid-animation would restart it from the old glyph. Numbers and scene marks have no such
 * gap (HAK-702), because they carry on from where they are.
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

type Roll = { level: WidgetMotionLevel; columns: RollColumn[] }

/**
 * A formatted value whose changed characters roll: in from below and out through the top when the number rises,
 * the other way when it falls. Characters are compared from the right so units and decimals stay aligned. A change
 * mid-roll carries on from where each character is, past the values between, to the last one (HAK-702), so quick taps
 * and live readings flip through. Reduced motion only fades, and there a change on the heels of another snaps.
 * While it rolls, the new text is laid out whole and unseen (CSS draws it from data-text) and the rolling parts sit on
 * top without width of their own. Splitting the run into boxes would round each box to the layout unit, which moved
 * the width by up to 1/64 px even with tabular figures.
 */
export function RollingText({ text, numeric }: { text: string; numeric?: number }) {
  const { level, active } = useContext(MotionContext)
  // A gliding control's reading counts frame by frame (HAK-350): rolling each step would stutter.
  const counting = useContext(CountingContext)
  const still = useStill()
  const layer = useRef<HTMLSpanElement>(null)
  const last = useRef({ text, numeric, at: -Infinity })
  const roll = useRef<Roll | undefined>(undefined)
  const playing = useRef<Animation[]>([])
  // Whether this number holds one of the tile's budget slots: from its first roll until it rests.
  const counted = useRef(false)
  const [, rerender] = useReducer((n: number) => n + 1, 0)
  const rest = useCallback(() => {
    roll.current = undefined
    if (counted.current) { counted.current = false; active.count = Math.max(0, active.count - 1) }
  }, [active])
  if (last.current.text !== text) {
    const previous = last.current, now = performance.now()
    last.current = { text, numeric, at: now }
    const allowed = !counting && !still && (level === 'full' || (level === 'reduced' && now - previous.at >= motionQuietGap))
    if (allowed && (counted.current || active.count < motionBudget)) {
      const rising = numeric !== undefined && previous.numeric !== undefined ? numeric >= previous.numeric : true
      const progress = playing.current[0]?.effect?.getComputedTiming().progress ?? (roll.current ? 0 : 1)
      const columns = rollTo(roll.current?.columns ?? restColumns(previous.text), text, rising, progress)
      // Dropping a leading digit moves nothing.
      if (columns.some(rolling)) {
        if (!counted.current) { counted.current = true; active.count++ }
        roll.current = { level, columns }
      } else rest()
    } else rest()
  }
  // Low power, reduced motion, a control's glide or a preview going still mid-roll lands the number at once.
  if (roll.current && (counting || still || roll.current.level !== level)) rest()
  const current = roll.current
  useLayoutEffect(() => {
    if (!current) return
    const finish = () => { if (roll.current === current) { rest(); rerender() } }
    const options = { duration: current.level === 'full' ? baseDuration : quickDuration, easing: `cubic-bezier(${easeOutCurve.join()})`, fill: 'both' as const }
    const started = Array.from(layer.current?.querySelectorAll<HTMLElement>('[data-place]') ?? []).flatMap(element => {
      const column = current.columns[Number(element.parentElement!.dataset.column)]!
      return element.animate ? [element.animate(rollFrames(column, Number(element.dataset.place), current.level === 'full'), { ...options, id: element.className })] : []
    })
    playing.current = started
    if (started[0]) started[0].onfinish = finish
    // A hidden or paused element never finishes: end the roll anyway so the budget cannot leak.
    const timer = setTimeout(finish, 1000)
    return () => {
      clearTimeout(timer)
      playing.current = []
      for (const animation of started) { animation.onfinish = null; animation.cancel() }
    }
  }, [current, rest])
  // A number removed mid-roll gives its slot back.
  useEffect(() => rest, [rest])
  if (!current) return <>{text}</>
  const parts: ReactNode[] = []
  let run = ''
  const flush = () => { if (run) { parts.push(run); run = '' } }
  for (let index = current.columns.length - 1; index >= 0; index--) {
    const column = current.columns[index]!, char = column.strip.get(column.to)!
    if (!rolling(column)) { run += char; continue }
    flush()
    parts.push(<span key={index} className="hw-roll" data-column={index}>
      <span className="hw-roll-in" data-place={column.to}>{char}</span>
      {/* The characters it leaves and passes are drawn by CSS from data-char, so text content and tests only ever read the new value. */}
      {[...column.strip].map(([place, passed]) => place !== column.to && passed &&
        <span key={place} className="hw-roll-out" data-place={place} data-char={passed} aria-hidden/>)}
    </span>)
  }
  flush()
  return <span className="hw-rolling" data-text={text}><span ref={layer} className="hw-rolling-layer">{parts}</span></span>
}

/** Text that fades in when it changes. The old text leaves at once, so a different length never overlaps. */
export function FadingText({ text, children }: { text: string; children: (fade: { className?: string; onAnimationEnd?: () => void }) => ReactNode }) {
  const [change, finish] = useChange(text)
  return <>{children(change ? { className: 'hw-fade-in', onAnimationEnd: finish } : {})}</>
}

/**
 * An icon that swaps: the old one shrinks and fades while the new one grows in, in the same box. The wrapper stays the
 * same element before, during and after a swap and carries the node's attributes (`data-path`, `data-priority`), so
 * fitting sees one element per icon and a decision such as `data-fit-removed` outlives the swap.
 */
export function SwappingIcon({ identity, attributes, children }: { identity: string; attributes: Record<string, unknown>; children: (icon: string) => ReactNode }) {
  const [change, finish] = useChange(identity)
  return <span className="hw-swap" {...attributes}>
    {change ? <>
      <span className="hw-swap-in" key={change.id} onAnimationEnd={finish}>{children(identity)}</span>
      <span className="hw-swap-out" aria-hidden>{children(change.previous)}</span>
    </> : children(identity)}
  </span>
}
