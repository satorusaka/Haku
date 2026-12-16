import {
  type V3Node, type V3SceneMark, type V3SceneNumber, add, arc, backgroundSetting, hourCycleSetting, textSetting, caption, circle, clock, coalesce, compare, cosDeg,
  div, glide, group, level, line, modify, mul, paint, path, rect, scene, sceneText, select, stack, sub, sun, text, transform, value,
  when, widget,
} from '@haku/sdk/v3'
import { MONO_ADVANCE, TERTIARY, dayPeriod, frameScene, palette } from './clock-date.ts'

// Day dial (HAK-273): the day as a 24-hour picture with the sun on it. 2x1 is a ruler, 2x2 a dial with noon at the top
// and midnight at the bottom, 4x2 the sun's path over the horizon. The daylight span is one even warm tone, the sun
// glides each minute and casts a soft shadow, and it turns neutral at night. Sunrise and sunset come from the
// household location; without one the sun still shows the time of day.

const round = (n: number) => Math.round(n * 100) / 100
const now = div(clock.minuteOfDay, 60)
const rise = coalesce(sun.riseHour, 0), set = coalesce(sun.setHour, 0)
const quiet = (...children: V3SceneMark[]) => group(children, { opacity: TERTIARY })

/** The sun, drawn at the origin: warm by day, neutral at night, with a faint halo and the host's soft shadow. */
const disc = (radius: number, halo: number) => [
  group([circle([0, 0], halo, 'warm')], { opacity: select(sun.daylight, 0.18, 0) }),
  group([circle([0, 0], halo, 'quiet')], { opacity: select(sun.daylight, 0, 0.18) }),
  group([
    group([circle([0, 0], radius, 'warm')], { opacity: select(sun.daylight, 1, 0) }),
    group([circle([0, 0], radius, 'quiet')], { opacity: select(sun.daylight, 0, 1) }),
  ], { shadow: 'soft' }),
]

/** The time as the household shows it, in three parts so 12-hour households drop the AM/PM on small faces. */
const time = (size: number, weight: number): V3Node => stack({ axis: 'horizontal', gap: 0 },
  value(clock.hours, { typography: { size, weight, trim: 'cap' } }),
  text(':', 'body', { size, weight, trim: 'cap', caseForms: true }),
  value(clock.minutes, { typography: { size, weight, trim: 'cap' } }))

// 2x1: a ruler of the day with the daylight band and the sun on it.
function ruler(w: number, h: number): V3Node {
  // The day runs between the sun's radius in from each end, so the sun stays whole at midnight: a scene clips to its box.
  const inset = 5, span = w - 2 * inset
  const x = (hour: number) => round(inset + hour / 24 * span)
  const X = (hour: V3SceneNumber) => add(inset, mul(hour, span / 24))
  const marks: V3SceneMark[] = [
    group([rect(X(rise), h - 13, mul(sub(set, rise), span / 24), 5, 'warm', 2.5)], { opacity: 0.6 }),
    ...Array.from({ length: 25 }, (_, i) => group([line(x(i), h - (i % 6 ? 20 : 26), x(i), h - 16, 1, 'quiet', { cap: 'round' })],
      { opacity: i % 6 ? 0.35 : 0.8 })),
    quiet(...[0, 6, 12, 18, 24].map(i => sceneText([i === 0 ? 0 : i === 24 ? w : x(i), h - 2.7], String(i % 24).padStart(2, '0'), 7.5, 'quiet',
      { family: 'mono', anchor: i === 0 ? 'start' : i === 24 ? 'end' : 'middle' }))),
    glide(group(disc(5, 5), { transforms: [transform('translate', X(now), h - 10.5)] })),
  ]
  return frameScene(scene([w, h], marks, { equivalent: clock.shortTime, cadence: 'minute' }), w, h)
}

