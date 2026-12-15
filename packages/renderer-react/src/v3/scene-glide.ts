import { useEffect, useLayoutEffect, useReducer, useRef } from 'react'
import { motionBudget, useMotionHost } from './motion.tsx'
import type { SceneResolver } from './scene-geometry.ts'
import { fixed, glideDuration, glideTarget, glideValue, type Glide } from './glide-math.ts'

/**
 * Scene `move` (doc 28, HAK-253). A gliding mark interpolates the numbers it reads, not its drawn output: a ring whose
 * sweep is `mul(value, 3.6)` glides along the arc, and a group rotated by a value turns instead of shearing through a
 * matrix blend. Each changed number eases from where it is now to its new value over the move duration with the
 * host's ease-in-out, so a change mid-glide retargets smoothly. Only a change glides: the first render, pinned
 * previews and every still render draw the reported values. Reduced motion and low power draw the new value at once,
 * because a glide is movement.
 */

/** Wrap a resolver so the numbers a mark reads glide between reported values. Returns the resolver to draw with. */
export function useGlide(resolve: SceneResolver): SceneResolver {
  const { level, active } = useMotionHost()
  const last = useRef(new Map<string, number>())
  const next = useRef(new Map<string, number>())
  const glides = useRef(new Map<string, Glide>())
  const counted = useRef(false)
  const [, frame] = useReducer((n: number) => n + 1, 0)
  const now = performance.now()
  next.current = new Map()
  const release = () => { if (counted.current) { counted.current = false; active.count = Math.max(0, active.count - 1) } }

  const glided: SceneResolver = ref => {
    const value = resolve(ref)
    if (typeof value !== 'number' || !Number.isFinite(value) || fixed(ref)) return value
    next.current.set(ref, value)
    const running = glides.current.get(ref)
    const current = running ? glideValue(running, now) : last.current.get(ref)
    if (running && running.reported === value) return now - running.start >= glideDuration ? value : current
    if (current === undefined || current === value) { glides.current.delete(ref); return value }
    // A new target: glide from where it is now, if motion allows and the tile has room for one more moving mark.
    const allowed = level === 'full' && (counted.current || active.count < motionBudget)
    if (!allowed) { glides.current.delete(ref); return value }
    if (!counted.current) { counted.current = true; active.count++ }
    const target = glideTarget(ref, current, value)
    glides.current.set(ref, { from: current, to: target, reported: value, start: now })
    // Draw the starting point now; the next frame moves it.
    return current
  }

  useLayoutEffect(() => {
    // Commit the reported values. A landed glide is dropped, so a wrapped clock angle draws its reported value again.
    last.current = next.current
    for (const [ref, glide] of glides.current) {
      if (performance.now() - glide.start >= glideDuration || !next.current.has(ref)) glides.current.delete(ref)
    }
    if (glides.current.size === 0) release()
  })
  useEffect(() => {
    if (glides.current.size === 0) return
    const id = requestAnimationFrame(frame)
    // A hidden tile gets no frames: finish on a timer so the budget slot comes back.
    const timer = setTimeout(frame, glideDuration + 50)
    return () => { cancelAnimationFrame(id); clearTimeout(timer) }
  })
  useEffect(() => release, [active])
  return glided
}
