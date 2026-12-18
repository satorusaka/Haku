// The looping marquee's timing (HAK-342), kept apart from React so it can be tested. A line too long for its box pauses
// with its start showing, scrolls on past its end with a gap and a second copy of the text until the start is back in
// place, then pauses again: iOS's marquee. Every marquee on one tile shares one cycle, so they pause and start
// together; a shorter one finishes its trip and waits at its start for the longest. A list that scrolls (HAK-347) runs
// the same loop vertically, slower and with a longer pause, and joins the same cycle.

/** Seconds the start of the line shows before it moves. */
export const marqueePause = 2
/** Scroll speed, in tile units per second. */
export const marqueeSpeed = 30
/** Space between the end of the text and its next copy, in tile units. */
export const marqueeGap = 40
/** Width of the fade at each edge, in tile units. The leading fade shows only while the line moves. */
export const marqueeFade = 12

/**
 * Whether a line `content` px wide overflows a box `box` px wide. Half a pixel is allowed: a box sized to its own text
 * can measure a fraction narrower than the text, and rounding that up would start the line, widen its box, stop it and
 * start it again, so a list row flickered between still and moving and restarted every line on the tile.
 */
export const marqueeOverflows = (content: number, box: number) => content - box > 0.5

/** A scrolling list (HAK-347): its first rows show this long before it moves. */
export const listPause = 3
/** A scrolling list's speed, in tile units per second: half the marquee's, so rows can be read as they pass. */
export const listSpeed = 15
/** Space between the last row and the first row's next copy, in tile units. */
export const listGap = 16

/** Seconds a trip of `travel` px takes at `speed` tile units per second, `unit` px each. */
export const marqueeTravelTime = (travel: number, unit: number, speed = marqueeSpeed) => travel / (speed * Math.max(unit, 0.01))

export type MarqueeTrip = { time: number; pause: number }

/**
 * The tile's cycle: the longest pause of anything moving, then the longest trip. Zero while nothing on the tile moves.
 * A list's longer pause holds the tile's marquee lines at their start with it.
 */
export const marqueeCycle = (trips: Iterable<MarqueeTrip>) => {
  let time = 0, pause = 0
  for (const trip of trips) { time = Math.max(time, trip.time); pause = Math.max(pause, trip.pause) }
  return time > 0 ? { cycle: pause + time, pause } : { cycle: 0, pause: 0 }
}

type Keyframe = { offset: number; transform: string }
type Options = { pause?: number; rtl?: boolean; axis?: 'x' | 'y' }

/** A piecewise-linear value at `offset`, between the frames around it. */
const at = (frames: { offset: number; value: number }[], offset: number) => {
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1]!, b = frames[i]!
    if (offset <= b.offset) return b.offset === a.offset ? b.value : a.value + (b.value - a.value) * (offset - a.offset) / (b.offset - a.offset)
  }
  return frames.at(-1)!.value
}

/**
 * Keyframes for one line in a cycle of `cycle` seconds: still for the pause, then `travel` px in `travelTime` seconds
 * (leftwards, rightwards when `rtl`, or upwards on the `y` axis), then still at its start until the cycle ends. The
 * leading fade eases in over the first moments of the trip. As the start comes back it slides out with the distance
 * still to go, so its edge never reaches the returning first letter or row, and the pause shows a clean start.
 *
 * Everything is a transform, so the browser runs it on the compositor and never restyles or repaints the line while
 * it moves (a mask animated through a custom property cost a style recalc every frame on a display). `motion` is where
 * the text shows. `edge` moves the element carrying the leading fade, a mask parked just outside the box, `lead` px
 * into view. `track` moves the text inside that element, `motion` less the edge's own move, so the text lands where
 * `motion` puts it.
 */
export function marqueeKeyframes(travel: number, travelTime: number, cycle: number, fade: number, options: Options = {}) {
  const { pause = marqueePause, rtl = false, axis = 'x' } = options
  const start = pause / cycle, end = Math.min(1, (pause + travelTime) / cycle)
  const move = (px: number) => axis === 'y' ? `translateY(${px}px)` : `translateX(${px}px)`
  // The direction the text travels, and the opposite one, which the fade comes in from.
  const sign = axis === 'x' && rtl ? 1 : -1
  const position = [{ offset: 0, value: 0 }, { offset: start, value: 0 }, { offset: end, value: sign * travel }]
  if (end < 1) position.push({ offset: 1, value: sign * travel })
  // The fade comes in over a fifth of a second, or a quarter of a short trip. It goes out over the last `fade` px of the
  // trip, at the speed of the motion, so its opaque side is exactly where the start still has to come: never over it.
  const ramp = Math.min(0.2 / cycle, (end - start) / 4)
  const land = Math.min((end - start) * Math.min(1, fade / Math.max(travel, 1)), end - start - ramp)
  const lead = [{ offset: 0, value: 0 }, { offset: start, value: 0 }, { offset: start + ramp, value: fade },
    { offset: end - land, value: fade }, { offset: end, value: 0 }]
  if (end < 1) lead.push({ offset: 1, value: 0 })
  const offsets = [...new Set([...position, ...lead].map(frame => frame.offset))].sort((a, b) => a - b)
  const round = (px: number) => Math.round(px * 1000) / 1000 + 0
  const motion: Keyframe[] = position.map(({ offset, value }) => ({ offset, transform: move(value) }))
  const edge: Keyframe[] = lead.map(({ offset, value }) => ({ offset, transform: move(round(-sign * value)) }))
  const track: Keyframe[] = offsets.map(offset => ({ offset, transform: move(round(at(position, offset) + sign * at(lead, offset))) }))
  return { motion, edge, track, lead: lead.map(({ offset, value }) => ({ offset, lead: value })) }
}
