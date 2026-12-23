import { caption, chart, frame, input, modify, plot, repeatList, stack, strip, text, widget, preview } from 'haku-sdk/widgets'
import { moment } from './samples.ts'

// Power now, as parts of a whole (Chart Widgets K and L, HAK-486): each bound meter is one part in its entry colour, with
// even gaps. The 4×2 is a split bar, the 2×2 a donut with round caps and the total in the middle. An example only.
const meters = input('meters', 'sensor.number.v1', { multiple: { max: 6 } })
const parts = (shape: 'bar' | 'ring') => chart({ sources: { m: meters.entries }, scales: {}, summary: 'latest' },
  plot.parts('m', { value: 'value', paint: 'entry', shape, ...(shape === 'ring' ? { center: { total: true, unit: 'kW' } } : {}) }))

const base = widget('examples.power', '1.0.0', 'Power now', [meters], {
  '2x2': stack({ axis: 'vertical', align: 'stretch', gap: 8, fill: true }, caption('Power now'), parts('ring')),
  // The split bar fills the room between the heading and the parts' names, each by its colour.
  '4x2': stack({ axis: 'vertical', align: 'stretch', gap: 8, fill: true }, caption('Power now'), parts('bar'),
    repeatList(meters.entries, { limit: 4, axis: 'horizontal', justify: 'between', item: meter => stack({ axis: 'horizontal', align: 'center', gap: 6 },
      modify(strip(meter['entry.color']!), frame({ width: 3, height: 12 })), text(meter['entry.name']!, 'label')) })),
})

// Made-up meters for the catalog and the loading skeleton (doc 30): one list entry per meter, in kW.
const meter = (index: number, name: string, value: number, color: string) =>
  ({ value, unit: 'kW', digits: 2, entry: { key: 'preview-meter-' + index, name, color, index, availability: 'ready' } })
export default preview(base, { ...moment, reports: { meters: { entries: [
  meter(0, 'Aircon', 1.2, 'blue'), meter(1, 'Kitchen', 0.62, 'teal'), meter(2, 'Laundry', 0.38, 'amber'), meter(3, 'Other', 0.2, 'grey'),
] } } })
