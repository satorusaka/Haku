import { preview, setting, stack, widget } from '@haku/sdk/v3'
import { parts, settings as nameSettings, tinted, weather } from './weather-parts.ts'
import { forecast, moment } from './samples.ts'

// Daily forecast (ADR-033, HAK-313): the days ahead, never today, as v2's. 2×2 four days, 4×2 five day columns, 2×4 now
// and six days, 6×3 a header and eight day columns.
const settings = nameSettings('Daily forecast')
const p = parts(setting(settings, 'label'))

const base = widget('demo.daily', '1.0.0', 'Daily forecast', [weather], {
  '2x2': tinted(stack({ axis: 'vertical', gap: 4, align: 'stretch', justify: 'between', fill: true }, p.titleRow, p.dayList(4, 2))),
  '4x2': tinted(stack({ axis: 'vertical', gap: 4, align: 'stretch', justify: 'between', fill: true }, p.nowLine, p.dayColumns(5, false))),
  '2x4': tinted(stack({ axis: 'vertical', gap: 12, align: 'stretch', fill: true }, p.nowTall, p.dayList(6, 6, p.rule()))),
  '6x3': tinted(stack({ axis: 'vertical', gap: 12, align: 'stretch', justify: 'between', fill: true }, p.header, p.dayColumns(8, true, p.rule()))),
}, settings)

export default preview(base, { ...moment, reports: { weather: forecast() } })
