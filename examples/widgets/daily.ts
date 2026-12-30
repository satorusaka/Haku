import { preview, setting, stack, widget } from 'haku-sdk/widgets'
import { parts, settings as nameSettings, tinted, weather } from './weather-parts.ts'
import { forecast, moment } from './samples.ts'

// Daily forecast (ADR-033, HAK-313): the days ahead, never today, as v2's. 2×2 four days; two rows as many day columns
// as fit; tall tiles now and as many day rows as fit; from 4×3 a header and day columns with the chance of rain (doc 36).
const settings = nameSettings('Daily forecast')
const p = parts(setting(settings, 'label'))

const base = widget('demo.daily', '1.0.0', 'Daily forecast', [weather], {
  '2x2': tinted(stack({ axis: 'vertical', gap: 4, align: 'stretch', justify: 'between', fill: true }, p.titleRow, p.dayList(4, 2))),
  '3x2, 4x2, 5x2, 6x2': tinted(stack({ axis: 'vertical', gap: 4, align: 'stretch', justify: 'between', fill: true }, p.nowLine, p.dayColumnsFit(false))),
  '2x4, 2x5': tinted(stack({ axis: 'vertical', gap: 12, align: 'stretch', fill: true }, p.nowTallFit, p.dayListFit(6, p.rule()))),
  '4x3, 5x3, 6x3, 7x3, 8x3': tinted(stack({ axis: 'vertical', gap: 12, align: 'stretch', justify: 'between', fill: true }, p.headerFit, p.dayColumnsFit(true, p.rule()))),
}, settings)

export default preview(base, { ...moment, reports: { weather: forecast() } })
