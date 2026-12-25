import { chart, clock, columns, fit, frame, itemsTime, level, modify, overlay, padding, paint, plot, preview, rule, text, value, verticalFade, widget } from 'haku-sdk/widgets'
import type { WidgetNode } from 'haku-sdk/widgets'
import { forecast, moment } from './samples.ts'
import { complicationLines, places } from './complication-line.ts'
import { column, conditionText, credit, degrees, field, glyph, hourly, pageLayouts, row, scaler, settings, weather } from './weather-pages.ts'

// Weather 2 (HAK-460): the weather said in large serif words, over a faded curve of the next twelve hours that runs from
// edge to edge, the hours in equal columns under it. The chart pads half a step at each end, so each point sits over its
// hour's column. The words float over the chart's top; the curve starts lower down, so its peak clears them. The scale
// spans at least 10°, so a near-flat night reads flat rather than filling the plot (HAK-462).
function page(k: number, portrait: boolean) {
  const r = scaler(k)
  const serif = (size: number) => ({ family: 'serif' as const, size: r(size), weight: 'regular' as const, leading: 'normal' as const })
  const lead = 52, rest = 30
  const side = (node: WidgetNode) => modify(node, padding({ horizontal: r(32), vertical: 0 }))
  const header = row({ justify: 'between', align: 'center' },
    row({ gap: r(12), align: 'center', justify: 'start' },
      level(text(field('location'), 'caption', { lines: 1, size: r(11), family: 'mono', transform: 'uppercase', tracking: 'wide' }), 'tertiary'),
      credit({ size: r(11), family: 'mono', transform: 'uppercase', tracking: 'wide' })),
    level(text(clock.shortTime, 'caption', { size: r(11), family: 'mono' }), 'tertiary'))
  const words = column({ gap: r(3), align: 'start' },
    // Portrait screens are narrow: the condition takes its own line under the temperature.
    ...(portrait
      ? [paint(degrees(field('temperature'), serif(lead)), 'accent'), row({ gap: 0, align: 'baseline' as never }, ...conditionText(serif(lead)))]
      : [row({ gap: r(11), align: 'baseline' as never }, paint(degrees(field('temperature'), serif(lead)), 'accent'), ...conditionText(serif(lead)))]),
    row({ gap: r(10), align: 'baseline' as never },
      level(text('rain from', 'title', serif(rest)), 'secondary'),
      value(field('rainAt'), { format: 'hourOfDay', typography: serif(rest), level: 'secondary', fallback: '—' })),
    row({ gap: r(9), align: 'baseline' as never },
      level(text('high', 'title', serif(rest)), 'tertiary'), degrees(field('high'), serif(rest), 'secondary'),
      level(text('low', 'title', serif(rest)), 'tertiary'), degrees(field('low'), serif(rest), 'secondary')))
  // Beside the shorter lines on a wide page, and beside the temperature on a tall one.
  const aside = modify(row({ justify: 'end', fill: true }, column({ gap: r(9), align: 'end' }, ...complicationLines(2, r(16)))), frame({ width: r(portrait ? 220 : 290) }), padding({ horizontal: 0, vertical: r(portrait ? 14 : 72) }))
  const curve = chart({
    sources: { hours: hourly }, scales: { x: itemsTime({ padding: 'halfStep' }), y: fit(undefined, { padding: 'auto', minSpan: 10 }) }, summary: 'extrema',
    paints: { wash: verticalFade('accent', 0.1, 0), faded: verticalFade('accent', 0.5, 0.5) },
  }, plot.area('hours', 'time', 'temperature', { paint: 'wash', gaps: 'break', curve: 'monotone' }),
     plot.line('hours', 'time', 'temperature', { paint: 'faded', gaps: 'break', curve: 'monotone', stroke: 3 }))
  // The curve's top sits this far under the words' top, so the peak lands just under the sentence.
  const clearance = r(portrait ? 220 : 120)
  const sky = modify(column({ gap: 0, align: 'stretch', fill: true }, modify(text('', 'caption'), frame({ height: clearance })), curve),
    overlay(side(words), 'topStart', 0), overlay(side(aside), 'topEnd', 0), frame('fill'))
  const strip = columns(hourly, {
    limit: 12, minWidth: r(portrait ? 30 : 44), gap: 0,
    item: item => column({ align: 'center', gap: r(4) },
      value(item.time, { format: 'hour', typography: { size: r(10), family: 'mono' }, level: 'tertiary' }),
      glyph(item.condition, r(16)),
      degrees(item.temperature, { size: r(12) }, 'secondary')),
  })
  return {
    padding: { vertical: r(20), start: 0, end: 0 }, background: 'theme' as const,
    root: column({ align: 'stretch', fill: true, gap: r(10) }, side(header), sky, column({ gap: r(10), align: 'stretch' }, side(rule()), strip)),
  }
}

const base = widget('haku.weather-2', '1.0.0', 'Weather 2', [weather], pageLayouts(k => page(k, false), k => page(k, true)), settings('Weather 2'), undefined, undefined, places(2))

export default preview(base, { ...moment, reports: { weather: forecast() } })
