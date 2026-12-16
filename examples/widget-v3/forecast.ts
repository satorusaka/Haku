import { preview, setting, stack, widget } from '@haku/sdk/v3'
import { parts, settings as nameSettings, tinted, weather } from './weather-parts.ts'
import { forecast, moment } from './samples.ts'

// Forecast (ADR-033, HAK-313): now, the hours and the days, as v2's. 4×4 four days, 4×6 eight days spread down the tile;
// each day's bar runs from its low to its high on the scale of the days shown.
const settings = nameSettings('Forecast')
const p = parts(setting(settings, 'label'))

const base = widget('demo.forecast', '1.0.0', 'Forecast', [weather], {
  '4x4': tinted(stack({ axis: 'vertical', gap: 14, align: 'stretch', justify: 'between', fill: true },
    p.header, p.hours(true, p.rule()), p.dayRows(4, false, p.rule()))),
  '4x6': tinted(stack({ axis: 'vertical', gap: 14, align: 'stretch', fill: true },
    p.header, p.hours(true, p.rule()), p.dayRows(8, true, p.rule()))),
}, settings)

export default preview(base, { ...moment, reports: { weather: forecast() } })
