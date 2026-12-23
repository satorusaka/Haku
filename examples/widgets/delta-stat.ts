import {
  background, caption, choiceSetting, clip, historyInput, joined, modify, padding, preview, setting, stack, text, textSetting, tone, value, widget,
  type WidgetNode,
} from 'haku-sdk/widgets'
import { periodSetting, perPeriod, nameCaption } from './chart-parts.ts'
import { energyToday, moment } from './samples.ts'

// Delta stat (P-HAK-18, Chart Widgets G): a meter's total for the period, such as energy or water, with a chip that says
// how it compares with the previous period up to the same point (HAK-485): today against yesterday by this time, or the
// last 7 days against the 7 before. The chip points up or down; it is green when the change is good and red when it is
// not, and the Owner says whether up is good. The Owner names it and picks the period.
const offered = ['localDay', '24h', '7d'] as const
const settings = {
  label: textSetting('Name', 'Meter'),
  period: periodSetting('localDay', offered),
  good: choiceSetting('Good when', 'down', [{ value: 'down', label: 'Lower' }, { value: 'up', label: 'Higher' }]),
}
const meter = historyInput('meter', 'history.delta.v1', { window: setting(settings, 'period'), resolution: 'hour', maxItems: 168, compare: 'previous' })
const change = meter.summary.change
const good = setting(settings, 'good')

/** The chip: an arrow and the change in percent without its sign, on a wash of green or red. */
const chip = (arrow: string, color: 'green' | 'red') => modify(
  stack({ axis: 'horizontal', align: 'baseline', gap: 3 },
    { ...text(arrow, 'body', { size: 12, weight: 'medium' }), accent: true } as WidgetNode,
    stack({ axis: 'horizontal', align: 'baseline', gap: 0 },
      { ...value(meter.summary.changePercent, { digits: 0, magnitude: true, typography: { size: 12, weight: 'medium' } }), accent: true } as WidgetNode,
      { ...text('%', 'body', { size: 12, weight: 'medium' }), accent: true } as WidgetNode)),
  padding({ horizontal: 6, vertical: 3 }), background('accentWash'), clip(99), tone(color))
// Up and down, each good or bad by the Owner's choice; no chip without a change to show.
const chips = [
  { ...chip('↗', 'green'), when: [{ field: change, above: 0 }, { field: good, equals: 'up' }] },
  { ...chip('↗', 'red'), when: [{ field: change, above: 0 }, { field: good, equals: 'down' }] },
  { ...chip('↘', 'green'), when: [{ field: change, below: 0 }, { field: good, equals: 'down' }] },
  { ...chip('↘', 'red'), when: [{ field: change, below: 0 }, { field: good, equals: 'up' }] },
] as WidgetNode[]

const base = widget('haku.delta-stat', '1.0.0', 'Delta stat', [meter], {
  '2x1': stack({ axis: 'vertical', align: 'stretch', justify: 'between', gap: 2, fill: true },
    ...perPeriod(settings, offered, words => text(joined(' · ', setting(settings, 'label'), words), 'caption', { lines: 1 })),
    stack({ axis: 'horizontal', align: 'baseline', justify: 'between', gap: 6 },
      value(meter.summary.total, { unit: meter.field('unit'), unitStyle: 'compact', digits: 1, fallback: '—', typography: { size: 24, weight: 'thin' } }),
      ...chips,
    ),
  ),
}, settings)

// Made-up sample data for the catalog and the loading skeleton (doc 30): 11.0 kWh so far today, 8% under yesterday.
export default preview(base, { ...moment, settings: { label: 'Energy' }, reports: { meter: energyToday() } })
