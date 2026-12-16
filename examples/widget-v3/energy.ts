import { chart, historyInput, plot, widget, windowTime, zeroBased, preview } from '@haku/sdk/v3'
import { moment, energy } from './samples.ts'

// Hourly energy for a day (doc 17, plot 3). Bars span their real bucket edges; a bucket across a meter reset is unknown
// and left empty. Past hours are 40% grey so the current, partial hour carries the accent.
const meter = historyInput('meter', 'history.delta.v1', { window: '24h', resolution: 'hour', maxItems: 26 })

const base = widget('examples.energy', '1.0.0', 'Energy today', [meter], {
  '4x2': chart({
    sources: { e: meter.series }, scales: { x: windowTime(), y: zeroBased('kWh') }, axes: ['x', 'y'], summary: 'sum',
  }, plot.bar('e', { x: 'start', x2: 'end', y: 'delta', baseline: 0, paint: 'secondary', opacity: 0.4, currentPaint: 'accent' })),
})

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, reports: { meter: energy() } })
