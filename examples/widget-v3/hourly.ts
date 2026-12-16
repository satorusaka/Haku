import { preview, setting, stack, widget } from '@haku/sdk/v3'
import { parts, settings as nameSettings, tinted, weather } from './weather-parts.ts'
import { forecast, moment } from './samples.ts'

// Hourly forecast (ADR-033, HAK-313): the hours ahead, as v2's. 2×2 four hours, 4×2 a header and six hour columns,
// 2×4 now and six hours.
const settings = nameSettings('Hourly forecast')
const p = parts(setting(settings, 'label'))

const base = widget('demo.hourly', '1.0.0', 'Hourly forecast', [weather], {
  '2x2': tinted(stack({ axis: 'vertical', gap: 4, align: 'stretch', justify: 'between', fill: true }, p.titleRow, p.hourList(4, 2))),
  '4x2': tinted(stack({ axis: 'vertical', gap: 0, align: 'stretch', justify: 'between', fill: true }, p.header42, p.hours(false))),
  '2x4': tinted(stack({ axis: 'vertical', gap: 12, align: 'stretch', fill: true }, p.nowTall, p.hourList(6, 6, p.rule()))),
}, settings)

export default preview(base, { ...moment, reports: { weather: forecast() } })
