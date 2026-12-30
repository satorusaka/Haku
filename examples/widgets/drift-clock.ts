import {
  backgroundSetting, circle, clock, cosDeg, glide, group, hourCycleSetting, line, mapClamp, mul, rotate, sceneText, sub, textSetting, widget,
} from 'haku-sdk/widgets'
import { each, face, faded, palette, ring, round, themed, tick, toward, vertical } from './analog.ts'

// Drift clock (HAK-677): the needle stands still and the dial turns under it, one turn in 12 hours. Most of the disc is below
// the tile, so only the hours around now show, and they fade as they leave.

const X = 156, Y = 296, R = 250
const NEEDLE = { top: 26, foot: 75 }

/** One mark every five minutes, longer at the quarter, half and full hour. */
const mark = (i: number) => {
  const length = i % 12 === 0 ? 18 : i % 6 === 0 ? 13 : i % 3 === 0 ? 9 : 5
  return tick(X, Y, i * 2.5, R - 6 - length, R - 6, i % 12 === 0 ? 2.6 : i % 6 === 0 ? 1.6 : 1.1, i % 12 === 0 ? 'ink' : 'secondary', 'round')
}
const marks = (show: (i: number) => boolean) => each(144, i => i).filter(show).map(mark)
/** An hour's figure, full strength under the needle and gone before the tile's edge cuts it. */
const hour = (h: number) => glide(rotate(h * 30, X, Y, group([
  sceneText([X, Y - R + 62], String(h), 58, 'ink', { family: 'rounded', weight: 640, width: 86, roundness: 40 }),
], { opacity: mapClamp(cosDeg(sub(clock.hourAngle, h * 30)), round(Math.cos(44 * Math.PI / 180)), round(Math.cos(13 * Math.PI / 180)), 0, 1) })))

export default widget('haku.drift-clock', '1.0.0', 'Drift clock', [], {
  '4x3': face(312, 232, [
    group([circle([X, Y - 1], R, 'shade')], { blur: 6 }), circle([X, Y], R, 'disc'), ring(X, Y, R - 0.5, 'edge'), circle([X, Y], R, 'glow'),
    glide(rotate(mul(clock.hourAngle, -1), X, Y,
      faded(0.5, ...marks(i => i % 6 !== 0)), faded(0.85, ...marks(i => i % 12 === 6)), ...marks(i => i % 12 === 0),
      ...each(12, i => hour(i + 1)))),
    group([faded(0.6, line(X, NEEDLE.top, X, NEEDLE.foot, 3, 'accent'))], { blur: 4 }),
    line(X, NEEDLE.top, X, NEEDLE.foot, 2.6, 'accent', { cap: 'round' }), circle(toward(X, NEEDLE.top, 0, 2), 5.6, 'accent'), circle(toward(X, NEEDLE.top, 0, 2), 2, 'hole'),
    sceneText([X, 193], clock.shortTime, 20, 'ink', { family: 'mono', weight: 'medium', caseForms: true }),
  ], { paints: {
    disc: vertical(46, 232, [0, 'discHigh'], [0.5, 'discMid'], [1, 'discLow']), edge: vertical(46, 232, [0, 'white', themed(1, 0.2)], [1, 'white', themed(1, 0.2)]),
    glow: { type: 'radial', center: [X, 60], radius: 110, stops: [[0, 'accent', themed(0.07, 0.17)], [1, 'accent', 0]] },
  } }),
}, { label: textSetting('Name', 'Drift clock'), hourCycle: hourCycleSetting(), background: backgroundSetting() }, {
  ...palette, discHigh: { light: '#ffffff', dark: '#323338' }, discMid: { light: '#f1f1ef', dark: '#212226' }, discLow: { light: '#e9e9e6', dark: '#1b1c1f' },
})
