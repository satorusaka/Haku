import { useEffect, useLayoutEffect, useReducer, useRef } from 'react'
import { motionBudget, motionQuietGap, useMotionHost } from './motion.tsx'
import type { SceneResolver } from './scene-geometry.ts'
import { fixed, glideDuration, glideEnd, glideTarget, glideValue, retarget, type Glide } from './glide-math.ts'

/**
 * Scene `move` (doc 28, HAK-253). A gliding mark interpolates the numbers it reads, not its drawn output: a ring whose
 * sweep is `mul(value, 3.6)` glides along the arc, and a group rotated by a value turns instead of shearing through a
 * matrix blend. Each changed number eases from where it is now to its new value over the move duration with the
 * host's ease-in-out. A change mid-glide retargets from where the mark is, at the speed it is moving, so it never stops
 * dead. A change to a mark at rest within `motionQuietGap` of its last change snaps, as values and charts do, so a
 * live reading doesn't keep the tile moving. Only a change glides: the first render, pinned previews and every still
 * render draw the reported values. Reduced motion and low power draw the new value at once, because a glide is
 * movement. All of a tile's glides advance on its one frame clock.
 */

/** Wrap a resolver so the numbers a mark reads glide between reported values. Returns the resolver to draw with. */
export function useGlide(resolve: SceneResolver): SceneResolver {
  const { level, active, clock } = useMotionHost()
  const last = useRef(new Map<string, number>())
  const next = useRef(new Map<string, number>())
  const glides = useRef(new Map<string, Glide>())
  const counted = useRef(false)
  // When this mark last changed, and whether this render's changes may glide; decided once per render.
  const changedAt = useRef(-Infinity)
  const decided = useRef<{ at: number; glide: boolean } | undefined>(undefined)
  const [, frame] = useReducer((n: number) => n + 1, 0)
  const now = performance.now()
  next.current = new Map()
  const release = () => { if (counted.current) { counted.current = false; active.count = Math.max(0, active.count - 1) } }

  const glided: SceneResolver = ref => {
    const value = resolve(ref)
    if (typeof value !== 'number' || !Number.isFinite(value) || fixed(ref)) return value
    next.current.set(ref, value)
    // Low power or reduced motion switched on mid-glide lands the mark at once (HAK-256).
    if (level !== 'full') { glides.current.delete(ref); return value }
    const running = glides.current.get(ref)
    const current = running ? glideValue(running, now) : last.current.get(ref)
    if (running && running.reported === value) return now >= glideEnd(running) ? value : current
    if (current === undefined || current === value) { glides.current.delete(ref); return value }
    // A new target. A moving mark always follows it from where it is, at its current speed: snapping a mark mid-glide
    // would jump. A mark at rest glides only if it has been still for the quiet gap, motion allows and the tile has room.
    if (decided.current?.at !== now) {
      const moving = [...glides.current.values()].some(g => now < glideEnd(g))
      const room = counted.current || active.count < motionBudget
      decided.current = { at: now, glide: level === 'full' && room && (moving || now - changedAt.current >= motionQuietGap) }
      changedAt.current = now
    }
    if (!decided.current.glide) { glides.current.delete(ref); return value }
    if (!counted.current) { counted.current = true; active.count++ }
    glides.current.set(ref, retarget(running && now < glideEnd(running) ? running : undefined, current, glideTarget(ref, current, value), value, now))
    // Draw the starting point now; the next frame moves it.
    return current
  }

  useLayoutEffect(() => {
    // Commit the reported values. A landed glide is dropped, so a wrapped clock angle draws its reported value again.
    last.current = next.current
    for (const [ref, glide] of glides.current) {
      if (performance.now() >= glideEnd(glide) || !next.current.has(ref)) glides.current.delete(ref)
    }
    if (glides.current.size === 0) release()
  })
  useEffect(() => {
    if (glides.current.size === 0) return
    const stop = clock.next(frame)
    // A hidden tile gets no frames: finish on a timer so the budget slot comes back.
    const timer = setTimeout(frame, glideDuration + 50)
    return () => { stop(); clearTimeout(timer) }
  })
  useEffect(() => release, [active])
  return glided
}
