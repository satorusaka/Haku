import {
  type WidgetNode, type WidgetSceneMark, type WidgetSceneNumber, add, arc, backgroundSetting, hourCycleSetting, textSetting, caption, circle, clock, coalesce, compare, cosDeg,
  div, frame, glide, group, level, line, modify, mul, paint, path, rect, scale, scene, sceneSize, sceneText, select, stack, sub, sun, text,
  transform, value, when, widget,
} from 'haku-sdk/widgets'
import { MONO_ADVANCE, TERTIARY, dayPeriod, frameScene, pageCaption, pageInset, pageLayouts, palette } from './clock-date.ts'
import { complicationDials, places } from './complication-line.ts'

// Day dial (HAK-273): the day as a 24-hour picture with the sun on it. 2x1 is a ruler, 2x2 a dial with noon at the top
// and midnight at the bottom, 4x2 the sun's path over the horizon. The daylight span is one even warm tone, the sun
// glides each minute and casts a soft shadow, and it turns neutral at night. Sunrise and sunset come from the
// household location; without one the sun still shows the time of day.

const round = (n: number) => Math.round(n * 100) / 100
type WidgetSceneCommand = Parameters<typeof path>[0][number]
const now = div(clock.minuteOfDay, 60)
const rise = coalesce(sun.riseHour, 0), set = coalesce(sun.setHour, 0)
const quiet = (...children: WidgetSceneMark[]) => group(children, { opacity: TERTIARY })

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
const time = (size: number, weight: number): WidgetNode => stack({ axis: 'horizontal', gap: 0 },
  value(clock.hours, { typography: { size, weight, trim: 'cap' } }),
  text(':', 'body', { size, weight, trim: 'cap', caseForms: true }),
  value(clock.minutes, { typography: { size, weight, trim: 'cap' } }))

/**
 * A drawing as wide as its box and `height` units tall at its foot: a fill scene, which draws in layout units so ticks,
 * the sun and labels keep their size at every zoom while the width follows the tile (the narrowest tiles are a few
 * units under the old fixed widths, the widest a few over). It takes the column's remaining height and draws at the
 * bottom of it, as the fixed scene did under `justify: 'between'`. Marks read the width in units as `drawnWidth`.
 */
const drawnWidth = sceneSize.width
function fillScene(height: number, marks: WidgetSceneMark[], options: Omit<Parameters<typeof scene>[2], 'equivalent'> = {}): WidgetNode {
  const foot = sub(sceneSize.height, height)
  return scene('fill', [group(marks, { transforms: [transform('translate', 0, foot)] })],
    { equivalent: clock.shortTime, cadence: 'minute', ...options })
}

// 2x1: a ruler of the day with the daylight band and the sun on it.
function ruler(h: number): WidgetNode {
  // The day runs between the sun's radius in from each end, so the sun stays whole at midnight: a scene clips to its box.
  const inset = 5, hourWidth = div(sub(drawnWidth, 2 * inset), 24)
  const X = (hour: WidgetSceneNumber) => add(inset, mul(hour, hourWidth))
  return fillScene(h, [
    group([rect(X(rise), h - 13, mul(sub(set, rise), hourWidth), 5, 'warm', 2.5)], { opacity: 0.6 }),
    ...Array.from({ length: 25 }, (_, i) => group([line(X(i), h - (i % 6 ? 20 : 26), X(i), h - 16, 1, 'quiet', { cap: 'round' })],
      { opacity: i % 6 ? 0.35 : 0.8 })),
    quiet(...[0, 6, 12, 18, 24].map(i => sceneText([i === 0 ? 0 : i === 24 ? drawnWidth : X(i), h - 2.7], String(i % 24).padStart(2, '0'), 7.5,
      'quiet', { family: 'mono', anchor: i === 0 ? 'start' : i === 24 ? 'end' : 'middle' }))),
    glide(group(disc(5, 5), { transforms: [transform('translate', X(now), h - 10.5)] })),
  ])
}

