import { chart, fit, historyInput, plot, verticalFade, widget, windowTime, preview } from 'haku-sdk/widgets'
import { moment, indoor } from './samples.ts'

// Six hours of temperature with a comfort threshold (Widget Framework doc 17, plot 1). The 2×2 is a filled sparkline;
// the 4×2 adds measured time and value axes. Gaps in the report break the line and are hatched.
const room = historyInput('room', 'history.sample.v1', { window: '6h', resolution: 'raw', maxItems: 72 })
const plotted = (axes: ('x' | 'y')[]) => chart({
  sources: { a: room.series }, scales: { x: windowTime(), y: fit('°C', { resolution: 0.1 }) },
  paints: { wash: verticalFade('accent', 0.45, 0) }, summary: 'extrema', ...(axes.length ? { axes } : {}),
}, plot.area('a', 'at', 'value', { paint: 'wash', baseline: 'plotMin', gaps: 'break' }),
   plot.line('a', 'at', 'value', { paint: 'accent', gaps: 'break', endDot: true }),
   plot.rule(24, 'secondary', '24 °C'))

const base = widget('examples.trend', '1.0.0', 'Temperature trend', [room], {
  '2x2': plotted([]),
  '4x2': plotted(['x', 'y']),
})

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, reports: { room: indoor() } })
