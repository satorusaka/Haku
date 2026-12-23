import { caption, icon, input, stack, status, value, when, widget, preview } from 'haku-sdk/widgets'
import { moment } from './samples.ts'

// Doc 27: the host already fades the tile when the sensor is stale or unavailable. This widget also says when it last
// heard from the sensor, in its own caption style, by reading the optional read-only `$status` scope.
const sensor = input('sensor', 'sensor.number.v1')
const reading = value(sensor.field('value'), { unit: sensor.field('unit'), unitStyle: 'compact', fallback: '—', scale: 's', typography: { weight: 'thin' } })
const heading = stack({ axis: 'horizontal', align: 'center', justify: 'between', gap: 6 }, caption('Outdoor'), icon('device_thermostat', undefined, 14))
// Shown only while the data is old and the host knows when it last arrived.
const lastHeard = when(
  stack({ axis: 'horizontal', align: 'center', gap: 4 }, caption('Updated'), value(status('asOf'), { format: 'time' })),
  { field: status('stale'), equals: true }, { field: status('asOf'), present: true },
)

const base = widget('examples.last-heard', '1.0.0', 'Last heard', [sensor], {
  '2x2': stack({ axis: 'vertical', justify: 'between', align: 'stretch', fill: true }, heading, reading, lastHeard),
})

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, reports: { sensor: { value: 22.8, digits: 1, unit: '°C' } } })
