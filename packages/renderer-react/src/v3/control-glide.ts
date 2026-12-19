// Control values glide (HAK-350): the renderer eases a control's numbers between reports so authors declare nothing.
// A level or position glides over the move duration; a travelling device (a moving blind, reporting about once a
// second) glides over the travel duration and carries its speed from one report to the next, so its slats and its
// reading move as one. A finger snaps: values under a drag follow it 1:1. Reduced motion and low power snap too.
import { useEffect, useReducer, useRef } from 'react'
import { glideEnd, glideValue, retarget, steadyGlide, type Glide } from './glide-math.ts'
import { useMotionHost } from './motion.tsx'

const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

/**
 * The number to draw for `value` now, and whether it is gliding. Anything that isn't a number passes through. `steady`
 * glides at a constant speed (a travelling device between reports); otherwise a glide eases in and out, and a new value
 * mid-glide carries the speed it is moving at.
 */
export function useNumberGlide(value: unknown, duration: number, allowed: boolean, steady = false): { value: unknown; moving: boolean } {
  const { level, clock } = useMotionHost()
  const last = useRef(value)
  const glide = useRef<Glide | undefined>(undefined)
  const [, frame] = useReducer((n: number) => n + 1, 0)
  const now = performance.now()
  if (!Object.is(last.current, value)) {
    const previous = last.current
    last.current = value
    const running = glide.current && now < glideEnd(glide.current) ? glide.current : undefined
    const from = running ? glideValue(running, now) : previous
    glide.current = !allowed || level !== 'full' || !finite(value) || !finite(from) ? undefined
      : steady ? steadyGlide(from, value, now, duration)
        : retarget(running, from, value, value, now, duration)
  }
  const current = glide.current
  // Low power or reduced motion switched on mid-glide lands the value at once (HAK-256).
  const moving = !!current && level === 'full' && now < glideEnd(current)
  useEffect(() => moving ? clock.next(frame) : undefined)
  if (!moving) {
    glide.current = undefined
    return { value, moving: false }
  }
  return { value: glideValue(current, now), moving: true }
}

