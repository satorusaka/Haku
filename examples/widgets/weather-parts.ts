// The pieces Now, Today, Hourly, Daily and Forecast share (ADR-033 amendment, HAK-837). Every tile takes the colour of the
// condition now and opens with the same heading: the condition and the temperature, and at the end the place over the
// condition in words, or the high over the low on narrow tiles. Every text is trimmed to its capitals, so a gap here is
// the space you see, and the space along each edge of a tile is the same.
import { bleed, chart, fit, frame, icon, input, itemsTime, layoutPriority, level, modify, over, padding, paint, plot, repeatList, rule, setting, span, stack, text, textSetting, value, verticalFade, weatherCondition, weatherTint } from 'haku-sdk/widgets'
import type { WidgetNode, WidgetPredicate, WidgetRef } from 'haku-sdk/widgets'

export const weather = input('weather', 'weather.forecast.v1')
export const settings = (name: string) => ({ label: textSetting('Name', name) })
type Field = Parameters<typeof weather.field>[0]
const field = (name: Field) => weather.field(name)
type Item = Record<string, WidgetRef>
type ValueOptions = Omit<NonNullable<Parameters<typeof value>[1]>, 'typography'>
type StackOptions = Omit<Parameters<typeof stack>[0], 'axis' | 'gap'> & { gap?: number }

/** What each condition is called on the tile. */
const weatherWords = [
  ['sunny', 'Sunny'], ['clear-night', 'Clear'], ['partly-cloudy', 'Partly cloudy'], ['cloudy', 'Cloudy'], ['fog', 'Fog'], ['rainy', 'Rain'],
  ['pouring', 'Pouring'], ['lightning', 'Lightning'], ['lightning-rainy', 'Storm'], ['snowy', 'Snow'], ['snowy-rainy', 'Sleet'],
  ['hail', 'Hail'], ['windy', 'Windy'], ['exceptional', 'Severe'],
] as const

const present = (ref: WidgetRef, is = true): WidgetPredicate => ({ field: ref, present: is })
const shown = (node: WidgetNode, ...when: WidgetPredicate[]): WidgetNode => ({ ...node, when: [...(node.when ?? []), ...when] })
const row = (options: StackOptions, ...children: WidgetNode[]) => stack({ axis: 'horizontal', gap: 0, align: 'center', ...options }, ...children)
const column = (options: StackOptions, ...children: WidgetNode[]) => stack({ axis: 'vertical', gap: 0, ...options }, ...children)

const words = (content: string) => level(text(content, 'body', { size: 13, lines: 1, trim: 'cap' }), 'secondary')
const number = (ref: WidgetRef, options: ValueOptions = {}) =>
  value(ref, { ...(options.format ? {} : { digits: 0 }), fallback: '', level: 'secondary', transition: 'none', typography: { size: 13, trim: 'cap' }, ...options })
const degrees = (ref: WidgetRef, options: ValueOptions = {}) => number(ref, { unit: '°', ...options })
/** A small number in the mono face, such as an hour. */
const caption = (ref: WidgetRef, options: ValueOptions = {}, uppercase = false) =>
  value(ref, { ...(options.format ? {} : { digits: 0 }), fallback: '', level: 'secondary', transition: 'none', typography: { family: 'mono', size: 11, trim: 'cap', ...(uppercase ? { transform: 'uppercase' as const } : {}) }, ...options })
const time = (ref: WidgetRef, format: 'hour' | 'hourOfDay' | 'weekday'): Parameters<typeof number> => [ref, { format }]
const glyph = (condition: WidgetRef, size = 18) => icon(weatherCondition(condition), undefined, size, true)

/** Items spread from one edge of the content to the other. */
const across = (source: WidgetRef, limit: number, empty: string, gap: number, item: (item: Item) => WidgetNode[], ahead = false) => repeatList(source, {
  limit, axis: 'horizontal', gap: 0, justify: 'between', empty: words(empty), ...(ahead ? { ahead } : {}),
  item: each => modify(column({ gap, align: 'center' }, ...item(each)), frame({ width: 22 })),
})
const rowHeight = 18
/**
 * Rows from the top of the room that is left to its foot. `room` is about how tall that is; the rows move together a
 * little on a flatter tile, and the last one goes only when they would touch.
 */
const down = (source: WidgetRef, limit: number, room: number, empty: string, options: { ahead?: true; scale?: { low: string; high: string } }, item: Parameters<typeof repeatList>[1]['item']) =>
  repeatList(source, { limit, fit: true, justify: 'between', gap: Math.floor((room - rowHeight * limit) / (limit - 1) * 0.6), empty: words(empty), ...options, item })
