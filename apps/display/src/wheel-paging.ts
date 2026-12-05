// Two-finger trackpad swipes (ADR-029). A trackpad sends sideways wheel events in pixels while the fingers move, then
// a decaying momentum tail straight after they lift, with no pause between. The page follows the deltas, never more
// than a page, and a swipe releases through the same rule as a finger: once its deltas start to die away after it has
// gone far or fast enough to page (the momentum has begun), or else once they stop. The rest of the momentum is
// swallowed, so one swipe never pages twice.
import { flickSpeed, pageThreshold, releaseStep, releaseVelocity } from './pager-gesture.ts'

/** A swipe ends after this long without a wheel event. */
const endMs = 120
/** After a release, wheel events are momentum until this long passes without one. */
const momentumMs = 200
/** This many deltas in a row, each smaller than the last, are momentum dying away. */
const decaying = 3

export type WheelLike = { deltaX: number; deltaY: number; deltaMode: number; timeStamp: number }

export function createWheelPaging({ width, onDrag, onRelease }: {
  width: () => number
  /** The page follows the fingers: `px` from where the swipe began, negative to the left. */
  onDrag(px: number): void
  /** The swipe ended: the step the release rule gives, and the distance and speed it was decided on. */
  onRelease(step: -1 | 0 | 1, release: { dx: number; velocity: number }): void
}) {
  let swipe: { dx: number; samples: { x: number; t: number }[]; deltas: number[] } | null = null
  let coasting = false
  let last = -Infinity
  let timer: ReturnType<typeof setTimeout> | undefined

  function release() {
    const ended = swipe
    swipe = null
    coasting = true
    if (!ended) return
    const velocity = releaseVelocity(ended.samples)
    onRelease(releaseStep({ dx: ended.dx, velocity, width: width() }), { dx: ended.dx, velocity })
  }

  return {
    /** Takes a wheel event if it is a sideways trackpad swipe; the caller then prevents its default. */
    wheel(event: WheelLike): boolean {
      if (event.deltaMode !== 0 || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return false
      const gap = event.timeStamp - last
      last = event.timeStamp
      if (coasting) {
        if (gap < momentumMs) return true
        coasting = false
      }
      swipe ??= { dx: 0, samples: [{ x: 0, t: event.timeStamp }], deltas: [] }
      const page = width()
      swipe.dx = Math.max(-page, Math.min(page, swipe.dx - event.deltaX))
      swipe.samples.push({ x: swipe.dx, t: event.timeStamp })
      if (swipe.samples.length > 32) swipe.samples.splice(0, swipe.samples.length - 32)
      swipe.deltas = [...swipe.deltas, Math.abs(event.deltaX)].slice(-decaying)
      onDrag(swipe.dx)
      clearTimeout(timer)
      const dying = swipe.deltas.length === decaying && swipe.deltas.every((delta, index) => index === 0 || delta < swipe!.deltas[index - 1]!)
      const enough = Math.abs(swipe.dx) >= pageThreshold(page) || Math.abs(releaseVelocity(swipe.samples)) >= flickSpeed
      if (dying && enough) release()
      else timer = setTimeout(release, endMs)
      return true
    },
    /** Drops a swipe in progress without releasing it, as when the page changes from elsewhere. */
    cancel() {
      clearTimeout(timer)
      swipe = null
    },
  }
}
