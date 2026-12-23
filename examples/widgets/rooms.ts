import { caption, categories, chart, fit, input, plot, stack, widget, preview } from 'haku-sdk/widgets'
import { moment } from './samples.ts'

// Rooms side by side (Chart Widgets N2, HAK-484): one column per bound sensor on a category scale, named under its bar,
// with dashed dividers between the columns and 4 px corners. Rooms at 25.5° or warmer carry the full colour; the rest
// take its muted mix. An example only: not a built-in.
const rooms = input('rooms', 'sensor.number.v1', { multiple: { max: 6 } })

const base = widget('examples.rooms', '1.0.0', 'Rooms', [rooms], {
  '4x2': stack({ axis: 'vertical', align: 'stretch', gap: 8, fill: true },
    caption('Rooms'),
    chart({ sources: { r: rooms.entries }, scales: { x: categories('entry.name'), y: fit('°C') }, axes: ['x'], summary: 'latest' },
      plot.bar('r', { x: 'entry.name', y: 'value', baseline: 18, paint: 'accent', width: 30, cornerRadius: 4, emphasis: { atLeast: 25.5 }, dividers: true })),
  ),
})

// Made-up rooms for the catalog and the loading skeleton (doc 30): one list entry per sensor.
const room = (index: number, name: string, value: number) =>
  ({ value, unit: '°C', digits: 1, entry: { key: 'preview-room-' + index, name, color: 'amber', index, availability: 'ready' } })
export default preview(base, { ...moment, reports: { rooms: { entries: [
  room(0, 'Living', 22.8), room(1, 'Bed', 24.1), room(2, 'Study', 25.6), room(3, 'Kids', 23.4), room(4, 'Kitchen', 26.2),
] } } })