/** A cell of a row, at a set width so the cells line up down the list. */
const cell = (width: number, ...children: WidgetNode[]) => modify(row({ gap: 6, justify: 'start' }, ...children), frame({ width, height: rowHeight }))

/** The pieces for one widget; `name` is the Owner's name, shown when the forecast has no location. */
export function parts(name: WidgetRef) {
  const hourly = field('hourly'), daily = field('daily'), today = field('today')
  const small = (content: WidgetRef | string) => text(content, 'caption', { size: 11, lines: 1, trim: 'cap' })
  // Beside the place, the service its licence asks to credit, such as Open-Meteo. It shortens before the place does.
  const place = [row({ gap: 5, justify: 'end' },
    shown(small(field('location')), present(field('location'))), shown(small(name), present(field('location'), false)),
    shown(small('·'), present(field('credit'))), shown(modify(small(field('credit')), layoutPriority(-1)), present(field('credit'))))]
  const condition = weatherWords.map(([id, content]) => shown(words(content), { field: field('condition'), equals: id }))
  // The one number on a tile without tabular figures: it stands alone, so its digits sit as they do in words.
  const reading = value(field('temperature'), { unit: '°', digits: 0, fallback: '—', transition: 'none', typography: { size: 24, weight: 'medium', numerals: 'proportional', trim: 'cap' } })
  const heading = (...end: WidgetNode[]) => modify(row({ gap: 7, justify: 'start' }, glyph(field('condition'), 28), reading, ...end), frame({ height: 28 }))
  const trailing = (...lines: WidgetNode[]) => row({ fill: true, justify: 'end' }, column({ align: 'end', gap: 8 }, ...lines))
  const narrow = heading(trailing(degrees(field('high')), degrees(field('low'), { level: 'tertiary' })))
  const wide = heading(trailing(column({ align: 'end' }, ...place), column({ align: 'end' }, ...condition)))
  /** The heading for a tile this many cells wide. */
  const head = (columns: number) => columns > 2 ? wide : narrow

  const tinted = (inset: number | { vertical: number; start: number; end: number }, root: WidgetNode) => weatherTint({ padding: inset, root }, field('condition'))
  /** A tile of one row: the heading alone. Round ends need more room, and the glyph brings a little of its own. */
  const single = (columns: number) => tinted(columns > 2 ? { vertical: 14, start: 18, end: 20 } : { vertical: 14, start: 16, end: 18 },
    column({ align: 'stretch', justify: 'center', fill: true }, head(columns)))
  /** The heading at the top, and the rest down to the foot. */
  const tile = (columns: number, gap: number, ...content: WidgetNode[]) =>
    tinted(14, column({ gap, align: 'stretch', justify: 'between', fill: true }, head(columns), ...content))

  const rain = shown(row({ gap: 4, justify: 'start' }, words('Rain at'), number(...time(field('rainAt'), 'hourOfDay'))), present(field('rainAt')))
  /** The condition in words, over when rain is next likely. */
  const outlook = column({ gap: 8, align: 'start' }, column({ align: 'start' }, ...condition), rain)
  const detail = (label: string, name: Field, unit: string) => column({ gap: 7, align: 'start' }, words(label),
    value(field(name), { unit, digits: 0, fallback: '—', transition: 'none', typography: { size: 16, weight: 'medium', trim: 'cap' } }))
  const details = (withWind: boolean) => row({ align: 'end', justify: 'between' }, detail('Feels like', 'feelsLike', '°'), detail('Humidity', 'humidity', '%'),
    ...(withWind ? [column({ gap: 7, align: 'start' }, words('Wind'), row({ gap: 3, align: 'end', justify: 'start' },
      value(field('windSpeed'), { digits: 0, fallback: '—', transition: 'none', typography: { size: 16, weight: 'medium', trim: 'cap' } }), shown(text(field('windUnit'), 'body', { size: 16, weight: 'medium', lines: 1, trim: 'cap' }), present(field('windSpeed')))))] : []),
    detail('UV', 'uvIndex', ''))

  // The chance of rain: white from 30%, dim below.
  const chance = (item: Item) => [
    shown(paint(caption(item.precipitation!, { unit: '%' }), 'accent'), { field: item.precipitation!, below: 30, not: true }),
    shown(caption(item.precipitation!, { unit: '%', level: 'tertiary' }), { field: item.precipitation!, below: 30 }),
  ]
  const noHours = 'No hourly forecast', noDays = 'No daily forecast'
  /** Hours side by side, with the chance of rain when there is room for it. */
  const hours = (limit: number, withChance = false) => across(hourly, limit, noHours, withChance ? 7 : 8, item =>
    [caption(...time(item.time!, 'hour')), glyph(item.condition!), ...(withChance ? chance(item) : []), degrees(item.temperature!)])
  /** Days side by side, from tomorrow. */
  const days = (limit: number) => across(daily, limit, noDays, 7, item =>
    [caption(...time(item.time!, 'weekday'), true), glyph(item.condition!), degrees(item.high!), degrees(item.low!, { level: 'tertiary' })], true)
  const hourRows = (limit: number, room: number) => down(hourly, limit, room, noHours, {}, item => row({},
    cell(52, number(...time(item.time!, 'hourOfDay'))), glyph(item.condition!), row({ fill: true, justify: 'end' }, degrees(item.temperature!, { level: 'primary' }))))
  const dayRows = (limit: number, room: number) => down(daily, limit, room, noDays, { ahead: true }, item => row({},
    cell(44, number(...time(item.time!, 'weekday'))), glyph(item.condition!),
    row({ fill: true, justify: 'end', gap: 8 }, degrees(item.low!, { level: 'tertiary' }), degrees(item.high!, { level: 'primary' }))))
  /** Day rows with the chance of rain and a bar from the low to the high, on the scale of the days shown. */
  const rangeRows = (limit: number, room: number) => down(daily, limit, room, noDays, { ahead: true, scale: { low: 'low', high: 'high' } }, (item, list) => row({ gap: 10 },
    cell(34, number(...time(item.time!, 'weekday'))), cell(50, glyph(item.condition!), ...chance(item)),
    degrees(item.low!, { level: 'tertiary' }), row({ fill: true }, span(item.low!, item.high!, list.low, list.high)), degrees(item.high!, { level: 'primary' })))

  /**
   * The temperature as a curve that runs out to the tile's sides and foot, over one lighter tone. What has passed is
   * faint, an upright line and a dot are now, and the high and low are written at their points. The hours stand on the
   * lighter tone, each under its own moment. A service that only looks ahead gives no `today`: the curve is then the
   * hours ahead.
   */
  const curve = (columns: number) => {
    // The hours' own width: two mono digits, or the condition over them.
    const small = columns === 2, width = columns * 80 - 8
    const draw = (source: 'today' | 'hourly', hours: number[], steps: number) => {
      const at = (hour: number): WidgetNode => {
        const read = (name: string) => field(`${source}.${hour}.${name}` as Field)
        return column({ gap: 7, align: 'center' }, ...(small ? [] : [glyph(read('condition'), 16)]), caption(...time(read('time'), 'hour')))
      }
      return modify(chart({
        sources: { day: field(source) }, summary: 'extrema',
        scales: { x: itemsTime(), y: fit('°', { padding: 'none', minSpan: 3, room: small ? { top: 18, bottom: 34 } : { top: 20, bottom: 50 } }) },
        paints: { tone: verticalFade('primary', 0.16, 0.16) },
      },
      plot.area('day', 'time', 'temperature', { paint: 'tone', baseline: 'plotMin', gaps: 'break', curve: 'monotone' }),
      plot.now('primary'),
      plot.line('day', 'time', 'temperature', { paint: 'primary', gaps: 'break', curve: 'monotone', past: 'faint', nowDot: true }),
      plot.label('day', 'max', 'temperature', 'primary', { unit: '°', digits: 0 }),
      plot.label('day', 'min', 'temperature', 'primary', { unit: '°', digits: 0 })),
      // The columns are as far apart as their hours on the curve. The box is 14 taller than they are, which keeps them
      // clear of the tile's foot.
      over(column({ align: 'center', justify: 'end', fill: true }, modify(
        row({ gap: Math.round((width * (hours[1]! - hours[0]!) / steps - (small ? 13 : 16)) * 2) / 2, align: 'start' }, ...hours.map(at)), frame({ height: small ? 22 : 45 })))),
      bleed('horizontal'), bleed('bottom'))
    }
    return [shown(draw('today', small ? [6, 12, 18] : [3, 6, 9, 12, 15, 18, 21], 24), present(today)),
      shown(draw('hourly', small ? [3, 8] : [1, 4, 7, 10], 11), present(today, false))]
  }
  /** Today on a 2×2: the curve says the high and low, so the heading doesn't. */
  const plain = heading()
  const curveTile = (columns: number) => tinted(14, column({ gap: 4, align: 'stretch', fill: true }, columns > 2 ? wide : plain, ...curve(columns)))

  return { single, tile, curveTile, outlook, details, hours, days, hourRows, dayRows, rangeRows, rule: () => rule(),
    spaced: (node: WidgetNode) => modify(column({ align: 'stretch' }, node), padding({ horizontal: 0, vertical: 4 })) }
}

export const nameSetting = (settings: { label: unknown }) => setting(settings as never, 'label')
