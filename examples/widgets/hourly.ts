import { preview, setting, widget } from 'haku-sdk/widgets'
import { parts, settings as nameSettings, weather } from './weather-parts.ts'
import { forecast, moment } from './samples.ts'

// Hourly forecast (ADR-033, HAK-837): the hours ahead. Side by side on two rows, more of them on wider tiles; a list on
// 2×2 and on tall tiles.
const settings = nameSettings('Hourly forecast')
const p = parts(setting(settings, 'label'))

const base = widget('demo.hourly', '1.0.0', 'Hourly forecast', [weather], {
  '2x2': p.tile(2, 12, p.hourRows(4, 86)),
  '3x2': p.tile(3, 12, p.hours(5)), '4x2': p.tile(4, 12, p.hours(7)), '5x2': p.tile(5, 12, p.hours(9)), '6x2': p.tile(6, 12, p.hours(11)),
  '2x4': p.tile(2, 12, p.rule(), p.hourRows(10, 231)), '2x5': p.tile(2, 12, p.rule(), p.hourRows(12, 311)), '2x6': p.tile(2, 12, p.rule(), p.hourRows(12, 391)),
}, settings)

export default preview(base, { ...moment, reports: { weather: forecast() } })
