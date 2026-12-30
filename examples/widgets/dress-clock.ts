import { type WidgetScenePaint, backgroundSetting, circle, group, line, path, rect, rotate, sceneText, textSetting, transform, widget } from 'haku-sdk/widgets'
import { dayLine, dropped, each, face, faded, palette, ring, round, seconds, sunkEdge, tick, turned, vertical } from './analog.ts'

// Dress clock (HAK-677): a dress watch across a 4x4, with a sunray dial, applied bars, serif figures at 12, 3 and 9, and the
// seconds on a small dial at 6.

const X = 156, Y = 156, R = 143
const SMALL = { y: 216, r: 29 }

/** A faceted hand: its left half catches the light and its right half is in shade. `lit` and `dark` are one for its shadow. */
const dauphine = (length: number, width: number, tail: number, lit: string, dark: string) => ([[-width, lit], [width, dark]] as const).map(([side, paint]) =>
  path([['M', X, Y - length], ['L', X + side, Y], ['L', X, Y + tail], ['Z']], { fill: paint }))

/** The bars at every hour without a figure, split along their length like the hands. Those on the left are lit on the other side. */
const bars = (shadow?: string) => [1, 2, 4, 5, 7, 8, 10, 11].map(hour => rotate(hour * 30, X, Y,
  rect(X - 2.5, Y - R + 12, 2.5, 22, shadow ?? (hour > 6 ? 'facetShade' : 'facetLit')),
  rect(X, Y - R + 12, 2.5, 22, shadow ?? (hour > 6 ? 'facetLit' : 'facetShade'))))

// Brushed metal lights up in two opposite fans, one stronger, and the brushing itself shows as fine rays.
const fan = (strength: number) => ({ light: round(strength * 0.5), dark: strength })
const sheen: WidgetScenePaint = { type: 'angular', center: [X, Y], start: -76, stops: [
  [0, 'glint', fan(0.2)], [0.1, 'glint', fan(0.07)], [0.22, 'glint', 0], [0.36, 'glint', 0], [0.44, 'glint', fan(0.05)], [0.5, 'glint', fan(0.14)],
  [0.56, 'glint', fan(0.05)], [0.64, 'glint', 0], [0.78, 'glint', 0], [0.9, 'glint', fan(0.07)], [1, 'glint', fan(0.2)],
] }
const figure = { family: 'serif', weight: 360 } as const

export default widget('haku.dress-clock', '1.0.0', 'Dress clock', [], {
  '4x4': face(312, 312, [
    circle([X, Y], R, 'dial'), circle([X, Y], R, 'sheen'),
    faded(0.03, ...each(120, i => tick(X, Y, i * 3, 10, R - 9, 0.5, 'ink'))),
    ring(X, Y, R, 'edge', 1.4),
    faded(0.7, ...each(60, i => i).filter(i => i % 5).map(i => tick(X, Y, i * 6, R - 7.5, R - 4, 0.8, 'secondary'))),
    ...each(12, i => tick(X, Y, i * 30, R - 7.5, R - 4, 1.8, 'accent')),
    // Two flat copies stand in for a blur here: a blur as wide as the dial costs four times the rest, redrawn under the second hand.
    ...[2.2, 1.2].map(drop => group(bars('shade'), { transforms: [transform('translate', 0, drop)], opacity: 0.5 })), ...bars(),
    sceneText([X, Y - R + 31], '12', 46, 'ink', figure), sceneText([X - R + 27, Y], '9', 46, 'ink', figure), sceneText([X + R - 27, Y], '3', 46, 'ink', figure),
    dayLine(X, Y - 46, 11),
    circle([X, SMALL.y], SMALL.r, 'small'), ring(X, SMALL.y, SMALL.r, 'smallEdge'),
    faded(0.75, ...each(60, i => tick(X, SMALL.y, i * 6, SMALL.r - (i % 5 ? 4.6 : 6.4), SMALL.r - 3, i % 15 ? 0.6 : 1.3, i % 15 ? 'secondary' : 'ink'))),
    seconds(X, SMALL.y, line(X, SMALL.y + 7, X, SMALL.y - 21, 1.3, 'accent')), circle([X, SMALL.y], 2.4, 'accent'),
    dropped('hour', X, Y, 4, 3, ...dauphine(74, 7.2, 13, 'shade', 'shade')), turned('hour', X, Y, ...dauphine(74, 7.2, 13, 'facetLit', 'facetShade')),
    dropped('minute', X, Y, 5, 3, ...dauphine(116, 5.6, 15, 'shade', 'shade')), turned('minute', X, Y, ...dauphine(116, 5.6, 15, 'facetLit', 'facetShade')),
    circle([X, Y], 3.2, 'hole'), circle([X, Y], 1.7, 'accent'),
  ], { paints: {
    dial: { type: 'radial', center: [X, Y - 40], radius: R + 42, stops: [[0, 'dialHigh'], [0.58, 'dialMid'], [1, 'dialLow']] },
    sheen, edge: sunkEdge(Y, R),
    small: vertical(SMALL.y - SMALL.r, SMALL.y + SMALL.r, [0, 'smallHigh'], [1, 'smallLow']), smallEdge: sunkEdge(SMALL.y, SMALL.r),
  } }),
}, { label: textSetting('Name', 'Dress clock'), background: backgroundSetting() }, {
  ...palette,
  dialHigh: { light: '#fbfbfa', dark: '#323338' }, dialMid: { light: '#f1f1ef', dark: '#232428' }, dialLow: { light: '#dededa', dark: '#17181b' },
  smallHigh: { light: '#dbdbd7', dark: '#121316' }, smallLow: { light: '#f2f2f0', dark: '#222327' },
  facetLit: { light: '#5a5d65', dark: '#ffffff' }, facetShade: { light: '#17181b', dark: '#8f949d' }, glint: { light: '#7d7f86', dark: '#ffffff' },
})
