import {
  type WidgetNode, type WidgetSceneMark, type WidgetScenePaint, arc, bleed, circle, clock, compare, glide, group, line, modify, scene, sceneText, select,
  stack, transform,
} from 'haku-sdk/widgets'
import { MONO_ADVANCE, palette as clockPalette } from './clock-date.ts'

// Shared parts of the analog clocks (HAK-677): Dress, Rail, Drift, Duet, Ceramic and Sweep. Light comes from above on all of
// them: rims catch it at one edge, and hands drop a blurred shadow straight down, whichever way they point.
// Geometry is computed here and shipped as literals, in the tile's own units.

export const round = (value: number) => Math.round(value * 100) / 100
/** A literal for each whole number below `count`. */
export const each = <T>(count: number, draw: (index: number) => T) => Array.from({ length: count }, (_, i) => draw(i))
/** The point `distance` from (x, y) towards a clock angle: 0 is 12 o'clock. */
export const toward = (x: number, y: number, degrees: number, distance: number): [number, number] => {
  const a = degrees * Math.PI / 180
  return [round(x + Math.sin(a) * distance), round(y - Math.cos(a) * distance)]
}
/** A tick along a clock angle, from `inner` to `outer` out from the centre. */
export const tick = (x: number, y: number, degrees: number, inner: number, outer: number, width: number, paint: string, cap: 'round' | 'butt' = 'butt') =>
  line(...toward(x, y, degrees, inner), ...toward(x, y, degrees, outer), width, paint, { cap })
export const ring = (x: number, y: number, radius: number, paint: string, width = 1) => arc([x, y], radius, 0, 360, paint, width)
export const faded = (opacity: number, ...marks: WidgetSceneMark[]) => group(marks, { opacity })

/** The colours every face shares. `black` and `white` only shade, through a gradient or a faded group. */
export const palette = {
  ink: clockPalette.ink, quiet: clockPalette.quiet,
  black: { light: '#000000', dark: '#000000' }, white: { light: '#ffffff', dark: '#ffffff' },
  /** The dark core of a blurred shadow on the tile. */
  shade: { light: '#a8a8a5', dark: '#08080a' },
  /** The pin through the hands, the tile's own tone. */
  hole: { light: '#f0f0ee', dark: '#1f2023' },
}

type Stops = WidgetScenePaint['stops']
/** Opacity in the light and in the dark theme. */
export const themed = (light: number, dark: number) => ({ light, dark })
export const vertical = (top: number, bottom: number, ...stops: Stops): WidgetScenePaint => ({ type: 'linear', from: [0, top], to: [0, bottom], stops })
/** The edge of a dial that stands proud of the tile: lit at the top, shaded at the foot. */
export const raisedEdge = (y: number, radius: number) =>
  vertical(y - radius, y + radius, [0, 'white', themed(1, 0.34)], [0.45, 'white', themed(0.3, 0.05)], [1, 'black', themed(0.1, 0.35)])
/** The edge of a dial cut into the tile: shaded at the top, lit at the foot. */
export const sunkEdge = (y: number, radius: number) => vertical(y - radius, y + radius, [0, 'black', themed(0.2, 0.75)], [1, 'white', themed(1, 0.2)])
/** A disc standing on the tile, with a wide soft shadow and a tight one where it touches. */
export const raisedDial = (x: number, y: number, radius: number, fill: string, edge: string): WidgetSceneMark[] => [
  group([faded(0.45, circle([x, y + 5], radius - 1, 'black'))], { blur: 5 }),
  group([faded(0.3, circle([x, y + 1.4], radius, 'black'))], { blur: 1.4 }),
  circle([x, y], radius, fill), ring(x, y, radius - 0.5, edge),
]

/**
 * A hand drawn pointing at 12, turned about (x, y). It glides to its new place each minute instead of sweeping: a hand
 * that never rests would redraw its blurred shadow on every frame.
 */
export const turned = (unit: 'hour' | 'minute', x: number, y: number, ...marks: WidgetSceneMark[]) =>
  glide(group(marks, { rotate: [unit === 'hour' ? clock.hourAngle : clock.minuteAngle, x, y] }))
/** The same hand's shadow: one flat colour, lowered by `drop` and blurred. */
export const dropped = (unit: 'hour' | 'minute', x: number, y: number, drop: number, blur: number, ...marks: WidgetSceneMark[]) =>
  group([turned(unit, x, y, ...marks)], { transforms: [transform('translate', 0, drop)], blur })
/** The second hand, the one part that sweeps. The host hides it in low power and reduced motion. */
export const seconds = (x: number, y: number, ...marks: WidgetSceneMark[]) => group(marks, { rotate: [clock.secondAngle, x, y], sweep: 'second' })

/**
 * "SAT 26" centred on (x, y). The two parts meet at a gap, so the pair moves by half the difference in their widths: a
 * three-letter weekday beside one or two digits.
 */
export const dayLine = (x: number, y: number, size: number) => {
  const gap = size * 0.27, advance = size * MONO_ADVANCE, font = { family: 'mono', weight: 'medium' } as const
  return group([
    sceneText([round(x - gap), y], clock.weekday, size, 'quiet', { ...font, anchor: 'end', case: 'upper' }),
    sceneText([round(x + gap), y], clock.day, size, 'quiet', { ...font, anchor: 'start' }),
  ], { transforms: [transform('translate', select(compare('lt', clock.day, 10), round(advance), round(advance / 2)), 0)] })
}

/** A face that covers its whole tile, `width` × `height` units. */
export const face = (width: number, height: number, marks: WidgetSceneMark[], options: { paints?: Parameters<typeof scene>[2]['paints']; clips?: Parameters<typeof scene>[2]['clips'] } = {}): { root: WidgetNode } =>
  ({ root: modify(stack({ axis: 'vertical', fill: true }, scene([width, height], marks, { equivalent: clock.shortTime, cadence: 'minute', ...options })), bleed('all')) })
