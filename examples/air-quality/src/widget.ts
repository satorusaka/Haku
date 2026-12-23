import { caption, input, preview, stack, value, widget } from 'haku-sdk/widgets'

const level = input('level', 'sensor.number.v1')

const base = widget('demo.air-quality.level', '1.0.0', 'Air quality', [level], {
  '2x2': stack({ axis: 'vertical', align: 'start', gap: 2 },
    caption('Air quality'),
    value(level.field('value'), { scale: 'l', unit: level.field('unit'), unitStyle: 'compact', digits: 0, fallback: '—' }),
  ),
})

// Made-up data, for the catalog and `haku preview`.
export default preview(base, { reports: { level: { value: 12, unit: 'µg/m³', digits: 0 } } })
