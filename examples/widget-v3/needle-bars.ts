import {
  caption, chart, colorSetting, fit, fixedDomain, historyInput, joined, level, numberSetting, plot, preview, setting, stack, text, textSetting,
  value, widget, windowTime,
} from '@haku/sdk/v3'
import { studyCo2 } from './chart-samples.ts'
import { scaleSettings, scaled } from './chart-parts.ts'
import { moment } from './samples.ts'

// Needle bars (P-HAK-18, Chart Widgets D): a day of a level that matters when it runs high, such as CO₂, noise or power,
// as one thin stem per hour at the hour's peak. Stems under the Owner's limit are muted; stems that reach it take the
// widget's colour (red unless the Owner picks another), and the limit is one dashed line labelled with its value. The
// header shows the reading now and the day's peak. The Owner names it, sets the limit, the colour and the scale.
const settings = {
  label: textSetting('Name', 'Sensor'),
  color: colorSetting('Colour', 'red'),
  limit: numberSetting('Limit', 1000, -100000, 100000, 0.1),
  ...scaleSettings(0, 2000),
}
const sensor = historyInput('sensor', 'history.envelope.v1', { window: '24h', resolution: 'hour', maxItems: 25 })
const unit = sensor.field('unit')
const limit = setting(settings, 'limit')

const stems = (fixed: boolean) => chart({
  sources: { s: sensor.series },
  scales: { x: windowTime(), y: fixed ? fixedDomain(setting(settings, 'scaleMin'), setting(settings, 'scaleMax')) : fit() },
  axes: ['x'], summary: 'extrema',
}, plot.bar('s', { x: 'start', x2: 'end', y: 'max.value', baseline: 'plotMin', paint: 'accent', width: 2, cornerRadius: 'capsule', emphasis: { atLeast: limit } }),
   plot.rule(limit, 'accent', '{value}'))

const base = widget('haku.needle-bars', '1.0.0', 'Needle bars', [sensor], {
  '4x2': stack({ axis: 'vertical', align: 'stretch', gap: 6, fill: true },
    stack({ axis: 'horizontal', align: 'start', justify: 'between', gap: 8 },
      stack({ axis: 'vertical', align: 'start', gap: 4 },
        caption(joined(' · ', setting(settings, 'label'), '24 h')),
        value(sensor.summary.latest, { unit, unitStyle: 'compact', digits: 0, fallback: '—', typography: { size: 34, weight: 'thin' } }),
      ),
      stack({ axis: 'vertical', align: 'end', gap: 3 },
        level(text('peak', 'body', { size: 12 }), 'secondary'),
        value(sensor.summary.max, { unit, unitStyle: 'compact', digits: 0, fallback: '—', typography: { size: 12, weight: 'medium' } }),
      ),
    ),
    ...scaled(settings, stems),
  ),
}, settings)

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, settings: { label: 'Study CO₂' }, reports: { sensor: studyCo2() } })
