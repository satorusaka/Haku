import { bleed, caption, chart, fit, historyInput, modify, overlay, plot, stack, value, verticalFade, widget, windowTime, preview } from 'haku-sdk/widgets'
import { moment, indoor } from './samples.ts'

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
   plot.line('a', 'at', 'value', { paint: 'accent', gaps: 'break', endDot: true }))

const base = widget('examples.glance', '1.0.0', 'Indoor glance', [room], {
  // Text sits at the regular inset; only the trend bleeds, to the sides and the bottom. The corner values are overlays on
  // the bled trend, 14 px in, so they line up with the heading above.
  '2x2': stack({ axis: 'vertical', align: 'stretch', gap: 0, fill: true },
    stack({ axis: 'vertical', align: 'start', gap: 2 },
      caption('Indoor · 6 h'),
      value(room.summary.latest, { scale: 'l', unit, unitStyle: 'compact', digits: 1, fallback: '—', typography: { weight: 'thin' } }),
    ),
    modify(trend, overlay(corner('min'), 'bottomStart', 14), overlay(corner('max'), 'bottomEnd', 14), bleed('horizontal'), bleed('bottom')),
  ),
})

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, reports: { room: indoor() } })
