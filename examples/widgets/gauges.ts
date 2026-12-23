import { caption, gauge, input, stack, text, value, widget, preview } from 'haku-sdk/widgets'
import { moment } from './samples.ts'

// One reading against its range (Chart Widgets I, I2 and J, HAK-486). The track always runs the whole arc or row and the
// value is drawn over it. 2×2: a ¾ gauge with the reading in its middle. 4×2: words on the left, a half gauge with its
// ends labelled on the right. 4×1 and 2×1: a tick meter. Everything sits inside the tile's inset. An example only.
const level = input('level', 'sensor.number.v1')
const options = { in: [0, 100] as [number, number], unit: '%', fallback: 'Level unavailable' }

const base = widget('examples.gauges', '1.0.0', 'Level', [level], {
  '2x2': stack({ axis: 'vertical', align: 'stretch', gap: 6, fill: true },
    caption('Humidity'),
    gauge(level.field('value'), { ...options, style: 'arc', center: { digits: 0 } }),
  ),
  '4x2': stack({ axis: 'horizontal', align: 'stretch', justify: 'between', gap: 16, fill: true },
    stack({ axis: 'vertical', align: 'start', justify: 'between', gap: 4 },
      stack({ axis: 'vertical', align: 'start', gap: 2 }, caption('Bathroom humidity'), value(level.field('value'), { scale: 'l', unit: level.field('unit'), unitStyle: 'compact', digits: 0, fallback: '—', typography: { weight: 'thin' } })),
      text('Comfortable', 'caption'),
    ),
    gauge(level.field('value'), { ...options, style: 'half', labels: ['0', '100'] }),
  ),
  '4x1': stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 6, fill: true },
    stack({ axis: 'horizontal', align: 'baseline', justify: 'between', gap: 8 }, caption('Humidity'), value(level.field('value'), { unit: '%', unitStyle: 'compact', digits: 0, fallback: '—' })),
    gauge(level.field('value'), { ...options, style: 'ticks', count: 48 }),
  ),
  '2x1': stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 6, fill: true },
    stack({ axis: 'horizontal', align: 'baseline', justify: 'between', gap: 8 }, caption('Humidity'), value(level.field('value'), { unit: '%', unitStyle: 'compact', digits: 0, fallback: '—' })),
    gauge(level.field('value'), { ...options, style: 'ticks', count: 22 }),
  ),
})

// A made-up reading for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, reports: { level: { value: 58, unit: '%', digits: 0 } } })
