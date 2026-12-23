import {
  caption, chart, colorSetting, historyInput, hourOfDay, joined, plot, preview, setting, stack, steps, textSetting, value, weekday, widget,
} from 'haku-sdk/widgets'
import { hallWeek } from './chart-samples.ts'
import { moment } from './samples.ts'
import { nameCaption } from './chart-parts.ts'

// Dot heatmap (P-HAK-18, Chart Widgets F): a week of a meter or counter by hour of the day and day of the week, such as
// energy, water or motion detections. Each hour is a dot whose size and strength grow with its share of the busiest
// hour; an hour with next to nothing is a faint pin. Hours fold onto the household's clock, Monday first. The caption
// names the week and its total, in the counter's unit. Dense, so it uses the tight inset. The Owner names it and picks its colour.
//
// It reads hourly delta history (`history.delta.v1`, 7 days by the hour, 168 buckets), which Home Assistant answers for
// any meter or counter from its long-term statistics. A door's or a motion sensor's on and off history isn't bucketed by
// hour yet, so bind a counter of its events.
const settings = { label: textSetting('Name', 'Activity'), color: colorSetting('Colour') }
const meter = historyInput('meter', 'history.delta.v1', { window: '7d', resolution: 'hour', maxItems: 168 })

const dots = chart({
  sources: { h: meter.series }, axes: ['x', 'y'], summary: 'sum',
  scales: { x: hourOfDay('start'), y: weekday('start'), color: steps('delta', [0.12, 0.35, 0.65], ['secondary', 'accent', 'accent', 'accent'], { of: 'max' }) },
}, plot.rect('h', { x: 'start', y: 'start', color: 'delta', shape: 'dot' }))

const base = widget('haku.heatmap', '1.0.0', 'Dot heatmap', [meter], {
  '4x2': { padding: 'tight', root: stack({ axis: 'vertical', align: 'stretch', gap: 4, fill: true },
    stack({ axis: 'horizontal', align: 'baseline', justify: 'between', gap: 8 },
      nameCaption(joined(' · ', setting(settings, 'label'), '7 days')),
      stack({ axis: 'horizontal', align: 'baseline', gap: 4 },
        value(meter.summary.total, { digits: 0, fallback: '—', typography: { family: 'mono', size: 11, weight: 'medium' } }),
        caption(meter.field('unit'))),
    ),
    dots,
  ) },
}, settings)

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, settings: { label: 'Hall motion' }, reports: { meter: hallWeek() } })