// 2x2: a 24-hour dial, noon at the top. Arcs start at 3 o'clock, so an hour sits at hour × 15 + 90 degrees.
function dial(size: number): WidgetNode {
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
  const oneDigit = (hour: WidgetSceneNumber) => select(compare('gte', hour, 1), select(compare('lte', hour, 9), -digit / 2, 0), 0)
  const shift = select(clock.h12, select(compare('lt', clock.hour, 12), oneDigit(clock.hour), oneDigit(sub(clock.hour, 12))), 0)
  const face = { weight: 420 } as const
  const label = { family: 'mono', weight: 500, case: 'upper' } as const
  // The date under the time, centred as one line: a three-letter weekday and a one- or two-digit day either side of a
  // small gap, so the pair moves by half the difference in their widths.
  const dateSize = round(size * 0.065), advance = dateSize * MONO_ADVANCE
  const dateShift = select(compare('lt', clock.day, 10), round(advance), round(advance / 2))
  const marks: WidgetSceneMark[] = [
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
      sceneText([c - 1.6, round(c + size * 0.18)], clock.weekday, dateSize, 'quiet', { ...label, anchor: 'end' }),
      sceneText([c + 1.6, round(c + size * 0.18)], clock.day, dateSize, 'quiet', { ...label, anchor: 'start' }),
    ], { transforms: [transform('translate', dateShift, 0)] }),
    quiet(sceneText([c, c - r + 23.5], '12', 7, 'quiet', { family: 'mono', anchor: 'middle' }),
      sceneText([c, c + r - 23.5], '00', 7, 'quiet', { family: 'mono', anchor: 'middle' })),
    glide(group([group(disc(6.5, 11), { transforms: [transform('translate', c, c - track)] })], { rotate: [add(mul(now, 15), 180), c, c] })),
  ]
  return frameScene(scene([size, size], marks, { equivalent: clock.shortTime, cadence: 'minute' }), size, size)
}

