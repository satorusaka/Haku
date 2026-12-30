// A colour temperature as a colour, for the drawer's warmth groove: deep amber at 2000 K, amber at 2700 K, a neutral
// white near 4500 K and a cool blue at 6500 K (the v2 warmth ramp, ADR-032 amendment), interpolated in OKLCH by CSS.
const stops: [kelvin: number, l: number, c: number, h: number][] = [
  [2000, 0.74, 0.16, 58], [2700, 0.8, 0.14, 70], [3500, 0.86, 0.09, 80],
  [4500, 0.92, 0.015, 95], [5500, 0.88, 0.035, 235], [6500, 0.8, 0.08, 248],
]

/** The CSS colour for a temperature in kelvin, clamped to 2000–6500 K. */
export function warmthColor(kelvin: number) {
  const k = Math.min(6500, Math.max(2000, kelvin))
  const upper = Math.max(1, stops.findIndex(([at]) => at >= k))
  const [k0, l0, c0, h0] = stops[upper - 1]!
  const [k1, l1, c1, h1] = stops[upper]!
  const t = (k - k0) / (k1 - k0)
  const mix = (a: number, b: number) => Math.round((a + (b - a) * t) * 1000) / 1000
  return `oklch(${mix(l0, l1)} ${mix(c0, c1)} ${mix(h0, h1)})`
}

/** A groove painted from `min` to `max` kelvin, over the length of the ruler where there is one (level.css), so each tick
    stands on its own colour. The stops are the ramp's own, so the scale matches `warmthColor` all along. */
export function warmthGradient(min: number, max: number, direction = 'to right') {
  const parts = [min, ...stops.map(([kelvin]) => kelvin).filter(kelvin => kelvin > min && kelvin < max), max].map(kelvin =>
    `${warmthColor(kelvin)} calc(var(--hw-ruler-end, 0px) + ${Math.round((kelvin - min) / (max - min) * 10000) / 10000} * (100% - 2 * var(--hw-ruler-end, 0px)))`)
  return `linear-gradient(${direction}, ${parts.join(', ')})`
}
