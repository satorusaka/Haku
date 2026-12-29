import { preview, setting, stack, widget } from 'haku-sdk/widgets'
import { parts, settings as nameSettings, tinted, weather } from './weather-parts.ts'
import { forecast, moment } from './samples.ts'

// Forecast (ADR-033, HAK-313): now, the hours and the days, as v2's. One layout from 4×4 to 8×6 (doc 36): wider tiles
// show more hours, taller ones more days; each day's bar runs from its low to its high on the scale
// of the days shown.
const settings = nameSettings('Forecast')
const p = parts(setting(settings, 'label'))

const base = widget('demo.forecast', '1.0.0', 'Forecast', [weather], {
  // Now at the top; the hours and the days sit together at the bottom, as on Hourly and Daily.
  '4x4, 5x4, 6x4, 7x4, 8x4, 4x5, 5x5, 6x5, 7x5, 8x5, 4x6, 5x6, 6x6, 7x6, 8x6': tinted(stack({ axis: 'vertical', gap: 14, align: 'stretch', justify: 'between', fill: true },
    p.headerFit,
    stack({ axis: 'vertical', gap: 14, align: 'stretch' }, p.hourColumns(true, p.rule(), 12), p.dayRowsFit(false, p.rule(), 9, 3)))),
}, settings)

export default preview(base, { ...moment, reports: { weather: forecast() } })
