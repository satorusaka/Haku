import { caption, chart, fit, historyInput, plot, stack, value, widget, windowTime, preview } from 'haku-sdk/widgets'
import { moment, bedroomWeek } from './samples.ts'

// A week of a room's lows and highs (Chart Widgets C, HAK-484): each day a range bar from its low to its high in a
// full-height track, past days in the metric's muted mix and today in full, with today's label in a pill.
const room = historyInput('room', 'history.envelope.v1', { window: '7d', resolution: 'day', maxItems: 7 })

const ranges = chart({
  sources: { d: room.series }, scales: { x: windowTime(), y: fit('°C') }, axes: ['x'], currentLabel: 'pill', summary: 'extrema',
}, plot.bar('d', { x: 'start', x2: 'end', y: 'min.value', y2: 'max.value', paint: 'accent', width: 14, cornerRadius: 'capsule', track: true, emphasis: 'current' }))

const base = widget('examples.week-range', '1.0.0', 'Week range', [room], {
  '4x2': stack({ axis: 'vertical', align: 'stretch', gap: 6, fill: true },
    stack({ axis: 'vertical', align: 'start', gap: 2 },
      caption('Bedroom · 7 days'),
      value(room.summary.latest, { scale: 'l', unit: room.field('unit'), unitStyle: 'compact', digits: 1, fallback: '—', typography: { weight: 'thin' } }),
    ),
    ranges,
  ),
})

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, reports: { room: bedroomWeek() } })
