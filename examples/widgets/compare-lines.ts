import {
  caption, chart, fit, frame, historyInput, modify, plot, preview, repeatList, setting, stack, text, textSetting, tone, value, widget,
  windowTime,
} from 'haku-sdk/widgets'
import { insideOutside } from './chart-samples.ts'
import { fixedScale, periodSetting, scaleSettings } from './chart-parts.ts'
import { moment } from './samples.ts'

// Compare (P-HAK-18, Chart Widgets A3): up to four histories of the same kind of number on one time axis and one scale,
// such as inside and outside, or every bedroom. One line per bound resource in its entry colour, each with a dot on
// now. The legend is the latest values under the entry names, so no axis or extra caption is needed. The Owner binds and
// orders the resources, renames and recolours each in this widget, and picks the period and an automatic or fixed scale.
const offered = ['6h', '24h'] as const
const settings = {
  label: textSetting('Name', 'Compare'),
  period: periodSetting('6h', offered),
  ...scaleSettings(0, 40),
}
const series = historyInput('series', 'history.sample.v1', { window: setting(settings, 'period'), resolution: 'raw', maxItems: 288 }, { multiple: { max: 4 } })

const lines = chart({
  sources: { a: series.series },
  scales: { x: windowTime(), y: fit(undefined, { resolution: 0.1, ...fixedScale(settings) }) },
  axes: ['x'], summary: 'compare', reveal: true,
}, plot.line('a', 'at', 'value', { paint: 'entry', gaps: 'break', curve: 'monotone', endDot: true }))

const base = widget('haku.compare', '1.0.0', 'Compare', [series], {
  '4x2': stack({ axis: 'vertical', align: 'stretch', gap: 6, fill: true },
    // The legend: each entry's swatch and name, then its latest reading.
    // Each entry takes an equal share of the width, and a long name truncates in it. The row around the list keeps it
    // to its content's height, so the chart keeps the rest.
    stack({ axis: 'horizontal', align: 'start' }, repeatList(series.entries!, { limit: 4, axis: 'horizontal', gap: 16, fill: true, item: entry =>
      stack({ axis: 'vertical', align: 'stretch', gap: 3, fill: true },
        modify(stack({ axis: 'horizontal', align: 'baseline', gap: 6 }, { ...text('━', 'caption'), accent: true },
          modify(text(entry['entry.name']!, 'caption', { lines: 1 }), frame({ width: 'fill' }))), tone(entry['entry.color']!, { tinted: 'keep' })),
        value(entry['summary.latest'], { unit: entry.unit, unitStyle: 'compact', digits: 1, fallback: '—', typography: { size: 28, weight: 'thin' } }),
      ) })),
    lines,
  ),
}, settings)

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, settings: { label: 'Inside and outside' }, reports: { series: insideOutside() } })
