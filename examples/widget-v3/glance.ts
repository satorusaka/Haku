import { chart, fit, historyInput, modify, overlay, padding, plot, stack, text, value, verticalFade, widget, windowTime } from '@haku/sdk/v3'

// One history input as a glance: the latest reading large, the trend underneath edge to edge, and the low and high in
// the corners. The numbers are the host's summary of the same report the chart draws, so they always agree with it.
const room = historyInput('room', 'history.sample.v1', { window: '6h', resolution: 'raw', maxItems: 72 })
const unit = room.field('unit')
const corner = (field: 'min' | 'max') =>
  value(room.summary[field], { unit, unitStyle: 'compact', digits: 1, fallback: '—', typography: { family: 'mono', size: 13, weight: 'regular' } })
const trend = chart({
  sources: { a: room.series }, scales: { x: windowTime(), y: fit('°C', { resolution: 0.1 }) },
  paints: { wash: verticalFade('accent', 0.35, 0) }, summary: 'extrema',
}, plot.area('a', 'at', 'value', { paint: 'wash', baseline: 'plotMin', gaps: 'break' }),
   plot.line('a', 'at', 'value', { paint: 'accent', gaps: 'break' }))

export default widget('examples.glance', '1.0.0', 'Indoor glance', [room], {
  '2x2': { padding: 0, root: stack({ axis: 'vertical', align: 'stretch', gap: 0, fill: true },
    modify(stack({ axis: 'vertical', align: 'start', gap: 2 },
      text('Indoor · 6 h', 'label', { family: 'mono', size: 12, weight: 'regular', transform: 'uppercase' }),
      value(room.summary.latest, { unit, unitStyle: 'compact', digits: 1, fallback: '—', typography: { family: 'sans', weight: 'thin', size: 40 } }),
    ), padding(14)),
    modify(trend, overlay(corner('min'), 'bottomStart', 14), overlay(corner('max'), 'bottomEnd', 14)),
  ) },
})
