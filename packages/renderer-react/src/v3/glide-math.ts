/** Pure timing for scene glides (doc 28, HAK-253); the hook lives in scene-glide.ts. */

export const glideDuration = 280

// cubic-bezier(0.77, 0, 0.175, 1): --hv3-ease-in-out. Solved for x by Newton steps with a bisection fallback.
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
export const easeInOut = bezier(0.77, 0, 0.175, 1)

/** `to` can differ from `reported` only for a wrapped clock angle, which glides to an equivalent angle. */
export type Glide = { from: number; to: number; reported: number; start: number }

/** Clock angles wrap: 354° to 0° is a 6° step forward, never a turn backwards. */
const wraps = (ref: string) => /^\$clock\.\w+Angle$/.test(ref)
// Refs that never glide: the repeat index and the scene's own measured size.
export const fixed = (ref: string) => ref === '$index' || ref.startsWith('$scene.')

/** Where a glide from `current` heads for a reported `value`: the same number, or the nearest equivalent clock angle. */
export function glideTarget(ref: string, current: number, value: number) {
  return wraps(ref) ? current + ((((value - current) % 360) + 540) % 360 - 180) : value
}

export function glideValue(glide: Glide, now: number) {
  const p = Math.min(1, Math.max(0, (now - glide.start) / glideDuration))
  return glide.from + (glide.to - glide.from) * easeInOut(p)
}

