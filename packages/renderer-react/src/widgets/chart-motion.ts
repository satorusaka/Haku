import { useEffect, useReducer, useRef, type CSSProperties } from 'react'
import { rescale, type ChartShape, type ChartView } from './chart-geometry.ts'
import { motionBudget, motionQuietGap, useMotionHost } from './motion.tsx'
import { moveDuration, revealDuration } from './motion-tokens.ts'

/**
 * Chart motion (doc 28, HAK-254). Charts move only to make an update legible:
 *  - a bar whose value changed grows or shrinks from its baseline with scaleY; a new current bar grows from the baseline;
 *  - a line or area whose path changed keeps the new path at full opacity, and the old one fades out beneath it.
 *    Paths never morph: a morph between two series implies readings that were never reported. When the axes moved
 *    (a fitted y range or a sliding time window), the line moves with them instead: both paths are the same readings
 *    under an affine change of scale, so they travel together and only the old tail fades;
 *  - with `reveal`, lines and areas sweep in from the left once when the chart first appears, never on data updates.
 *    The renderer holds the shapes back until the chart has its readings and is on screen.
 *    One sweep clips every series, so they all reach a moment in time together.
 * Reduced motion turns growth into fades: a bar that grew fades its new height in over the old one, which stays until
 * it is covered, and a bar that shrank fades its old height out from under the new one. Low power snaps. Updates within `motionQuietGap` of the last one
 * snap, so a fast-updating chart stays still. A chart in motion holds one slot of the tile's budget.
 */

export const chartReveal = revealDuration

/** How each drawn shape should move this render. A ghost is the previous path or bar, drawn beneath the new one. */
export type ShapeMotion = { className?: string; style?: CSSProperties; ghost?: string; ghostBar?: { y: number; height: number }
  ghostClassName?: string; ghostStyle?: CSSProperties }
/** `sweep` marks a full-motion reveal, which clips the paths with one widening rect. `texts` flags legend and summary
 * text that changed in this update, so it can fade in. */
export type ChartMotion = { shapes: ShapeMotion[]; revealing: boolean; sweep: boolean; texts: Set<string> }

const pathKey = (shape: Extract<ChartShape, { kind: 'path' }>, nth: number) => `p${shape.mark}${shape.fill ? 'a' : 'l'}${nth}`
const barKey = (shape: Extract<ChartShape, { kind: 'rect' }>) => `r${shape.mark}:${Math.round(shape.x + shape.width)}`
type Seen = { paths: Map<string, string>; bars: Map<string, { y: number; height: number }>; texts: Map<string, string>; view?: ChartView }

function seen(shapes: ChartShape[], texts: Record<string, string>, view?: ChartView): Seen {
  const paths = new Map<string, string>(), bars = new Map<string, { y: number; height: number }>(), counts = new Map<string, number>()
  for (const shape of shapes) {
    if (shape.kind === 'path') {
      const base = `p${shape.mark}${shape.fill ? 'a' : 'l'}`
      const nth = counts.get(base) ?? 0
      counts.set(base, nth + 1)
      paths.set(pathKey(shape, nth), shape.d)
    } else if (shape.kind === 'rect') bars.set(barKey(shape), { y: shape.y, height: shape.height })
  }
  return { paths, bars, texts: new Map(Object.entries(texts)), view }
}