// 2x2: a 24-hour dial, noon at the top. Arcs start at 3 o'clock, so an hour sits at hour × 15 + 90 degrees.
function dial(size: number): V3Node {
  const c = size / 2, r = c - 3, track = r - 15
  const at = (hour: number, distance: number): [number, number] => {
    const a = (hour / 24 * 360 + 180) * Math.PI / 180
    return [round(c + distance * Math.sin(a)), round(c - distance * Math.cos(a))]
  }
  const timeSize = round(size * 0.2), digit = 0.57 * timeSize
  // Scene text sits on its em box's middle; the figures' cap box sits this far above it, so the time is drawn this
  // far lower to put its ink on the dial's centre.
  const timeY = round(c + 0.6)
  // A one-digit hour on a 12-hour clock (1–9) leaves the time half a digit right of centre; move it back.
  const oneDigit = (hour: V3SceneNumber) => select(compare('gte', hour, 1), select(compare('lte', hour, 9), -digit / 2, 0), 0)
  const shift = select(clock.h12, select(compare('lt', clock.hour, 12), oneDigit(clock.hour), oneDigit(sub(clock.hour, 12))), 0)
  const face = { weight: 420 } as const
  const label = { family: 'mono', weight: 500, case: 'upper' } as const
  // The date under the time, centred as one line: a three-letter weekday and a one- or two-digit day either side of a
  // small gap, so the pair moves by half the difference in their widths.
  const dateSize = round(size * 0.065), advance = dateSize * MONO_ADVANCE
  const dateShift = select(compare('lt', clock.day, 10), round(advance), round(advance / 2))
  const marks: V3SceneMark[] = [
    arc([c, c], track, 0, 360, 'groove', 5),
    group([arc([c, c], track, add(mul(rise, 15), 90), mul(sub(set, rise), 15), 'warm', 5, { cap: 'round' })], { opacity: 0.6 }),
    ...Array.from({ length: 24 }, (_, i) => group([line(...at(i, r - (i % 6 ? 5 : 9)), ...at(i, r - 1), i % 6 ? 1 : 1.6, 'quiet', { cap: 'round' })],
      { opacity: i % 6 ? 0.35 : 0.8 })),
    group([
      sceneText([c - 2, timeY], clock.hours, timeSize, 'ink', { ...face, anchor: 'end' }),
      sceneText([c, timeY], ':', timeSize, 'ink', { ...face, anchor: 'middle', caseForms: true }),
      sceneText([c + 2, timeY], clock.minutes, timeSize, 'ink', { ...face, anchor: 'start' }),
    ], { transforms: [transform('translate', shift, 0)] }),
    group([
      sceneText([c - 1.6, round(c + 25.2)], clock.weekday, dateSize, 'quiet', { ...label, anchor: 'end' }),
      sceneText([c + 1.6, round(c + 25.2)], clock.day, dateSize, 'quiet', { ...label, anchor: 'start' }),
    ], { transforms: [transform('translate', dateShift, 0)] }),
    quiet(sceneText([c, c - r + 23.5], '12', 7, 'quiet', { family: 'mono', anchor: 'middle' }),
      sceneText([c, c + r - 23.5], '00', 7, 'quiet', { family: 'mono', anchor: 'middle' })),
    glide(group([group(disc(6.5, 11), { transforms: [transform('translate', c, c - track)] })], { rotate: [add(mul(now, 15), 180), c, c] })),
  ]
  return frameScene(scene([size, size], marks, { equivalent: clock.shortTime, cadence: 'minute' }), size, size)
}

// 4x2: the sun's path. Its height follows a cosine around solar noon, so the curve keeps its shape all year and only
// slides with noon; the horizon rises and falls with the length of the day.
function curve(width: number, h: number): V3Node {
  // The day runs between the sun's radius in from each end, so the sun stays whole at midnight: a scene clips to its box.
  const inset = 6, w = width - 2 * inset
  const top = 8, depth = h - 22
  const X = (hour: V3SceneNumber) => add(inset, mul(hour, w / 24))
  const daylight = mul(sub(set, rise), w / 24)
  const horizon = sub(top + depth / 2, mul(depth / 2, cosDeg(mul(sub(set, rise), 7.5))))
  // One cosine period either side of noon, at the origin; the group slides it to today's noon.
  const points = Array.from({ length: 97 }, (_, i) => {
    const hour = i / 2 - 24
    return [round(inset + hour / 24 * w), round(top + depth * (1 - Math.cos(hour * 15 * Math.PI / 180)) / 2)] as const
  })
  const wave = points.map(([x, y], i) => [i ? 'L' : 'M', x, y] as ['M' | 'L', number, number])
  const atNoon = (...children: V3SceneMark[]) => group(children, { transforms: [transform('translate', mul(add(rise, set), w / 48), 0)] })
  // Height above the curve's floor: cos(15° × (now − noon)), with the angle kept flat for the expression depth limit.
  const sunY = sub(top + depth / 2, mul(depth / 2, cosDeg(sub(div(clock.minuteOfDay, 4), mul(add(rise, set), 7.5)))))
  const marks: V3SceneMark[] = [
    group([atNoon(path([...wave, ['L', points.at(-1)![0], h], ['L', points[0]![0], h], ['Z']], { fill: 'glow' }))], { clip: 'day' }),
    group([atNoon(path(wave, { stroke: 2.2, paint: 'quiet', cap: 'round' }))], { opacity: 0.3, clip: 'frame' }),
    group([atNoon(path(wave, { stroke: 2.2, paint: 'warm', cap: 'round' }))], { opacity: 0.55, clip: 'daylight' }),
    group([line(0, horizon, width, horizon, 1, 'quiet')], { opacity: 0.5 }),
    quiet(
      sceneText([sub(X(rise), 1), h - 2.7], '↑', 7, 'quiet', { family: 'mono', anchor: 'end' }),
      sceneText([add(X(rise), 1), h - 2.7], sun.riseTime, 7, 'quiet', { family: 'mono', anchor: 'start', case: 'upper' }),
      sceneText([sub(X(set), 1), h - 2.7], '↓', 7, 'quiet', { family: 'mono', anchor: 'end' }),
      sceneText([add(X(set), 1), h - 2.7], sun.setTime, 7, 'quiet', { family: 'mono', anchor: 'start', case: 'upper' }),
    ),
    glide(group(disc(5.5, 10), { transforms: [transform('translate', X(now), sunY)] })),
  ]
  return frameScene(scene([width, h], marks, {
    equivalent: clock.shortTime, cadence: 'minute',
    paints: { glow: { type: 'linear', from: [0, top], to: [0, top + depth], stops: [[0, 'warm', 0.22], [1, 'warm', 0]] } },
    clips: {
      frame: { type: 'rect', x: 0, y: 0, width, height: h },
      daylight: { type: 'rect', x: X(rise), y: 0, width: daylight, height: h },
      day: { type: 'rect', x: X(rise), y: 0, width: daylight, height: horizon },
    },
  }), width, h)
}

