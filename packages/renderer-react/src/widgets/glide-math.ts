/** Pure timing for scene glides (doc 28, HAK-253); the hook lives in scene-glide.ts. */
import { easeInOutCurve, moveDuration } from './motion-tokens.ts'

/** Glides take the host's move duration and ease-in-out curve. */
export const glideDuration = moveDuration

// Solved for x by Newton steps with a bisection fallback.
function bezier(x1: number, y1: number, x2: number, y2: number) {
  const curve = (a: number, b: number, t: number) => ((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t * t + 3 * a * t
  const slope = (a: number, b: number, t: number) => 3 * (1 - 3 * b + 3 * a) * t * t + 2 * (3 * b - 6 * a) * t + 3 * a
  return (x: number) => {
    if (x <= 0) return 0
    if (x >= 1) return 1
    let t = x
    for (let i = 0; i < 8; i++) {
      const d = slope(x1, x2, t)
      if (Math.abs(d) < 1e-6) break
      t -= (curve(x1, x2, t) - x) / d
    }
    if (!(t >= 0 && t <= 1) || Math.abs(curve(x1, x2, t) - x) > 1e-4) {
      let lo = 0, hi = 1
      t = x
      for (let i = 0; i < 30; i++) { if (curve(x1, x2, t) < x) lo = t; else hi = t; t = (lo + hi) / 2 }
    }
    return curve(y1, y2, t)
  }
}
export const easeInOut = bezier(...easeInOutCurve)

/**
 * `to` can differ from `reported` only for a wrapped clock angle, which glides to an equivalent angle. A glide that
 * replaced a running one starts at that glide's `speed` (units per ms) instead of from a standstill, and stays within
 * `bounds`: the numbers it was between, so it never shows a value beyond the ones it was heading to. It may also be
 * shorter than `glideDuration`, when its new target is close.
 */
export type Glide = { from: number; to: number; reported: number; start: number; speed?: number; bounds?: [number, number]; duration?: number
  /** At a steady speed: a travelling device's glide between reports, so report after report reads as one movement. */
  steady?: boolean }

/** When a glide lands. */
export const glideEnd = (glide: Glide) => glide.start + (glide.duration ?? glideDuration)

/** Clock angles wrap: 354° to 0° is a 6° step forward, never a turn backwards. */
const wraps = (ref: string) => /^\$clock\.\w+Angle$/.test(ref)
// Refs that never glide: the repeat index and the scene's own measured size.
export const fixed = (ref: string) => ref === '$index' || ref.startsWith('$scene.')

/** Where a glide from `current` heads for a reported `value`: the same number, or the nearest equivalent clock angle. */
export function glideTarget(ref: string, current: number, value: number) {
  return wraps(ref) ? current + ((((value - current) % 360) + 540) % 360 - 180) : value
}

export function glideValue(glide: Glide, now: number) {
  const duration = glide.duration ?? glideDuration
  const p = Math.min(1, Math.max(0, (now - glide.start) / duration))
  if (glide.steady) return glide.from + (glide.to - glide.from) * p
  if (!glide.speed) return glide.from + (glide.to - glide.from) * easeInOut(p)
  // A cubic that leaves at the inherited speed and arrives at rest (Hermite, end tangent 0).
  const p2 = p * p, p3 = p2 * p
  const value = (2 * p3 - 3 * p2 + 1) * glide.from + (p3 - 2 * p2 + p) * glide.speed * duration + (3 * p2 - 2 * p3) * glide.to
  const [lo, hi] = glide.bounds ?? [-Infinity, Infinity]
  return Math.min(hi, Math.max(lo, value))
}

/** How fast a glide is moving at `now`, in units per ms; 0 once it has landed. */
export function glideSpeed(glide: Glide, now: number) {
  if (now >= glideEnd(glide)) return 0
  const h = 0.25, a = Math.max(glide.start, now - h), b = Math.min(glideEnd(glide), now + h)
  return (glideValue(glide, b) - glideValue(glide, a)) / (b - a)
}

/**
 * A glide toward `to` from where `running` is at `now`, carrying its speed so a new target never stops it dead, and
 * never running past the new value. A target ahead keeps the full speed: when it is too close to reach at that speed in
 * the move duration without overshooting, the glide is shortened so it brakes into the target (a cubic may start at
 * up to three times its average speed and still not overshoot). A target behind has to turn the mark around: the
 * carried speed is capped at the average the glide needs, which turns it within about 5% of the distance.
 */
export function retarget(running: Glide | undefined, current: number, to: number, reported: number, now: number, duration = glideDuration): Glide {
  const carried = running ? glideSpeed(running, now) : 0
  const distance = to - current
  const length = duration === glideDuration ? {} : { duration }
  if (!running || !carried || !distance) return { from: current, to, reported, start: now, ...length }
  const bounds: [number, number] = [Math.min(current, to, running.to), Math.max(current, to, running.to)]
  if (Math.sign(carried) === Math.sign(distance)) {
    const shortened = Math.min(duration, 3 * Math.abs(distance) / Math.abs(carried))
    return { from: current, to, reported, start: now, speed: carried, bounds, duration: shortened }
  }
  return { from: current, to, reported, start: now, speed: Math.sign(carried) * Math.min(Math.abs(carried), Math.abs(distance) / duration), bounds, ...length }
}

/** A travelling device's glide to its next report: from where it is drawn, at a steady speed over `duration`. */
export const steadyGlide = (current: number, to: number, now: number, duration: number): Glide =>
  ({ from: current, to, reported: to, start: now, duration, steady: true })

/** Decimal places a number is written with (at most 6). */
function places(value: number) {
  const text = String(value)
  if (/e/i.test(text)) return 0
  return Math.min(6, text.includes('.') ? text.length - text.indexOf('.') - 1 : 0)
}

/**
 * A gliding number as it is read out: no finer than the value it is heading to, so a level counting from 40 to 50 reads
 * 41, 42 … and never 50.568. Only what is drawn as a shape (a fill, slats) uses the unrounded glide.
 */
export function readout(drawn: unknown, to: unknown): unknown {
  if (typeof drawn !== 'number' || typeof to !== 'number' || !Number.isFinite(drawn) || !Number.isFinite(to)) return drawn
  const scale = 10 ** places(to)
  return Math.round(drawn * scale) / scale
}
