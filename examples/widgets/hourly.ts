import { preview, setting, stack, widget } from 'haku-sdk/widgets'
import { parts, settings as nameSettings, tinted, weather } from './weather-parts.ts'
import { forecast, moment } from './samples.ts'

// Hourly forecast (ADR-033, HAK-313): the hours ahead, as v2's. 2×2 four hours; two rows a header and as many hour
// columns as fit; tall tiles now and as many hour rows as fit; from 4×3 a full header and hour columns with the chance
// of rain (doc 36).
const settings = nameSettings('Hourly forecast')
const p = parts(setting(settings, 'label'))

const base = widget('demo.hourly', '1.0.0', 'Hourly forecast', [weather], {
  '2x2': tinted(stack({ axis: 'vertical', gap: 4, align: 'stretch', justify: 'between', fill: true }, p.titleRow, p.hourList(4, 2))),
  '3x2..10x2': tinted(stack({ axis: 'vertical', gap: 0, align: 'stretch', justify: 'between', fill: true }, p.header42, p.hourColumns(false))),
  '2x4..3x7': tinted(stack({ axis: 'vertical', gap: 12, align: 'stretch', fill: true }, p.nowTallFit, p.hourListFit(6, p.rule()))),
  '4x3..10x4': tinted(stack({ axis: 'vertical', gap: 12, align: 'stretch', justify: 'between', fill: true }, p.headerFit, p.hourColumns(true, p.rule(), 12))),
}, settings)

export default preview(base, { ...moment, reports: { weather: forecast() } })
