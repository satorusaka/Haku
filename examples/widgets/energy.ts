import { caption, chart, historyInput, plot, stack, text, value, widget, windowTime, zeroBased, preview } from 'haku-sdk/widgets'
import { moment, energyToday } from './samples.ts'

// Energy so far today, hour by hour (doc 17, plot 3; Chart Widgets B1). One colour for the metric: past hours in its
// muted mix, this hour in full, a faint dot for each hour still to come and a dashed average. The current hour's label
// sits in a pill, and the total is set against yesterday's up to the same time. Bars span their real bucket edges; an unknown bucket is left empty.
const meter = historyInput('meter', 'history.delta.v1', { window: 'localDay', resolution: 'hour', maxItems: 25, compare: 'previous' })

const bars = chart({
  sources: { e: meter.series }, scales: { x: windowTime(), y: zeroBased('kWh') }, axes: ['x'], currentLabel: 'pill', summary: 'sum',
}, plot.bar('e', { x: 'start', x2: 'end', y: 'delta', paint: 'accent', cornerRadius: 'capsule', width: { ratio: 0.62 }, emphasis: 'current', future: 'dots' }),
   plot.rule(plot.mean('e', 'delta'), 'secondary'))

const base = widget('examples.energy', '1.0.0', 'Energy today', [meter], {
  '4x2': stack({ axis: 'vertical', align: 'stretch', gap: 6, fill: true },
    stack({ axis: 'horizontal', align: 'start', justify: 'between', gap: 8 },
      stack({ axis: 'vertical', align: 'start', gap: 2 },
        caption('Energy today'),
        value(meter.summary.total, { scale: 'l', unit: meter.field('unit'), unitStyle: 'compact', digits: 1, fallback: '—', typography: { weight: 'thin' } }),
      ),
      // Against yesterday up to this time (HAK-485): the host reads the previous day because the input compares.
      stack({ axis: 'horizontal', align: 'baseline', gap: 4 },
        value(meter.summary.changePercent, { unit: '%', unitStyle: 'compact', digits: 0, fallback: '—', typography: { size: 13, weight: 'medium' } }),
        text('vs yesterday', 'caption')),
    ),
    bars,
  ),
})

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, reports: { meter: energyToday() } })
