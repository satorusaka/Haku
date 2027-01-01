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

/** How long a slide and a shorter snap back take at most. A quick flick gets there sooner. */
const slideMs = 380
const snapMs = 280
/** A snap back covers less than this, in px. */
const shortPx = 160
const shortestMs = 180
/** Where the settle curve's first control point sits in time. */
const lead = 0.25

/**
 * How the track gets from where a finger let go to rest: it leaves at the finger's speed and eases to a stop, never
 * past it. `distance` is how far it has to go and `velocity` the finger's, both signed the same way; without a velocity
 * (a button or key) it starts briskly. A cubic Bézier, so the compositor runs it in every browser.
 */
export function settle({ distance, velocity }: { distance: number; velocity?: number }): { ms: number; easing: string } {
  const length = Math.max(1, Math.abs(distance))
  const speed = velocity === undefined ? undefined : Math.max(0, velocity * Math.sign(distance))
  const longest = length < shortPx ? snapMs : slideMs
  // The curve's starting slope is the speed over the average speed. Above 1 / lead it would run past the end.
  const ms = Math.round(speed ? Math.min(longest, Math.max(shortestMs, 2.5 * length / speed)) : longest)
  const slope = speed === undefined ? 2 : Math.min(1 / lead, speed * ms / length)
  return { ms, easing: `cubic-bezier(${lead}, ${Number((slope * lead).toFixed(4))}, 0.4, 1)` }
}
