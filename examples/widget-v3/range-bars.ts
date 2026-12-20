import { chart, fit, historyInput, plot, setting, stack, value, widget, windowTime, preview } from '@haku/sdk/v3'
import { colourOf, fixedScale, heading, metricPalette, metricSettings, noteText, reading } from './bar-parts.ts'
import { moment, bedroomDays } from './samples.ts'

// Range bars (Chart Widgets C, HAK-488): each of the last seven days from its low to its high, from envelope history,
// such as a room's temperature, a humidity or a daily power range. Past days in the metric's muted mix, today in full
// with a ringed dot at the latest reading. The hero number is the latest reading; today's low and high sit at the right.
const sensor = historyInput('sensor', 'history.envelope.v1', { window: 'local7d', resolution: 'day', maxItems: 7 })
const settings = metricSettings('Bedroom', 'device_thermostat', 'violet', 1)
const unit = sensor.field('unit')
const digits = setting(settings, 'digits')

const ranges = chart({
  sources: { d: sensor.series }, scales: { x: windowTime(), y: fit(undefined, { minSpan: 4, ...fixedScale(settings) }) }, axes: ['x'], currentLabel: 'pill', summary: 'extrema',
}, plot.bar('d', { x: 'start', x2: 'end', y: 'min.value', y2: 'max.value', paint: colourOf(settings), width: 14, cornerRadius: 'capsule',
  track: true, emphasis: 'current', currentDot: 'last.value' }))

const today = stack({ axis: 'vertical', align: 'end', gap: 2 },
  noteText('today'),
  stack({ axis: 'horizontal', align: 'baseline', gap: 3 },
    value(sensor.summary.lastMin, { digits, fallback: '—', typography: { size: 12, weight: 'medium' } }),
    noteText('–'),
    value(sensor.summary.lastMax, { unit, unitStyle: 'compact', digits, fallback: '—', typography: { size: 12, weight: 'medium' } })))

const base = widget('demo.range-bars', '1.0.0', 'Range bars', [sensor], {
  '4x2': stack({ axis: 'vertical', align: 'stretch', gap: 6, fill: true },
    stack({ axis: 'horizontal', align: 'start', justify: 'between', gap: 8 },
      stack({ axis: 'vertical', align: 'stretch', gap: 4 }, heading(settings, '7 days'), reading(settings, sensor.summary.latest, unit, 34)),
      today,
    ),
    ranges,
  ),
}, settings, metricPalette)

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, reports: { sensor: bedroomDays() } })
