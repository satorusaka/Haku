import { backgroundSetting, circle, line, sceneText, textSetting, widget } from 'haku-sdk/widgets'
import { dropped, each, face, faded, palette, raisedDial, raisedEdge, themed, tick, toward, turned, vertical } from './analog.ts'

// Duet clock (HAK-677): the hour and the minutes on a dial each, one over the other or side by side. The hours are on the
// key colour.

const R = 64
type Point = [x: number, y: number]
const rounded = { family: 'rounded', weight: 620 } as const
const bar = ([x, y]: Point, length: number, width: number, paint: string) => line(x, y, x, y - length, width, paint, { cap: 'round' })

const dials = (width: number, height: number, hours: Point, minutes: Point) => face(width, height, [
  ...raisedDial(...hours, R, 'accent', 'hoursEdge'), circle(hours, R - 0.5, 'sheen'),
  ...each(12, i => sceneText(toward(...hours, (i + 1) * 30, 50), String(i + 1), 13.5, 'onKey', rounded)),
  faded(0.3, dropped('hour', ...hours, 2.4, 1.8, bar(hours, 30, 7, 'black'))), turned('hour', ...hours, bar(hours, 30, 7, 'onKey')),
  circle(hours, 6.5, 'onKey'), circle(hours, 2, 'accent'),
  ...raisedDial(...minutes, R, 'dial', 'minutesEdge'),
  ...each(60, i => tick(...minutes, i * 6, i % 5 ? 56 : 53, 59, i % 5 ? 0.8 : 1.8, i % 5 ? 'tick' : 'ink', 'round')),
  ...['60', '15', '30', '45'].map((label, i) => sceneText(toward(...minutes, i * 90, i % 2 ? 39 : 42), label, 13.5, 'ink', rounded)),
  dropped('minute', ...minutes, 2.6, 1.8, bar(minutes, 46, 4.4, 'shade')), turned('minute', ...minutes, bar(minutes, 46, 4.4, 'ink')),
  circle(minutes, 5, 'ink'), circle(minutes, 1.8, 'accent'),
], { paints: {
  hoursEdge: raisedEdge(hours[1], R), minutesEdge: raisedEdge(minutes[1], R), dial: vertical(minutes[1] - R, minutes[1] + R, [0, 'dialHigh'], [1, 'dialLow']),
  sheen: vertical(hours[1] - R, hours[1] + R, [0, 'white', themed(0.08, 0.16)], [0.5, 'white', 0], [0.5, 'black', 0], [1, 'black', themed(0.14, 0.1)]),
} })

export default widget('haku.duet-clock', '1.0.0', 'Duet clock', [], {
  '2x4': dials(152, 312, [76, 77], [76, 235]),
  '4x2': dials(312, 152, [77, 76], [235, 76]),
}, { label: textSetting('Name', 'Duet clock'), background: backgroundSetting() }, {
  ...palette, onKey: { light: '#fff7f3', dark: '#1a100c' }, tick: { light: '#85878d', dark: '#7d828b' },
  dialHigh: { light: '#ffffff', dark: '#35363b' }, dialLow: { light: '#efefed', dark: '#242529' },
})
