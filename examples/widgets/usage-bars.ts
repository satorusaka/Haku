import { chart, clock, historyInput, plot, stack, widget, windowTime, zeroBased, preview, presets } from 'haku-sdk/widgets'
import { changeChip, heading, metricSettings, note, noteText, reading } from './bar-parts.ts'
import { fixedScale } from './chart-parts.ts'
import { chartPresets } from './presets.ts'
import { moment, energyMonth, energyToday, energyWeek } from './samples.ts'

// Usage bars (Chart Widgets B1, B3, B4; HAK-488): totals per period from a meter's delta history, such as energy or
// water. One colour for the metric: past periods in its muted mix, the current one in full, a faint dot for each period
// still to come. Each size shows its own period from the same binding: 2×2 the last seven days, 4×2 today by the hour
// with a dashed average and the change against yesterday, 4×4 this month by the day with a labelled average and the
// change against last month. The hero number is the period's total so far.
const meter = historyInput('meter', 'history.delta.v1', { window: 'localDay', resolution: 'hour', maxItems: 25, compare: 'previous' }, {
  footprints: {
    '2x2': { window: 'local7d', resolution: 'day', maxItems: 7 },
    '4x4': { window: 'localMonth', resolution: 'day', maxItems: 31, compare: 'previous' },
  },
})
const settings = metricSettings('Energy', 'bolt', 'key', 1)
const unit = meter.field('unit')

const bars = (ratio: number, average?: 'line' | 'labelled') => chart({
  sources: { e: meter.series }, scales: { x: windowTime(), y: zeroBased(undefined, fixedScale(settings)) }, axes: ['x'], currentLabel: 'pill', summary: 'sum',
}, plot.bar('e', { x: 'start', x2: 'end', y: 'delta', paint: 'accent', cornerRadius: 'capsule', width: { ratio }, emphasis: 'current', future: 'dots' }),
   ...(average ? [plot.rule(plot.mean('e', 'delta'), 'secondary', average === 'labelled' ? '{value} avg' : undefined, { align: 'start' })] : []))

const base = widget('haku.usage-bars', '1.0.0', 'Usage bars', [meter], {
  // B3: the week, today in the pill.
  '2x2': stack({ axis: 'vertical', align: 'stretch', gap: 6, fill: true },
    stack({ axis: 'vertical', align: 'stretch', gap: 4 }, heading(settings, '7 d', true), reading(settings, meter.summary.total, unit, 30)),
    bars(0.66),
  ),
  // B1: today by the hour against yesterday up to the same time.
  '4x2': stack({ axis: 'vertical', align: 'stretch', gap: 6, fill: true },
    stack({ axis: 'horizontal', align: 'start', justify: 'between', gap: 8 },
      stack({ axis: 'vertical', align: 'stretch', gap: 4 }, heading(settings, 'today'), reading(settings, meter.summary.total, unit, 34)),
      ...changeChip(meter.summary.changePercent, 'vs yesterday'),
    ),
    bars(0.64, 'line'),
  ),
  // B4: the month so far, against last month's same days.
  '4x4': stack({ axis: 'vertical', align: 'stretch', gap: 10, fill: true },
    stack({ axis: 'vertical', align: 'stretch', gap: 8 },
      heading(settings, clock.monthLong),
      reading(settings, meter.summary.total, unit, 52),
      stack({ axis: 'horizontal', align: 'center', justify: 'start', gap: 8 }, ...changeChip(meter.summary.changePercent), note(noteText('vs last month, same days'))),
    ),
    bars(0.7, 'labelled'),
  ),
}, settings)

// Made-up sample data for the catalog and the loading skeleton (doc 30): the same meter at each size's period.
export default presets(preview(base, { ...moment, reports: { meter: energyToday() }, footprints: {
  '2x2': { reports: { meter: energyWeek() } }, '4x4': { reports: { meter: energyMonth() } },
} }), chartPresets['haku.usage-bars'])
