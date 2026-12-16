// The looping marquee's timing (HAK-342), kept apart from React so it can be tested. A line too long for its box pauses
// with its start showing, scrolls on past its end with a gap and a second copy of the text until the start is back in
// place, then pauses again: iOS's marquee. Every marquee line on one tile shares one cycle, so they pause and start
// together; a shorter line finishes its trip and waits at its start for the longest.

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

/** Seconds one line takes to travel its text and gap, `travel` px at `unit` px per tile unit. */
export const marqueeTravelTime = (travel: number, unit: number) => travel / (marqueeSpeed * Math.max(unit, 0.01))

/** The tile's cycle: the pause, then the longest line's trip. Zero while nothing on the tile moves. */
export const marqueeCycle = (travelTimes: Iterable<number>) => {
  let longest = 0
  for (const time of travelTimes) longest = Math.max(longest, time)
  return longest > 0 ? marqueePause + longest : 0
}

type Keyframe = { offset: number; transform?: string; '--hv3-marquee-lead'?: string }

/**
 * Keyframes for one line in a cycle of `cycle` seconds: still for the pause, then `travel` px in `travelTime` seconds
 * (leftwards, or rightwards when `rtl`), then still at its start until the cycle ends. The leading fade eases in over
 * the first moments of the trip and out over its last, so the pause shows a clean first letter.
 */
export function marqueeKeyframes(travel: number, travelTime: number, cycle: number, fade: number, rtl = false) {
  const start = marqueePause / cycle, end = Math.min(1, (marqueePause + travelTime) / cycle)
  const to = `translateX(${rtl ? travel : -travel}px)`
  const motion: Keyframe[] = [{ offset: 0, transform: 'translateX(0px)' }, { offset: start, transform: 'translateX(0px)' }, { offset: end, transform: to }]
  if (end < 1) motion.push({ offset: 1, transform: to })
  // The fade takes a fifth of a second, or a quarter of a short trip.
  const ramp = Math.min(0.2 / cycle, (end - start) / 4)
  const lead: Keyframe[] = [{ offset: 0, '--hv3-marquee-lead': '0px' }, { offset: start, '--hv3-marquee-lead': '0px' },
    { offset: start + ramp, '--hv3-marquee-lead': `${fade}px` }, { offset: end - ramp, '--hv3-marquee-lead': `${fade}px` },
    { offset: end, '--hv3-marquee-lead': '0px' }]
  if (end < 1) lead.push({ offset: 1, '--hv3-marquee-lead': '0px' })
  return { motion, lead }
}
