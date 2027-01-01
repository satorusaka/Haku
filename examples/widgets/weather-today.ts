import { preview, setting, widget } from 'haku-sdk/widgets'
import { parts, settings as nameSettings, weather } from './weather-parts.ts'
import { forecast, moment } from './samples.ts'

// Today (ADR-033, HAK-837): the day's temperature from midnight to midnight as a curve, with now, the high and the low,
// and the weather every three hours. With a service that only looks ahead, the hours ahead instead.
const settings = nameSettings('Weather')
const p = parts(setting(settings, 'label'))

const base = widget('demo.weather-today', '1.0.0', 'Today', [weather], {
  '2x2': p.curveTile(2), '3x2': p.curveTile(3), '4x2': p.curveTile(4), '5x2': p.curveTile(5), '6x2': p.curveTile(6),
}, settings)

export default preview(base, { ...moment, reports: { weather: forecast() } })