// No gap between the caption lines: their line height already spaces them, and the 4x2 needs the height for the curve.
const sunCaptions = stack({ axis: 'vertical', align: 'end', gap: 0 },
  stack({ axis: 'horizontal', gap: 4 }, caption(clock.weekdayLong), caption(clock.day)),
  when(stack({ axis: 'vertical', align: 'end', gap: 0 },
    stack({ axis: 'horizontal', gap: 4 }, paint(caption('Sunset'), 'warm'), paint(caption(sun.setTime), 'warm')),
    stack({ axis: 'horizontal', gap: 4 }, level(caption(sun.untilNext), 'tertiary'), level(caption('left'), 'tertiary'))),
  { field: sun.daylight, equals: true }),
  when(stack({ axis: 'vertical', align: 'end', gap: 0 },
    stack({ axis: 'horizontal', gap: 4 }, caption('Sunrise'), caption(sun.riseTime)),
    stack({ axis: 'horizontal', gap: 4 }, level(caption('in'), 'tertiary'), level(caption(sun.untilNext), 'tertiary'))),
  { field: sun.daylight, equals: false }))

const header = (...children: V3Node[]) => stack({ axis: 'horizontal', justify: 'between', align: 'start', gap: 3 }, ...children)
const column = (...children: V3Node[]) => stack({ axis: 'vertical', justify: 'between', gap: 0, fill: true }, ...children)
/** A fixed-width scene centred across the tile, so the few units a wider zoom adds fall evenly either side. */
const centred = (node: V3Node) => stack({ axis: 'horizontal', justify: 'center' }, node)

// Scene widths fit the real tile's inside (cols × 80 − 8 − 28 units, a little less at 75% zoom), not the mock's 80-unit
// cells. The 2x1 is only 44 units tall inside the regular inset, so it takes a shallower one top and bottom.
export default widget('haku.day-dial', '1.0.0', 'Day dial', [], {
  // A 12-hour sunrise or sunset ("↑ 6:58 AM") is three characters longer, so the time steps down beside it.
  '2x1': { padding: { vertical: 11, start: 14, end: 14 }, root: column(header(
    when(time(24, 400), { field: clock.h12, equals: false }), when(time(20, 400), { field: clock.h12, equals: true }),
    when(stack({ axis: 'horizontal', gap: 2 }, paint(caption('↓'), 'warm'), paint(caption(sun.setTime), 'warm')), { field: sun.daylight, equals: true }),
    when(stack({ axis: 'horizontal', gap: 2 }, caption('↑'), caption(sun.riseTime)), { field: sun.daylight, equals: false })),
  centred(ruler(122, 28))) },
  '2x2': { padding: 'tight', root: stack({ axis: 'vertical', align: 'center', justify: 'center', fill: true }, dial(140)) },
  // On a 12-hour clock the AM/PM beside the time and the longer "Sunrise 6:58 AM" caption need room, so the time steps down.
  '4x2': column(header(when(time(52, 350), { field: clock.h12, equals: false }),
    when(modify(time(46, 350), dayPeriod(11, 5)), { field: clock.h12, equals: true }), sunCaptions), centred(curve(282, 70))),
}, { label: textSetting('Name', 'Day dial'), hourCycle: hourCycleSetting(), background: backgroundSetting() }, palette)
