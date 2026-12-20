import {
  bleed, caption, level, chart, colorSetting, fit, fixedDomain, historyInput, joined, modify, plot, preview, setting, stack, text, textSetting, value,
  verticalFade, widget, windowTime,
} from '@haku/sdk/v3'
import { livingRoom } from './chart-samples.ts'
import { periodSetting, perPeriod, scaleSettings, scaled } from './chart-parts.ts'
import { moment } from './samples.ts'

// Sensor graph (P-HAK-18, Chart Widgets A1 and A2): any number's history, such as a temperature, humidity or CO₂. One
// hero reading, then a smooth trend with a dot on now and a soft fade under it. The 2×2 bleeds the trend to the sides
// and the bottom with no axes; the 4×2 keeps it at the inset with a dashed average, three time labels and the average,
// low and high in words. The Owner names it, picks its colour, the period and an automatic or fixed scale.
const offered = ['6h', '24h'] as const
const settings = {
  label: textSetting('Name', 'Sensor'),
  color: colorSetting('Colour', 'teal'),
  period: periodSetting('6h', offered),
  ...scaleSettings(0, 40),
}
const sensor = historyInput('sensor', 'history.sample.v1', { window: setting(settings, 'period'), resolution: 'raw', maxItems: 288 })
const unit = sensor.field('unit')
const name = setting(settings, 'label')
const reading = (size: number) => value(sensor.summary.latest, { unit, unitStyle: 'compact', digits: 1, fallback: '—', typography: { size, weight: 'thin' } })
const small = (expr: Parameters<typeof value>[0], strong = false) =>
  value(expr, { unit, unitStyle: 'compact', digits: 1, fallback: '—', typography: { size: 12, weight: strong ? 'medium' : 'regular' }, ...(strong ? {} : { level: 'secondary' as const }) })

const note = (words: string) => level(text(words, 'body', { size: 12 }), 'secondary')

const trend = (fixed: boolean, average: boolean) => chart({
  sources: { a: sensor.series },
  scales: { x: windowTime(), y: fixed ? fixedDomain(setting(settings, 'scaleMin'), setting(settings, 'scaleMax')) : fit(undefined, { resolution: 0.1, padding: average ? 'none' : 'auto' }) },
  paints: { wash: verticalFade('accent', { light: 0.28, dark: 0.38 }, 0) }, summary: 'extrema', ...(average ? { axes: ['x' as const] } : {}),
}, plot.area('a', 'at', 'value', { paint: 'wash', baseline: 'plotMin', gaps: 'break', curve: 'monotone' }),
   ...(average ? [plot.rule(plot.mean('a', 'value'), 'secondary')] : []),
   plot.line('a', 'at', 'value', { paint: 'accent', gaps: 'break', curve: 'monotone', endDot: true }))

const base = widget('haku.sensor-graph', '1.0.0', 'Sensor graph', [sensor], {
  // A1: the reading at the inset, the trend bled to the left, right and bottom edges.
  '2x2': stack({ axis: 'vertical', align: 'stretch', gap: 4, fill: true },
    stack({ axis: 'horizontal', align: 'start', justify: 'between', gap: 8 }, caption(name), ...perPeriod(settings, offered, words => caption(words))),
    reading(38),
    ...scaled(settings, fixed => modify(trend(fixed, false), bleed('horizontal'), bleed('bottom'))),
  ),
  // A2: reading left, average and range right, the trend with its average line and time labels under them.
  '4x2': stack({ axis: 'vertical', align: 'stretch', gap: 6, fill: true },
    stack({ axis: 'horizontal', align: 'start', justify: 'between', gap: 8 },
      stack({ axis: 'vertical', align: 'start', gap: 4 },
        ...perPeriod(settings, offered, words => caption(joined(' · ', name, words))),
        reading(34),
      ),
      stack({ axis: 'vertical', align: 'end', gap: 3 },
        stack({ axis: 'horizontal', align: 'baseline', gap: 4 }, note('avg'), small(sensor.summary.mean, true)),
        stack({ axis: 'horizontal', align: 'baseline', gap: 3 }, small(sensor.summary.min), note('–'), small(sensor.summary.max)),
      ),
    ),
    ...scaled(settings, fixed => trend(fixed, true)),
  ),
}, settings)

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, settings: { label: 'Living room' }, reports: { sensor: livingRoom() } })
