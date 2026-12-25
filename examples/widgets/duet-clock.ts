import { backgroundSetting, circle, line, sceneText, textSetting, widget } from 'haku-sdk/widgets'
import { dropped, each, face, faded, palette, raisedDial, raisedEdge, themed, tick, toward, turned, vertical } from './analog.ts'

// Duet clock (HAK-677): the hour and the minutes on a dial each, one over the other. The hours are on the key colour.

const X = 76, HOURS = 77, MINUTES = 235, R = 64
const rounded = { family: 'rounded', weight: 620 } as const
const bar = (y: number, length: number, width: number, paint: string) => line(X, y, X, y - length, width, paint, { cap: 'round' })

export default widget('haku.duet-clock', '1.0.0', 'Duet clock', [], {
  '2x4': face(152, 312, [
    ...raisedDial(X, HOURS, R, 'accent', 'hoursEdge'), circle([X, HOURS], R - 0.5, 'sheen'),
    ...each(12, i => sceneText(toward(X, HOURS, (i + 1) * 30, 50), String(i + 1), 13.5, 'onKey', rounded)),
    faded(0.3, dropped('hour', X, HOURS, 2.4, 1.8, bar(HOURS, 30, 7, 'black'))), turned('hour', X, HOURS, bar(HOURS, 30, 7, 'onKey')),
    circle([X, HOURS], 6.5, 'onKey'), circle([X, HOURS], 2, 'accent'),
    ...raisedDial(X, MINUTES, R, 'dial', 'minutesEdge'),
    ...each(60, i => tick(X, MINUTES, i * 6, i % 5 ? 56 : 53, 59, i % 5 ? 0.8 : 1.8, i % 5 ? 'tick' : 'ink', 'round')),
    ...['60', '15', '30', '45'].map((minutes, i) => sceneText(toward(X, MINUTES, i * 90, i % 2 ? 39 : 42), minutes, 13.5, 'ink', rounded)),
    dropped('minute', X, MINUTES, 2.6, 1.8, bar(MINUTES, 46, 4.4, 'shade')), turned('minute', X, MINUTES, bar(MINUTES, 46, 4.4, 'ink')),
    circle([X, MINUTES], 5, 'ink'), circle([X, MINUTES], 1.8, 'accent'),
  ], { paints: {
    hoursEdge: raisedEdge(HOURS, R), minutesEdge: raisedEdge(MINUTES, R), dial: vertical(MINUTES - R, MINUTES + R, [0, 'dialHigh'], [1, 'dialLow']),
    sheen: vertical(HOURS - R, HOURS + R, [0, 'white', themed(0.08, 0.16)], [0.5, 'white', 0], [0.5, 'black', 0], [1, 'black', themed(0.14, 0.1)]),
  } }),
}, { label: textSetting('Name', 'Duet clock'), background: backgroundSetting() }, {
  ...palette, onKey: { light: '#fff7f3', dark: '#1a100c' }, tick: { light: '#85878d', dark: '#7d828b' },
  dialHigh: { light: '#ffffff', dark: '#35363b' }, dialLow: { light: '#efefed', dark: '#242529' },
})
