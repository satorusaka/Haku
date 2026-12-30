import { preview, setting, widget } from 'haku-sdk/widgets'
import { parts, settings as nameSettings, weather } from './weather-parts.ts'
import { forecast, moment } from './samples.ts'

// Forecast (ADR-033, HAK-837): now, the hours and the days. Wider tiles show more hours, taller ones more days, with the
// same space around each rule. Each day's bar runs from its low to its high on the scale of the days shown.
const settings = nameSettings('Forecast')
const p = parts(setting(settings, 'label'))
const layout = (hours: number, gap: number, days: number, room: number) =>
  p.tile(4, gap, p.rule(), p.spaced(p.hours(hours, true)), p.rule(), p.rangeRows(days, room))

const base = widget('demo.forecast', '1.0.0', 'Forecast', [weather], {
  '4x4': layout(7, 14, 5, 125), '5x4': layout(9, 14, 5, 125), '6x4': layout(11, 14, 5, 125), '7x4, 8x4': layout(12, 14, 5, 125),
  '4x5': layout(7, 14, 8, 205), '5x5': layout(9, 14, 8, 205), '6x5': layout(11, 14, 8, 205), '7x5, 8x5': layout(12, 14, 8, 205),
  '4x6': layout(7, 18, 9, 273), '5x6': layout(9, 18, 9, 273), '6x6': layout(11, 18, 9, 273), '7x6, 8x6': layout(12, 18, 9, 273),
}, settings)

export default preview(base, { ...moment, reports: { weather: forecast() } })