// 4x2: the sun's path. Its height follows a cosine around solar noon, so the curve keeps its shape all year and only
// slides with noon; the horizon rises and falls with the length of the day.
function curve(h: number, m = 1): WidgetNode {
  // `m` scales the marks (labels, sun, stroke) for Full Page, where the curve spans a whole page.
  const top = 8 * m, depth = h - 22 * m
  const horizon = sub(top + depth / 2, mul(depth / 2, cosDeg(mul(sub(set, rise), 7.5))))
  // Height above the curve's floor: cos(15° × (now − noon)), with the angle kept flat for the expression depth limit.
  const sunY = sub(top + depth / 2, mul(depth / 2, cosDeg(sub(div(clock.minuteOfDay, 4), mul(add(rise, set), 7.5)))))
  // The day runs between the sun's radius in from each end, so the sun stays whole at midnight: a scene clips to its box.
  const inset = 6 * m, hourWidth = div(sub(drawnWidth, 2 * inset), 24)
  const X = (hour: WidgetSceneNumber) => add(inset, mul(hour, hourWidth))
  const daylight = mul(sub(set, rise), hourWidth)
  // One cosine period either side of noon, at the origin; the group slides it to today's noon. Each quarter period is
  // one cubic, its handles on the cosine's slope (Hermite), which keeps the package small: a polyline cost ~60 KB a layout.
  const yAt = (hour: number) => round(top + depth * (1 - Math.cos(hour * 15 * Math.PI / 180)) / 2)
  const slope = (hour: number) => depth / 2 * Math.sin(hour * 15 * Math.PI / 180) * 15 * Math.PI / 180
  const ends = Array.from({ length: 9 }, (_, i) => i * 6 - 24)
  const wave: WidgetSceneCommand[] = [['M', X(ends[0]!), yAt(ends[0]!)], ...ends.slice(1).map((hour): WidgetSceneCommand => {
    const from = hour - 6
    return ['C', X(from + 2), round(yAt(from) + slope(from) * 2), X(hour - 2), round(yAt(hour) - slope(hour) * 2), X(hour), yAt(hour)]
  })]
  const first = ends[0]!, last = ends.at(-1)!
  const atNoon = (...children: WidgetSceneMark[]) => group(children, { transforms: [transform('translate', mul(add(rise, set), div(hourWidth, 2)), 0)] })
  return fillScene(h, [
    group([atNoon(path([...wave, ['L', X(last), h], ['L', X(first), h], ['Z']], { fill: 'glow' }))], { clip: 'day' }),
    group([atNoon(path(wave, { stroke: 2.2 * m, paint: 'quiet', cap: 'round' }))], { opacity: 0.3, clip: 'frame' }),
    group([atNoon(path(wave, { stroke: 2.2 * m, paint: 'warm', cap: 'round' }))], { opacity: 0.55, clip: 'daylight' }),
    group([line(0, horizon, drawnWidth, horizon, m, 'quiet')], { opacity: 0.5 }),
    quiet(
      sceneText([sub(X(rise), m), h - 2.7 * m], '↑', 7 * m, 'quiet', { family: 'mono', anchor: 'end' }),
      sceneText([add(X(rise), m), h - 2.7 * m], sun.riseTime, 7 * m, 'quiet', { family: 'mono', anchor: 'start', case: 'upper' }),
      sceneText([sub(X(set), m), h - 2.7 * m], '↓', 7 * m, 'quiet', { family: 'mono', anchor: 'end' }),
      sceneText([add(X(set), m), h - 2.7 * m], sun.setTime, 7 * m, 'quiet', { family: 'mono', anchor: 'start', case: 'upper' }),
    ),
    glide(group(disc(5.5 * m, 10 * m), { transforms: [transform('translate', X(now), sunY)] })),
  ], {
    paints: { glow: { type: 'linear', from: [0, top], to: [0, top + depth], stops: [[0, 'warm', 0.22], [1, 'warm', 0]] } },
    // In the drawing's units: the groups they clip sit inside its scaled group.
    clips: {
      frame: { type: 'rect', x: 0, y: 0, width: drawnWidth, height: h },
      daylight: { type: 'rect', x: X(rise), y: 0, width: daylight, height: h },
      day: { type: 'rect', x: X(rise), y: 0, width: daylight, height: horizon },
    },
  })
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

const header = (...children: WidgetNode[]) => stack({ axis: 'horizontal', justify: 'between', align: 'start', gap: 3 }, ...children)
const column = (...children: WidgetNode[]) => stack({ axis: 'vertical', justify: 'between', gap: 0, fill: true }, ...children)

// The ruler and the curve span the tile's inside, which runs from a few units under the mock's cols × 80 − 8 − 28 on the
// smallest grids to a few over on the largest. The 2x1 is only 44 units tall inside the regular inset, so it takes a
// shallower one top and bottom.
/** The page's time; on a 12-hour clock a step smaller with AM/PM beside it. Value text stops at 200. */
const pageTime = (k: number, size: number, h12: number) => stack({ axis: 'horizontal', gap: 0 },
  when(time(Math.min(200, Math.round(size * k)), 300), { field: clock.h12, equals: false }),
  when(modify(time(Math.min(200, Math.round(h12 * k)), 300), dayPeriod(Math.round(20 * k), Math.round(10 * k))), { field: clock.h12, equals: true }))
/** The day and the next sunset (by day) or sunrise (by night) in mono capitals. */
const pageSun = (k: number, align: 'start' | 'end') => {
  const cap = (field: Parameters<typeof text>[0]) => pageCaption(field, 20 * k), gap = Math.round(8 * k)
  return stack({ axis: 'vertical', align, gap: Math.round(4 * k) },
    stack({ axis: 'horizontal', gap }, cap(clock.weekdayLong), cap(clock.day)),
    when(stack({ axis: 'horizontal', gap }, paint(cap('Sunset'), 'warm'), paint(cap(sun.setTime), 'warm')), { field: sun.daylight, equals: true }),
    when(stack({ axis: 'horizontal', gap }, cap('Sunrise'), cap(sun.riseTime)), { field: sun.daylight, equals: false }))
}

/** The time and the sun, with the complications under them. */
const pageHead = (k: number, time: WidgetNode, gap: number) => modify(stack({ axis: 'vertical', align: 'stretch', gap: Math.round(20 * k) }, time,
  complicationDials(3, k, { justify: 'start', gap })), frame({ width: 'fill' }))

export default widget('haku.day-dial', '1.0.0', 'Day dial', [], {
  // A 12-hour sunrise or sunset ("↑ 6:58 AM") is three characters longer, so the time steps down beside it.
  '2x1': { padding: { vertical: 11, start: 14, end: 14 }, root: column(header(
    when(time(24, 400), { field: clock.h12, equals: false }), when(time(20, 400), { field: clock.h12, equals: true }),
    when(stack({ axis: 'horizontal', gap: 2 }, paint(caption('↓'), 'warm'), paint(caption(sun.setTime), 'warm')), { field: sun.daylight, equals: true }),
    when(stack({ axis: 'horizontal', gap: 2 }, caption('↑'), caption(sun.riseTime)), { field: sun.daylight, equals: false })),
  ruler(28)) },
  '2x2': { padding: 'tight', root: stack({ axis: 'vertical', align: 'center', justify: 'center', fill: true }, dial(140)) },
  // On a 12-hour clock the AM/PM beside the time and the longer "Sunrise 6:58 AM" caption need room, so the time steps down.
  '4x2': column(header(when(time(52, 350), { field: clock.h12, equals: false }),
    when(modify(time(46, 350), dayPeriod(11, 5)), { field: clock.h12, equals: true }), sunCaptions), curve(70)),
  // Full Page: the 4x2's sun path across the page under a large time, its marks scaled up with the page.
  ...pageLayouts(k => ({ padding: pageInset(k, 32, 48), root: column(
    pageHead(k, header(pageTime(k, 120, 104), pageSun(k, 'end')), 44), curve(Math.round(170 * k), 2 * k)) }),
    k => ({ padding: pageInset(k, 48, 36), root: column(
      pageHead(k, stack({ axis: 'vertical', align: 'start', gap: Math.round(14 * k) }, pageTime(k, 104, 92), pageSun(k, 'start')), 32), curve(Math.round(220 * k), 2 * k)) })),
}, { label: textSetting('Name', 'Day dial'), hourCycle: hourCycleSetting(), background: backgroundSetting() }, palette, undefined, places(3))
