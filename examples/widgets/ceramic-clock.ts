import { backgroundSetting, circle, line, rect, textSetting, widget } from 'haku-sdk/widgets'
import { dropped, each, face, faded, palette, raisedDial, raisedEdge, round, seconds, tick, turned, vertical } from './analog.ts'

// Ceramic clock (HAK-677): a glazed white dial, white in the dark theme too, with a sweeping second hand in the key colour.

const X = 76, Y = 76, R = 65
const bar = (length: number, width: number, tail: number, paint: string) => rect(round(X - width / 2), Y - length, width, length + tail, paint, width / 2)

export default widget('haku.ceramic-clock', '1.0.0', 'Ceramic clock', [], {
  '2x2': face(152, 152, [
    ...raisedDial(X, Y, R, 'dial', 'edge'), circle([X, Y], R - 1, 'gloss'),
    ...each(60, i => i).filter(i => i % 5).map(i => tick(X, Y, i * 6, 57.5, 60, 0.7, 'mark')),
    ...each(11, i => i + 1).map(i => tick(X, Y, i * 30, i % 3 ? 51 : 48, 60, i % 3 ? 1.7 : 2.2, 'graphite')),
    // 12 is a pair of bars.
    rect(X - 3.5, Y - 60, 2.3, 12, 'graphite'), rect(X + 1.2, Y - 60, 2.3, 12, 'graphite'),
    faded(0.34, dropped('hour', X, Y, 1.8, 1.5, bar(33, 4.6, 8, 'black')), dropped('minute', X, Y, 2.4, 1.5, bar(50, 3.2, 9, 'black'))),
    turned('hour', X, Y, bar(33, 4.6, 8, 'graphite')), turned('minute', X, Y, bar(50, 3.2, 9, 'graphite')),
    seconds(X, Y, line(X, Y + 15, X, Y - 54, 1.3, 'accent'), circle([X, Y + 12], 2.9, 'accent')), circle([X, Y], 3.6, 'accent'), circle([X, Y], 1.1, 'graphite'),
  ], { paints: {
    dial: vertical(Y - R, Y + R, [0, 'glazeHigh'], [1, 'glazeLow']), edge: raisedEdge(Y, R),
    gloss: { type: 'radial', center: [60, 38], radius: 70, stops: [[0, 'white', 0.9], [0.6, 'white', 0.2], [1, 'white', 0]] },
  } }),
}, { label: textSetting('Name', 'Ceramic clock'), background: backgroundSetting() }, {
  ...palette, graphite: { light: '#1b1c1f', dark: '#1b1c1f' }, mark: { light: '#94959a', dark: '#8e8c87' },
  glazeHigh: { light: '#ffffff', dark: '#f3f1ec' }, glazeLow: { light: '#ececea', dark: '#d3d0c9' },
})
