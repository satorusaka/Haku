import { type WidgetSceneMark, backgroundSetting, circle, group, path, sceneText, textSetting, widget } from 'haku-sdk/widgets'
import { dayLine, dropped, each, face, faded, palette, round, themed, tick, toward, turned, vertical } from './analog.ts'

// Rail clock (HAK-677): a rectangular dial with a railway minute track around its edge, tall figures that follow the shape,
// and sword hands in the key colour.

const W = 312, H = 232, X = W / 2, Y = H / 2
type Commands = Parameters<typeof path>[0]

/** A rounded rectangle `inset` from the tile's edges. */
const frame = (inset: number, radius: number): Commands => {
  const right = W - inset, bottom = H - inset, c = round(radius * 0.4477)
  return [
    ['M', inset + radius, inset], ['L', right - radius, inset], ['C', right - c, inset, right, inset + c, right, inset + radius],
    ['L', right, bottom - radius], ['C', right, bottom - c, right - c, bottom, right - radius, bottom],
    ['L', inset + radius, bottom], ['C', inset + c, bottom, inset, bottom - c, inset, bottom - radius],
    ['L', inset, inset + radius], ['C', inset, inset + c, inset + c, inset, inset + radius, inset], ['Z'],
  ]
}
/** How far that frame's edge is from the centre along a clock angle, round its corners too. */
const toFrame = (inset: number, radius: number, degrees: number) => {
  const a = degrees * Math.PI / 180, s = Math.abs(Math.sin(a)), c = Math.abs(Math.cos(a)), w = X - inset, h = Y - inset
  const straight = Math.min(s > 1e-9 ? w / s : Infinity, c > 1e-9 ? h / c : Infinity)
  if (straight * s <= w - radius || straight * c <= h - radius) return straight
  const px = w - radius, py = h - radius, along = px * s + py * c
  return along + Math.sqrt(along * along - (px * px + py * py - radius * radius))
}
const OUTER = [12, 17] as const, INNER = [19, 11] as const
// Each tick overshoots the track, and the track clips it, so its ends follow the rails.
const sleeper = (minute: number) => tick(X, Y, minute * 6, toFrame(...INNER, minute * 6) - 3, toFrame(...OUTER, minute * 6) + 3,
  minute % 5 ? 0.8 : 4, minute % 5 ? 'secondary' : 'accent')

/** A sword hand, with a facet either side of its middle. */
const sword = (length: number, width: number, left: string, right: string) => ([[-width, left], [width, right]] as const).map(([side, paint]) =>
  path([['M', round(X + side * 0.42), Y], ['L', X + side, round(Y - length * 0.62)], ['L', X, Y - length], ['L', X, Y], ['Z']], { fill: paint }))
const hand = (unit: 'hour' | 'minute', length: number, width: number, drop: number): WidgetSceneMark[] => {
  const [left, right] = sword(length, width, 'white', 'black')
  return [
    dropped(unit, X, Y, drop, 1.6, ...sword(length, width, 'shade', 'shade')),
    turned(unit, X, Y, ...sword(length, width, 'accent', 'accent'), faded(0.28, left!), faded(0.14, right!)),
  ]
}

export default widget('haku.rail-clock', '1.0.0', 'Rail clock', [], {
  '4x3': face(W, H, [
    path(frame(...INNER), { fill: 'panel' }),
    faded(0.75, path(frame(...OUTER), { stroke: 0.8, paint: 'secondary' }), path(frame(...INNER), { stroke: 0.8, paint: 'secondary' })),
    group([faded(0.75, ...each(60, i => i).filter(i => i % 5).map(sleeper)), ...each(12, i => sleeper(i * 5))], { clip: 'track' }),
    ...each(12, i => sceneText(toward(X, Y, (i + 1) * 30, toFrame(39, 0, (i + 1) * 30)), String(i + 1), 33.5, 'ink', { weight: 560, width: 32 })),
    dayLine(X, Y + 38, 10.5),
    ...hand('hour', 47, 5.4, 2), ...hand('minute', 74, 4.2, 2.6), circle([X, Y], 5.2, 'accent'), circle([X, Y], 1.7, 'hole'),
  ], {
    paints: { panel: vertical(19, H - 19, [0, 'white', themed(0, 0.055)], [1, 'white', themed(0.75, 0)]) },
    clips: { track: { type: 'path', commands: [...frame(...OUTER), ...frame(...INNER)], fillRule: 'evenodd' } },
  }),
}, { label: textSetting('Name', 'Rail clock'), background: backgroundSetting() }, palette)
