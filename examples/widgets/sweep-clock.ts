import { backgroundSetting, circle, group, line, textSetting, widget } from 'haku-sdk/widgets'
import { dropped, each, face, faded, palette, ring, sunkEdge, toward, turned } from './analog.ts'

// Sweep clock (HAK-677): the minute hand leaves a trail of the key colour that fades over the hour behind it.

const X = 76, Y = 76, R = 62
const hour = (paint: string) => [line(X, Y - 13, X, Y - 34, 6.4, paint), line(X, Y, X, Y - 14, 2, paint)]

export default widget('haku.sweep-clock', '1.0.0', 'Sweep clock', [], {
  '2x2': face(152, 152, [
    circle([X, Y], R + 3, 'well'), ring(X, Y, R + 3, 'edge'),
    // The hand's glow spills ahead of it. The trail starts dark right behind the hand's far side and is full at the hand.
    group([turned('minute', X, Y, faded(0.7, line(X, Y, X, Y - R, 2.4, 'accent')))], { blur: 5 }),
    turned('minute', X, Y, circle([X, Y], R, 'trail')),
    faded(0.5, ...each(12, i => i).filter(i => i % 3).map(i => circle(toward(X, Y, i * 30, 53.5), 1.1, 'ink'))),
    ...each(4, i => circle(toward(X, Y, i * 90, 53.5), 1.9, 'ink')),
    turned('minute', X, Y, line(X, Y, X, Y - R + 1.2, 2.4, 'beam')),
    dropped('hour', X, Y, 2, 1.8, ...hour('shade')), turned('hour', X, Y, ...hour('ink')), circle([X, Y], 4, 'ink'), circle([X, Y], 1.5, 'hole'),
  ], { paints: {
    edge: sunkEdge(Y, R + 3),
    trail: { type: 'angular', center: [X, Y], start: -90, stops: [[0, 'accent', 0], [0.17, 'accent', 0], [0.45, 'accent', 0.12], [0.7, 'accent', 0.38], [0.87, 'accent', 0.68], [1, 'accent', 0.95]] },
  } }),
}, { label: textSetting('Name', 'Sweep clock'), background: backgroundSetting() }, {
  ...palette, well: { light: '#dcdcd8', dark: '#121316' }, beam: { light: '#101214', dark: '#fff6f0' },
})
