import { preview, setting, widget } from 'haku-sdk/widgets'
import { parts, settings as nameSettings, weather } from './weather-parts.ts'
import { forecast, moment } from './samples.ts'

// Daily forecast (ADR-033, HAK-837): the days ahead, never today. Side by side on two rows, more of them on wider tiles;
// a list on 2×2 and on tall tiles.
const settings = nameSettings('Daily forecast')
const p = parts(setting(settings, 'label'))

const base = widget('demo.daily', '1.0.0', 'Daily forecast', [weather], {
  '2x2': p.tile(2, 12, p.dayRows(4, 86)),
  '3x2': p.tile(3, 12, p.days(5)), '4x2': p.tile(4, 12, p.days(7)), '5x2, 6x2': p.tile(6, 12, p.days(9)),
  '2x4': p.tile(2, 12, p.rule(), p.dayRows(9, 233)), '2x5': p.tile(2, 12, p.rule(), p.dayRows(9, 313)),
}, settings)

export default preview(base, { ...moment, reports: { weather: forecast() } })
