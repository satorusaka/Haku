// Gauges: one value against a range, drawn from scene parts, so a widget can still compose its own. The track always runs
// the whole arc or row and the value is drawn over it, never only the empty part.
import type { WidgetRef, WidgetSceneMark, WidgetSceneNumber } from '@haku/contracts/widgets'
import { add, arc, compare, div, glide, group, index, mapClamp, mul, rect, repeat, scene, sceneSize, sceneText, select, sub, type Scene, type SceneEquivalent } from './scene.ts'

/** A full circle, three quarters of one, half of one, or a row of ticks. */
export type GaugeStyle = 'ring' | 'arc' | 'half' | 'ticks'
export type GaugeOptions = {
  /** The lowest and highest value. Either may be a setting. */
  in: [WidgetSceneNumber, WidgetSceneNumber]
  style?: GaugeStyle
  /** The value's paint (default accent) and the track's (default track). */
  paint?: string
  track?: string
  /** Stroke of an arc in its 100-unit box (default 8), or a tick's width in pixels (default 3). */
  thickness?: number
  /** How many ticks a tick meter shows (default 24, at most 96). */
  count?: number
  /** The value as a number in the middle of a ring or ¾ arc (or above a half gauge's centre), with this many decimals. */
  center?: { digits?: number }
  /** Words under the two ends of an arc or half gauge, such as `['0', '100']`, or numbers such as the range's settings. */
  labels?: [string | WidgetSceneNumber, string | WidgetSceneNumber]
  /** What the gauge says in words; the value by default. */
  equivalent?: SceneEquivalent
  unit?: string
  fallback?: string
}

/** Start angle and sweep of each arc style, in degrees clockwise from three o'clock. */
const arcs = { ring: [-90, 360], arc: [135, 270], half: [180, 180] } as const

/** One number against a range, as a ring, an arc or a row of ticks. */
export function gauge(value: WidgetSceneNumber, options: GaugeOptions): Scene {
  const { in: [low, high], style = 'ring', paint = 'accent', track = 'track', unit, fallback } = options
  if (typeof low === 'number' && typeof high === 'number' && !(low < high)) throw new RangeError('gauge needs an increasing range.')
  const equivalent = options.equivalent ?? value as SceneEquivalent
  const sceneOptions = { equivalent, ...(unit ? { unit } : {}), ...(fallback ? { fallback } : {}) }
  if (style === 'ticks') {
    const count = options.count ?? 24
    if (!Number.isInteger(count) || count < 2 || count > 96) throw new RangeError('A tick meter shows 2 to 96 ticks.')
    const width = options.thickness ?? 3
    // Ticks spread across the width the scene receives, the first at the left edge and the last at the right.
    const at = (i: WidgetRef) => mul(i, div(sub(sceneSize.width, width), count - 1))
    const tick = (i: WidgetRef, fill: string) => rect(at(i), 0, width, sceneSize.height, fill, width / 2)
    // A tick is lit while it sits below the value's share of the row, rounded to the nearest tick.
    const lit = mapClamp(value, low, high, 0, count)
    return scene('fill', [
      repeat(count, i => tick(i, track)),
      repeat(count, i => group([tick(i, paint)], { opacity: select(compare('lt', add(i, 0.5), lit), 1, 0) })),
    ], sceneOptions)
  }
  const stroke = options.thickness ?? 8
  const radius = 50 - stroke / 2
  const [start, sweep] = arcs[style]
  // The box ends just under the arc's lowest point, or under the end labels.
  const lowest = style === 'ring' ? 100 : style === 'arc' ? 50 + radius * Math.SQRT1_2 + stroke / 2 : 50 + stroke / 2
  const labelled = options.labels && style !== 'ring'
  const height = Math.ceil(labelled ? lowest + 12 : lowest)
  const ends: WidgetSceneMark[] = []
  if (labelled) {
    const dx = style === 'arc' ? radius * Math.SQRT1_2 : radius, y = Math.min(height - 4, lowest + 6)
    // Each label starts or ends with the stroke's outer edge, so it stays inside the box.
    const [first, last] = options.labels!
    const digits = (label: string | WidgetSceneNumber) => ({ family: 'mono' as const, ...(typeof label === 'string' ? {} : { digits: 0 }) })
    ends.push(sceneText([50 - dx - stroke / 2, y], first, 8, 'secondary', { anchor: 'start', ...digits(first) }),
      sceneText([50 + dx + stroke / 2, y], last, 8, 'secondary', { anchor: 'end', ...digits(last) }))
  }
  if (options.center) ends.push(sceneText([50, style === 'half' ? 34 : 50], value, style === 'half' ? 22 : 26, 'primary',
    { anchor: 'middle', digits: options.center.digits ?? 0, weight: 'light' }))
  return scene([100, height], [
    arc([50, 50], radius, start, sweep, track, stroke, { cap: 'round' }),
    glide(arc([50, 50], radius, start, mapClamp(value, low, high, 0, sweep), paint, stroke, { cap: 'round' })),
    ...ends,
  ], sceneOptions)
}
