import { clock, colorFrom, level, preview, repeatList, shader, text, value, widget } from 'haku-sdk/widgets'
import type { WidgetNode } from 'haku-sdk/widgets'
import { forecast, moment } from './samples.ts'
import { complicationLines, places } from './complication-line.ts'
import { column, conditionText, credit, daily, degrees, field, glyph, pageLayouts, row, settings, weather } from './weather-pages.ts'

// Weather 1 (HAK-460): the weather as iOS StandBy shows it, on a slow sky. The condition and today's high and low sit top
// left, the clock top right, a huge temperature bottom left and as many days ahead as fit bottom right. The temperature's
// digits stand as tall as the day columns beside it. The sky's colours follow the condition, from the host's colour for
// it (HAK-461), and cross-fade when the weather changes.
const sky = shader('meshGradient', { colors: colorFrom(field('condition'), { map: 'weather' }), speed: 0.1 })

function page(portrait: boolean) {
  const day = { size: 16, weight: 'semibold' as const }
  const days = repeatList(daily, {
    limit: 9, fit: true, ahead: true, axis: 'horizontal', gap: 20, justify: portrait ? 'start' : 'end',
    item: item => column({ gap: 7, align: 'center' },
      value(item.time, { format: 'weekday', typography: day }),
      glyph(item.condition, 30),
      column({ gap: 0, align: 'center' }, degrees(item.high, day), degrees(item.low, day, 'secondary'))),
  })
  const header = row({ justify: 'between', align: 'start' },
    column({ gap: 2, align: 'start' },
      row({ gap: 6, align: 'center' }, glyph(field('condition'), 21), ...conditionText({ size: 21, weight: 'semibold' })),
      row({ gap: 7, align: 'center' },
        level(text('H:', 'title', { size: 18, weight: 'semibold' }), 'secondary'), degrees(field('high'), { size: 18, weight: 'semibold' }, 'secondary'),
        level(text('L:', 'title', { size: 18, weight: 'semibold' }), 'secondary'), degrees(field('low'), { size: 18, weight: 'semibold' }, 'secondary'))),
    column({ gap: 2, align: 'end' }, text(clock.shortTime, 'title', { size: 32, weight: 'bold', numerals: 'tabular' }), credit({ size: 11 }, 'secondary'),
      column({ gap: 6, align: 'end' }, ...complicationLines(2, 16))))
  const temperature = degrees(field('temperature'), { size: portrait ? 150 : 104, weight: 'semibold', leading: 'tight' }, 'secondary')
  const root: WidgetNode = portrait
    ? column({ justify: 'between', align: 'stretch', fill: true }, header, column({ gap: 24, align: 'start' }, temperature, days))
    : column({ justify: 'between', align: 'stretch', fill: true }, header, row({ justify: 'between', align: 'end', gap: 24 }, column({ fill: true, align: 'start' }, temperature), days))
  return { padding: { vertical: 24, start: 34, end: 34 }, background: sky, root }
}

const base = widget('haku.weather-1', '1.0.0', 'Weather 1', [weather], pageLayouts(page(false), page(true)), settings('Weather 1'), undefined, undefined, places(2))

export default preview(base, { ...moment, reports: { weather: forecast() } })