/** `frame` names the plot size: a chart that was resized, not updated, redraws without motion. */
export function useChartMotion(shapes: ChartShape[] | undefined, texts: Record<string, string>, frame: string, reveal: boolean | undefined, view?: ChartView): ChartMotion {
  const { level, active } = useMotionHost()
  const last = useRef<Seen | undefined>(undefined)
  const lastFrame = useRef(frame)
  const plan = useRef<{ id: number; motion: ChartMotion } | undefined>(undefined)
  const changedAt = useRef(-Infinity)
  const revealed = useRef(false)
  const counted = useRef(false)
  const ids = useRef(0)
  const [, rerender] = useReducer((n: number) => n + 1, 0)
  const release = () => { if (counted.current) { counted.current = false; active.count = Math.max(0, active.count - 1) } }
  const none: ChartMotion = { shapes: [], revealing: false, sweep: false, texts: new Set() }
  const now = shapes ? seen(shapes, texts, view) : undefined
  const resized = lastFrame.current !== frame
  lastFrame.current = frame
  const revealing = plan.current?.motion.revealing === true
  if (resized && last.current && !revealing) { release(); plan.current = undefined; last.current = now }
  const previous = last.current
  const signature = (s: Seen) => JSON.stringify([[...s.paths], [...s.bars], [...s.texts]])
  // A reveal plays through the relayouts that follow first appearance (fonts loading, the box settling).
  if (revealing && now) last.current = now
  else if (shapes && now && (!previous || signature(previous) !== signature(now))) {
    const at = performance.now()
    const quiet = at - changedAt.current >= motionQuietGap
    changedAt.current = at
    release()
    plan.current = undefined
    const first = !previous
    const wantsReveal = first && reveal === true && !revealed.current
    if (first) revealed.current = true
    const room = active.count < motionBudget
    if (level !== 'off' && room && (wantsReveal || (!first && quiet))) {
      const motion: ChartMotion = { shapes: [], revealing: wantsReveal, sweep: wantsReveal && level === 'full', texts: new Set() }
      const counts = new Map<string, number>()
      let moving = false
      shapes.forEach((shape, i) => {
        if (shape.kind === 'path') {
          const base = `p${shape.mark}${shape.fill ? 'a' : 'l'}`
          const nth = counts.get(base) ?? 0
          counts.set(base, nth + 1)
          if (wantsReveal) {
            // Full motion sweeps every path in with one clip; reduced motion fades them in.
            if (level !== 'full') motion.shapes[i] = { className: 'hw-chart-appear' }
            moving = true
            return
          }
          const old = previous?.paths.get(pathKey(shape, nth))
          if (old !== undefined && old !== shape.d) {
            // Moving is movement, so only full motion does it. An area's closing edge sits on the plot floor, which a
            // change of scale would lift, so areas keep the plain fade-out.
            const move = level === 'full' && !shape.fill && view ? rescale(previous?.view, view) : undefined
            motion.shapes[i] = move
              ? { className: 'hw-chart-rescale', style: { '--hw-rescale-from': move.from } as CSSProperties,
                  ghost: old, ghostClassName: 'hw-chart-rescale-out', ghostStyle: { '--hw-rescale-to': move.to } as CSSProperties }
              : { ghost: old }
            moving = true
          }
        } else if (shape.kind === 'rect' && !wantsReveal && previous) {
          const old = previous.bars.get(barKey(shape))
          const from = old ? (shape.height > 0 ? old.height / shape.height : 1) : shape.current ? 0 : 1
          if (from === 1 || !Number.isFinite(from)) return
          // The edge that stayed put is the baseline: a bar that grew upward keeps its bottom.
          const bottom = old ? Math.abs((old.y + old.height) - (shape.y + shape.height)) <= Math.abs(old.y - shape.y) : true
          if (level === 'full') motion.shapes[i] = { className: 'hw-chart-grow', style: { '--hw-grow-from': Math.min(4, from), transformOrigin: bottom ? 'center bottom' : 'center top' } as CSSProperties }
          else if (!old) motion.shapes[i] = { className: 'hw-chart-appear' }
          else {
            // Reduced motion never dims the part of the bar that stayed: a grown bar fades in over its old height, which
            // holds beneath until covered; a shrunk bar stays solid while the old height fades out beneath it.
            const covers = shape.y <= old.y + 0.5 && shape.y + shape.height >= old.y + old.height - 0.5
            const within = shape.y >= old.y - 0.5 && shape.y + shape.height <= old.y + old.height + 0.5
            motion.shapes[i] = covers ? { className: 'hw-chart-appear', ghostBar: old, ghostClassName: 'hw-chart-hold' }
              : { className: within ? undefined : 'hw-chart-appear', ghostBar: old, ghostClassName: 'hw-chart-out' }
          }
          moving = true
        }
      })
      if (!first && previous) for (const [key, text] of now.texts) {
        if (previous.texts.has(key) && previous.texts.get(key) !== text) { motion.texts.add(key); moving = true }
      }
      if (moving) {
        counted.current = true
        active.count++
        plan.current = { id: ++ids.current, motion }
      }
    }
    last.current = now
  }
  const id = plan.current?.id
  useEffect(() => {
    if (id === undefined) return
    // Ghosts and classes come off once the longest animation is done; a hidden tile gets there on the same timer.
    const timer = setTimeout(() => { if (plan.current?.id === id) { plan.current = undefined; release(); rerender() } },
      (plan.current?.motion.revealing ? chartReveal : moveDuration) + 60)
    return () => clearTimeout(timer)
  }, [id])
  useEffect(() => release, [active])
  return plan.current?.motion ?? none
}
