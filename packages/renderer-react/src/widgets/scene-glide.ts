import { useEffect, useLayoutEffect, useReducer, useRef } from 'react'
import { motionBudget, motionQuietGap, useMotionHost } from './motion.tsx'
import { moveDuration } from './motion-tokens.ts'
import { useStill } from './still.tsx'
import type { SceneResolver } from './scene-geometry.ts'
import { fixed, glideDuration, glideEnd, glideTarget, glideValue, retarget, type Glide } from './glide-math.ts'

/**
 * Scene `move` (doc 28, HAK-253). A gliding mark interpolates the numbers it reads, not its drawn output: a ring whose
 * sweep is `mul(value, 3.6)` glides along the arc, and a group rotated by a value turns instead of shearing through a
 * matrix blend. Each changed number eases from where it is now to its new value over the move duration with the
 * host's ease-in-out. A change mid-glide retargets from where the mark is, at the speed it is moving, so it never stops
 * dead. Only a change glides: the first render, pinned previews and every still
 * render draw the reported values. A glide is movement, so reduced motion fades from the old drawing to the new one
 * (useMarkFade) and low power draws the new value at once. All of a tile's glides advance on its one frame clock.
 */

/** Wrap a resolver so the numbers a mark reads glide between reported values. Returns the resolver to draw with. */
export function useGlide(resolve: SceneResolver, duration = glideDuration): SceneResolver {
  const { level, active, clock } = useMotionHost()
  const still = useStill()
  const last = useRef(new Map<string, number>())
  const next = useRef(new Map<string, number>())
  const glides = useRef(new Map<string, Glide>())
  const counted = useRef(false)
  // Whether this render's changes may glide; decided once per render.
  const decided = useRef<{ at: number; glide: boolean } | undefined>(undefined)
  const [, frame] = useReducer((n: number) => n + 1, 0)
  const now = performance.now()
  next.current = new Map()
  const release = () => { if (counted.current) { counted.current = false; active.count = Math.max(0, active.count - 1) } }

  const glided: SceneResolver = ref => {
    const value = resolve(ref)
    return typeof value !== 'number' || !Number.isFinite(value) || fixed(ref) ? value : follow(ref, value)
  }
  // A yes or no glides as 0 to 1, which a `select` on it mixes its two numbers by.
  glided.mix = ref => {
    const value = resolve(ref)
    return typeof value === 'boolean' ? follow(ref + '?', value ? 1 : 0) : undefined
  }
  function follow(ref: string, value: number): number {
    next.current.set(ref, value)
    // Low power, reduced motion or a preview going still mid-glide lands the mark at once (HAK-256, HAK-700).
    if (level !== 'full' || still) { glides.current.delete(ref); return value }
    const running = glides.current.get(ref)
    const current = running ? glideValue(running, now) : last.current.get(ref)
    if (running && running.reported === value) return now >= glideEnd(running) ? value : glideValue(running, now)
    if (current === undefined || current === value) { glides.current.delete(ref); return value }
    // A new target. A moving mark always follows it from where it is, at its current speed: snapping a mark mid-glide
    // would jump. A mark at rest glides if the tile has room.
    if (decided.current?.at !== now) decided.current = { at: now, glide: counted.current || active.count < motionBudget }
    if (!decided.current.glide) { glides.current.delete(ref); return value }
    if (!counted.current) { counted.current = true; active.count++ }
    glides.current.set(ref, retarget(running && now < glideEnd(running) ? running : undefined, current, glideTarget(ref, current, value), value, now, duration))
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
    const timer = setTimeout(frame, duration + 50)
    return () => { stop(); clearTimeout(timer) }
  })
  useEffect(() => release, [active])
  return glided
}

/**
 * Reduced motion for a gliding mark: instead of moving, the old drawing fades into the new one. Returns the resolver of
 * the old drawing while it fades out, and the one to draw with now. Values that change all the time are drawn at once.
 */
export function useMarkFade(source: SceneResolver, glided: SceneResolver): { before?: SceneResolver; after: SceneResolver; run: number } {
  const { level } = useMotionHost()
  const still = useStill()
  const last = useRef<{ resolve: SceneResolver; read: Map<string, unknown> } | undefined>(undefined)
  const fade = useRef<{ before: SceneResolver; end: number; run: number } | undefined>(undefined)
  const changed = useRef(-Infinity)
  const runs = useRef(0)
  const [, redraw] = useReducer((n: number) => n + 1, 0)
  const now = performance.now()
  const reads = new Map<string, unknown>()
  const after: SceneResolver = ref => {
    const value = source(ref)
    if (!fixed(ref) && (typeof value === 'number' || typeof value === 'boolean')) reads.set(ref, value)
    return value
  }
  const on = level === 'reduced' && !still
  if (!on || (fade.current && now >= fade.current.end)) fade.current = undefined
  if (on && last.current && [...last.current.read].some(([ref, value]) => source(ref) !== value)) {
    fade.current = now - changed.current >= motionQuietGap ? { before: last.current.resolve, end: now + moveDuration, run: ++runs.current } : undefined
    changed.current = now
  }
  useLayoutEffect(() => { last.current = on ? { resolve: source, read: reads } : undefined })
  const end = fade.current?.end
  useEffect(() => {
    if (end === undefined) return
    const timer = setTimeout(redraw, Math.max(0, end - performance.now()) + 1)
    return () => clearTimeout(timer)
  }, [end])
  return { before: fade.current?.before, after: on ? after : glided, run: runs.current }
}
