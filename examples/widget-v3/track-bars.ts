import { chart, historyInput, numberSetting, plot, setting, stack, value, widget, windowTime, zeroBased, preview } from '@haku/sdk/v3'
import { colourOf, fixedScale, heading, metricPalette, metricSettings, note, noteText, reading } from './bar-parts.ts'
import { moment, waterTwoWeeks } from './samples.ts'

// Track bars (Chart Widgets B2, HAK-488): a meter's daily totals for the last two weeks against the Owner's goal, such
// as water or steps. Each day sits in a full-height track with a cut at the goal; days that reached it are in full
// colour, the rest in its muted mix. The hero number is today so far, the goal sits at the top right.
const meter = historyInput('meter', 'history.delta.v1', { window: 'local14d', resolution: 'day', maxItems: 14 })
const settings = { ...metricSettings('Water', 'water_drop', 'blue', 0), goal: numberSetting('Goal', 250, 0, 1_000_000, 1) }
const goal = setting(settings, 'goal')
const unit = meter.field('unit')

const days = chart({
  sources: { d: meter.series }, scales: { x: windowTime(), y: zeroBased(undefined, fixedScale(settings)) }, axes: ['x'], currentLabel: 'pill', summary: 'sum',
}, plot.bar('d', { x: 'start', x2: 'end', y: 'delta', paint: colourOf(settings), cornerRadius: 'capsule', width: { ratio: 0.66 },
  track: { cut: goal }, emphasis: { atLeast: goal } }))

const base = widget('demo.track-bars', '1.0.0', 'Track bars', [meter], {
  '4x2': stack({ axis: 'vertical', align: 'stretch', gap: 6, fill: true },
    stack({ axis: 'horizontal', align: 'start', justify: 'between', gap: 8 },
      stack({ axis: 'vertical', align: 'stretch', gap: 4 }, heading(settings, '2 weeks'), reading(settings, meter.summary.lastTotal, unit, 34)),
      note(noteText('goal'), value(goal, { unit, digits: setting(settings, 'digits'), typography: { size: 12, weight: 'medium' } })),
    ),
    days,
  ),
}, settings, metricPalette)

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, reports: { meter: waterTwoWeeks() } })
