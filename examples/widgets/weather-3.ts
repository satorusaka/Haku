import { background, cell, clip, clock, flex, frame, grid, icon, level, modify, padding, preview, repeatList, rule, span, text, value, when, widget } from 'haku-sdk/widgets'
import type { WidgetNode, WidgetRef } from 'haku-sdk/widgets'
import { forecast, moment } from './samples.ts'
import { column, conditionText, credit, daily, degrees, field, glyph, hourly, pageLayouts, row, settings, weather } from './weather-pages.ts'
import type { Typography } from './weather-pages.ts'

// Weather 3 (HAK-460): a bold now tile on the condition wash, with the next few hours beside the place; feels-like and today's
// rain chance as tiles under it, their values at the bottom left; and the days ahead as a list of equal rows with rules
// between them and range bars on a shared scale, as many as fit. Landscape puts the list beside (3 : 2), portrait under.
function page(portrait: boolean) {
  const g = 10
  const tile = (paint: 'surface' | 'accentWash', inset: number | { horizontal: number; vertical: number }, ...content: WidgetNode[]) =>
    modify(column({ align: 'stretch', fill: true, gap: 4 }, ...content), padding(inset), background(paint), clip(16), frame('fill'))
  const label = (words: string, glyphName: string) => row({ gap: 5, align: 'center', justify: 'start' },
    icon(glyphName as never, undefined, 13), level(text(words, 'body', { size: 11, weight: 'medium' }), 'secondary'))
  const foot = (...children: WidgetNode[]) => column({ fill: true, justify: 'end', align: 'start' }, column({ gap: 3, align: 'start' }, ...children))
  const small = (size: number, weight: Typography['weight'] = 'regular') => ({ size, weight })
  const unit = (ref: WidgetRef, suffix: string, size: number) => row({ gap: 1, align: 'baseline' as never, justify: 'start' },
    value(ref, { digits: 0, fallback: '—', typography: small(size) }), level(text(suffix, 'body', small(size * 0.4, 'medium')), 'tertiary'))

  const place = column({ gap: 0, align: 'stretch' },
    text(field('location'), 'title', { ...small(17, 'semibold'), lines: 1 }),
    row({ gap: 3, align: 'center', justify: 'start' },
      level(text(clock.weekdayLong, 'body', small(11, 'medium')), 'secondary'), level(text('·', 'body', small(11)), 'secondary'),
      value(clock.day, { level: 'secondary', typography: { ...small(11, 'medium'), numerals: 'proportional' } }),
      level(text(clock.monthLong, 'body', small(11, 'medium')), 'secondary')),
    credit({ size: 9 }))
  const nextHours = repeatList(hourly, {
    limit: 5, fit: true, axis: 'horizontal', justify: 'end', gap: 16,
    item: item => column({ align: 'center', gap: 4 },
      value(item.time, { format: 'hour', typography: { size: 10, family: 'mono' }, level: 'tertiary' }),
      glyph(item.condition, 17),
      degrees(item.temperature, small(13, 'medium'), 'secondary')),
  })
  const now = tile('accentWash', 18,
    row({ justify: 'between', align: 'start' },
      column({ gap: 0, align: 'start' },
        degrees(field('temperature'), { size: portrait ? 80 : 84, weight: 'semibold', leading: 'normal' }),
        ...conditionText(small(17, 'semibold')),
        row({ gap: 5, align: 'center', justify: 'start' },
          level(text('H', 'body', small(12)), 'secondary'), degrees(field('high'), small(12, 'medium'), 'secondary'),
          level(text('L', 'body', small(12)), 'secondary'), degrees(field('low'), small(12, 'medium'), 'secondary'))),
      glyph(field('condition'), 58)),
    column({ fill: true, justify: 'end', align: 'stretch' }, row({ gap: 16, align: 'end', justify: 'between' }, column({ fill: true, justify: 'end', align: 'stretch' }, place), nextHours)))

  const feels = tile('surface', 14, label('Feels like', 'device_thermostat'), foot(degrees(field('feelsLike'), small(31)),
    row({ gap: 4, align: 'center', justify: 'start' }, level(text('Humidity', 'body', small(11)), 'secondary'),
      value(field('humidity'), { unit: '%', digits: 0, fallback: '—', level: 'secondary', typography: small(11) }))))
  const rain = tile('accentWash', 14, label('Rain today', 'rainy'), foot(unit(field('daily.0.precipitation'), '%', 31),
    when(row({ gap: 4, align: 'center', justify: 'start' }, level(text('From', 'body', small(11)), 'secondary'),
      value(field('rainAt'), { format: 'hourOfDay', level: 'secondary', typography: small(11) })), { field: field('rainAt'), present: true })))
  const stats = modify(row({ gap: g, align: 'stretch', fill: true }, feels, rain), frame({ height: portrait ? 104 : 112 }))

  const dayRow = (item: Record<string, WidgetRef>, list: { low: WidgetRef; high: WidgetRef }) => row({ gap: 8, align: 'center' },
    modify(column({ align: 'start' }, value(item.time!, { format: 'weekday', typography: small(13, 'semibold') })), frame({ width: 34 })),
    modify(column({ align: 'center', gap: 0 }, glyph(item.condition!, 16),
      when(value(item.precipitation!, { unit: '%', digits: 0, typography: small(8, 'semibold'), paint: 'accent' }), { field: item.precipitation!, above: 29 })),
      frame({ width: 28 })),
    modify(row({ align: 'center', justify: 'end' }, degrees(item.low!, small(13, 'medium'), 'tertiary')), frame({ width: 30 })),
    row({ fill: true, align: 'center' }, modify(span(item.low!, item.high!, list.low, list.high), frame({ height: 6 }))),
    modify(row({ align: 'center', justify: 'end' }, degrees(item.high!, small(13, 'semibold'))), frame({ width: 30 })))
  const week = tile('surface', { horizontal: 16, vertical: 0 }, column({ fill: true, align: 'stretch' }, repeatList(daily, {
    limit: 10, fill: true, fit: true, separator: rule(), scale: { low: 'low', high: 'high' },
    item: (item, list) => dayRow(item as never, list),
  })))

  const left = modify(column({ gap: g, align: 'stretch', fill: true }, now, stats), frame('fill'))
  const root = portrait
    ? grid([flex(1)], [flex(3), flex(2)], [cell(1, 1, left), cell(2, 1, week)], g)
    : grid([flex(3), flex(2)], [flex(1)], [cell(1, 1, left), cell(1, 2, week)], g)
  return { padding: 12, background: 'theme' as const, root }
}

const base = widget('haku.weather-3', '1.0.0', 'Weather 3', [weather], pageLayouts(page(false), page(true)), settings('Weather 3'))

export default preview(base, { ...moment, reports: { weather: forecast() } })
