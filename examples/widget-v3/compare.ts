import { chart, fit, historyInput, plot, widget, windowTime } from '@haku/sdk/v3'

// Inside and outside on one time axis and one value domain (doc 17, plot 2). Both request the same window; a missing hour
// of outside history ends its dashed line early without truncating the inside series.
const six = { window: '6h', resolution: 'raw', maxItems: 72 } as const
const inside = historyInput('inside', 'history.sample.v1', six)
const outside = historyInput('outside', 'history.sample.v1', six)

export default widget('examples.compare', '1.0.0', 'Inside and outside', [inside, outside], {
  '4x2': chart({
    sources: { inside: inside.series, outside: outside.series }, scales: { x: windowTime(), y: fit('°C') },
    axes: ['x', 'y'], legend: 'latest', summary: 'compare',
  }, plot.line('inside', 'at', 'value', { paint: 'accent', gaps: 'break' }),
     plot.line('outside', 'at', 'value', { paint: 'secondary', pattern: 'dash', gaps: 'break' })),
})
