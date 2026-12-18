import {
  chart, columns, fit, fixed, flex, grid, cell, icon, input, itemsTime, level, plot, row, slot, slotDeclaration, stack, text, value,
  textSetting, weatherCondition, when, widget,
  preview,
} from '@haku/sdk/v3'
import { forecast, moment } from './samples.ts'

// Weather station (Milestone 6, doc 29): a Full Page widget that, set as Home, also serves as the screen saver. One weather input,
// read only through fields weather.forecast.v1 reports. The hourly strip is twelve equal columns; the temperature
// curve sits over their centres, so its plot spans the middle 22 of 24 half-columns (HAK-296).
const weather = input('weather', 'weather.forecast.v1')
const field = weather.field
const hourly = field('hourly')

const caption = { family: 'mono', size: 13, transform: 'uppercase', tracking: 'wide' } as const
const labelled = (label: string, content: ReturnType<typeof value>) =>
  stack({ axis: 'vertical', gap: 4 }, level(text(label, 'caption', caption), 'tertiary'), content)

const conditionWords = [
  ['sunny', 'Sunny'], ['clear-night', 'Clear'], ['partly-cloudy', 'Partly cloudy'], ['cloudy', 'Cloudy'], ['fog', 'Fog'],
  ['rainy', 'Rain'], ['pouring', 'Heavy rain'], ['lightning', 'Lightning'], ['lightning-rainy', 'Thunderstorms'],
  ['snowy', 'Snow'], ['snowy-rainy', 'Sleet'], ['hail', 'Hail'], ['windy', 'Windy'], ['exceptional', 'Severe weather'],
] as const
const condition = conditionWords.map(([id, words]) => when(text(words, 'title', { size: 24 }), { field: field('condition'), equals: id }))

const now = (size: number) => stack({ axis: 'vertical', gap: 12 },
  when(value(field('temperature'), { unit: field('unit'), unitStyle: 'compact', unitTypography: { weight: 'light', size: 40 }, digits: 0, typography: { weight: 'light', size } }),
    { field: field('temperature'), present: true }),
  row(icon(weatherCondition(field('condition')), undefined, 28), ...condition),
  row(
    level(text('High', 'caption'), 'secondary'), value(field('high'), { unit: '°', digits: 0, fallback: '—' }),
    level(text('Low', 'caption'), 'secondary'), value(field('low'), { unit: '°', digits: 0, fallback: '—' }),
  ),
)

const details = stack({ axis: 'vertical', gap: 20 },
  when(labelled('Humidity', value(field('humidity'), { unit: '%', digits: 0, typography: { size: 24 } })), { field: field('humidity'), present: true }),
  when(labelled('Rain from', value(field('rainAt'), { format: 'time', typography: { size: 24 } })), { field: field('rainAt'), present: true }),
)

const curve = chart({
  sources: { hours: hourly }, scales: { x: itemsTime(), y: fit(undefined, { padding: 'auto' }) }, summary: 'extrema',
}, plot.line('hours', 'time', 'temperature', { paint: 'accent', gaps: 'break', stroke: 2 }),
   plot.point('hours', 'time', 'temperature', { paint: 'accent', radius: 3 }))

const strip = (limit: number) => columns(hourly, {
  limit, minWidth: 52,
  item: item => stack({ axis: 'vertical', align: 'center', gap: 8 },
    value(item.temperature, { unit: '°', digits: 0, fallback: '—' }),
    icon(weatherCondition(item.condition), undefined, 24),
    value(item.time, { format: 'time', typography: { size: 13 } }),
    value(item.precipitation, { unit: '%', digits: 0, fallback: '–', typography: { size: 13 } }),
  ),
})

const hours = (curveHeight: number) => stack({ axis: 'vertical', gap: 8, align: 'stretch' },
  grid([flex(1), flex(22), flex(1)], [fixed(curveHeight)], [cell(1, 2, curve)]),
  strip(12),
)

const top = slot('top', c => row(text(c.text, 'caption', caption), text(c.label, 'caption', caption)))
const bottom = slot('bottom', c => row(icon(c.icon, undefined, 24), text(c.text, 'body', { size: 20 }),
  level(text(c.label, 'caption', caption), 'tertiary')))
const header = stack({ axis: 'horizontal', justify: 'between', align: 'center' }, top, level(text(field('location'), 'caption', caption), 'secondary'))

const column = (...children: Parameters<typeof stack>[1][]) => stack({ axis: 'vertical', gap: 24, align: 'stretch' }, ...children)
const page = (curveHeight: number, ...top: Parameters<typeof stack>[1][]) =>
  stack({ axis: 'vertical', align: 'stretch', justify: 'between', fill: true }, column(...top), column(hours(curveHeight), bottom))

// Doc 32: compact (the Pi, a phone) drops the details and the curve and shows the next six hours beside or under the
// current weather; regular is the full station; expanded gives the curve the extra room.
const compact = (axis: 'horizontal' | 'vertical') => stack({ axis: 'vertical', align: 'stretch', justify: 'between', fill: true, gap: 16 },
  header,
  stack({ axis: 'vertical', justify: 'center', align: 'stretch', fill: true },
    stack({ axis, justify: 'between', align: axis === 'horizontal' ? 'end' : 'stretch', gap: 24 }, now(88), strip(6))),
  bottom)

const base = widget('demo.weather-station', '1.0.0', 'Weather station', [weather], {
  'page/compact/landscape': { padding: 'loose', root: compact('horizontal') },
  'page/compact/portrait': { padding: 'loose', root: compact('vertical') },
  'page/landscape': { padding: 'loose', root: page(120, header, stack({ axis: 'horizontal', justify: 'between', align: 'start' }, now(96), details)) },
  'page/portrait': { padding: 'loose', root: page(120, header, now(96), details) },
  'page/expanded/landscape': { padding: 'loose', root: page(320, header, stack({ axis: 'horizontal', justify: 'between', align: 'start' }, now(96), details)) },
}, { label: textSetting('Name', 'Weather station') }, undefined, undefined, {
  top: slotDeclaration(['text'], { lines: 1 }),
  bottom: slotDeclaration(['inline', 'text'], { lines: 1 }),
})

export default preview(base, { ...moment, reports: { weather: forecast() } })
