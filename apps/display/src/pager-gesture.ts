// What a released swipe does (ADR-029). Distance alone keeps the feel the Display always had; speed lets a short flick
// page, and lets a quick flick back cancel a long drag.

/** How far a slow drag must go to page: 120 px, or 18% of a narrow screen. */
export const pageThreshold = (width: number) => Math.min(120, width * 0.18)
/** A release at least this fast, in px/ms, is a flick. */
export const flickSpeed = 0.35
/** A flick shorter than this is a tap that wobbled. */
export const flickDistance = 16
/** Velocity looks back this far from the last sample. */
const windowMs = 100
/** Samples closer together than this are treated as this far apart, so a press and release in one frame stays finite. */
const minimumMs = 8

/**
 * The speed of the end of a gesture, in px per ms, from samples of the pointer's x and time. `releasedAt` is when the
 * pointer let go: a pointer that stood still for longer than the window before that has no speed left.
 */
export function releaseVelocity(samples: { x: number; t: number }[], releasedAt?: number): number {
  const last = samples.at(-1)
  if (!last || samples.length < 2) return 0
  if (releasedAt !== undefined && releasedAt - last.t > windowMs) return 0
  const first = samples.find(sample => last.t - sample.t <= windowMs) ?? last
  const from = first === last ? samples.at(-2)! : first
  return (last.x - from.x) / Math.max(minimumMs, last.t - from.t)
}

/** +1 for the next page, -1 for the previous, 0 to snap back. `dx` is how far the page has moved, negative to the left. */
export function releaseStep({ dx, velocity, width }: { dx: number; velocity: number; width: number }): -1 | 0 | 1 {
  if (Math.abs(dx) < flickDistance) return 0
  const toward = dx < 0 ? 1 : -1
  if (Math.abs(velocity) >= flickSpeed) return Math.sign(velocity) === Math.sign(dx) ? toward : 0
  return Math.abs(dx) >= pageThreshold(width) ? toward : 0
}

/**
 * The page a released swipe goes to. `total` is how far the track is from `position` at release; `fingerDx` is how far
 * the finger moved. They differ when the swipe caught a page still sliding: then a flick carries on one page further
 * the way it was thrown, and a slow release goes to whichever page is nearest, so quick successive swipes keep paging.
 */
export function releaseTarget({ position, total, fingerDx, velocity, width }: {
  position: number; total: number; fingerDx: number; velocity: number; width: number
}): number {
  if (total === fingerDx) return position + releaseStep({ dx: total, velocity, width })
  const flick = Math.abs(fingerDx) >= flickDistance && Math.abs(velocity) >= flickSpeed && Math.sign(velocity) === Math.sign(fingerDx)
  if (flick) return position + (velocity < 0 ? 1 : -1)
  return Math.round(position - total / width)
}

/** How long a page change takes from a slow release, a button or a key, and from a quick flick. */
const slideMs = 320
const flickMs = 230
/** A flick this fast, in px/ms, takes `flickMs`. */
const quickSpeed = 1.2
/** A snap back covers less than this, in px, and takes `snapMs`. */
const shortPx = 160
const snapMs = 260
/** How many of the spring's time constants a settle runs for: under 1% of the way is left, spread over the whole of it. */
const springSpan = 7

/**
 * How the track gets from where a finger let go to rest, as a spring without bounce: it leaves at the finger's speed,
 * picks up within a few frames and eases to a stop, never past it. Most of the way is done in the first half, so a
 * flick feels quick however lightly it was thrown. `progress` gives how far along it is, 0 to 1, for a time from 0 to
 * 1. `distance` is how far it has to go and `velocity` the finger's, both signed the same way; a button or key has none.
 */
export function settle({ distance, velocity = 0 }: { distance: number; velocity?: number }): { ms: number; progress: (time: number) => number } {
  const length = Math.max(1, Math.abs(distance))
  const speed = Math.max(0, velocity * Math.sign(distance))
  const quick = Math.min(1, Math.max(0, (speed - flickSpeed) / (quickSpeed - flickSpeed)))
  const ms = Math.round((length < shortPx ? snapMs : slideMs) * (1 - quick) + flickMs * quick)
  // In settles per settle. Faster than the spring itself, it would run past the end.
  const start = Math.min(springSpan, speed * ms / length)
  const left = (time: number) => (1 + (springSpan - start) * time) * Math.exp(-springSpan * time)
  return { ms, progress: time => time <= 0 ? 0 : time >= 1 ? 1 : (1 - left(time)) / (1 - left(1)) }
}
