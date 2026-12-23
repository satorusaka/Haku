// The pieces Weather, Hourly, Daily and Forecast share (ADR-033 amendment, HAK-313): v2's weather templates rebuilt on
// SDK. Every tile takes the colour of the condition now (the host's map, a slate without one) and draws white text and
// bars, the condition glyphs filled: 24 in headers, 18 in lists. Day lists show the days ahead, never today; numbers are
// tabular and one-digit ones padded, so columns line up on the last digit. Horizontal lists run flush with the content
// edges. v2's spacing unit was 4 px, so its gap 1.5 is 6 here.
import { alternatives, columns, frame, icon, input, layoutPriority, modify, paint, repeatList, rule, setting, span, stack, text, textSetting, value, weatherCondition, weatherTint } from 'haku-sdk/widgets'
import type { WidgetNode, WidgetPredicate, WidgetRef } from 'haku-sdk/widgets'

export const weather = input('weather', 'weather.forecast.v1')
export const settings = (name: string) => ({ label: textSetting('Name', name) })
type Field = Parameters<typeof weather.field>[0]
const field = (name: Field) => weather.field(name)

/** What each condition is called on the tile. */
const weatherWords = [
  ['sunny', 'Sunny'], ['clear-night', 'Clear'], ['partly-cloudy', 'Partly cloudy'], ['cloudy', 'Cloudy'], ['fog', 'Fog'], ['rainy', 'Rain'],
  ['pouring', 'Pouring'], ['lightning', 'Lightning'], ['lightning-rainy', 'Thunderstorm'], ['snowy', 'Snow'], ['snowy-rainy', 'Sleet'],
  ['hail', 'Hail'], ['windy', 'Windy'], ['exceptional', 'Unusual weather'],
] as const

const present = (ref: WidgetRef, is = true): WidgetPredicate => ({ field: ref, present: is })
const shown = (node: WidgetNode, ...when: WidgetPredicate[]): WidgetNode => ({ ...node, when: [...(node.when ?? []), ...when] })
const column = (gap: number, align: 'start' | 'center' | 'end' | 'stretch', ...children: WidgetNode[]) => stack({ axis: 'vertical', gap, align }, ...children)
const line = (gap: number, ...children: WidgetNode[]) => stack({ axis: 'horizontal', gap, align: 'center', justify: 'start' }, ...children)

/** v2's Label: 13, secondary, one line. */
const label = (words: string): WidgetNode => ({ ...text(words, 'label', { size: 13, lines: 1, leading: 'normal' }), level: 'secondary' }) as WidgetNode
/** A number in the label type, tabular. */
const number = (ref: WidgetRef, options: Omit<Parameters<typeof value>[1] & object, 'typography'> = {}): WidgetNode =>
  value(ref, { level: 'secondary', fallback: '', typography: { size: 13 }, transition: 'none', ...options })
const degrees = (ref: WidgetRef, pad?: 2) => number(ref, { unit: '°', digits: 0, ...(pad ? { pad } : {}) })
/** v2's Caption: mono 11, secondary. */
const caption = (ref: WidgetRef, options: Omit<Parameters<typeof value>[1] & object, 'typography'> = {}, uppercase = false): WidgetNode =>
  value(ref, { level: 'secondary', fallback: '', typography: { family: 'mono', size: 11, ...(uppercase ? { transform: 'uppercase' as const } : {}) }, transition: 'none', ...options })
const glyph = (condition: WidgetRef, size: 18 | 24) => icon(weatherCondition(condition), undefined, size, true)

/** The tile, painted by the condition now. */
export const tinted = (root: WidgetNode) => weatherTint(root, field('condition'))

/** The pieces for one widget; `name` is the Owner's name, shown when the forecast has no location. */
export function parts(name: WidgetRef) {
  const hourly = field('hourly'), daily = field('daily')
  const rainAt = field('rainAt')
  const placeName = (lines: 1 | 2, ...when: WidgetPredicate[]): WidgetNode[] => [
    shown(text(field('location'), 'caption', { lines }), present(field('location')), ...when),
    shown(text(name, 'caption', { lines }), present(field('location'), false), ...when),
  ]
  const credited = present(field('credit')), uncredited = present(field('credit'), false)
  const credit = text(field('credit'), 'caption', { lines: 1 })
  /** The place, with the forecast's credit beside it (the credit shortens first), or under it (`under`) where the tile is narrow. */
  const place = (lines: 1 | 2, under = lines === 2): WidgetNode[] => [...placeName(lines, uncredited),
    shown(under ? column(0, 'start', ...placeName(1), credit) : line(4, ...placeName(1), text('·', 'caption', { lines: 1 }), modify(credit, layoutPriority(-1))), credited)]
  const placeColumn = (lines: 1 | 2) => stack({ axis: 'vertical', gap: 0, align: 'stretch', fill: true }, ...place(lines, true))
  const glyphNow = glyph(field('condition'), 24)
  const condition = (): WidgetNode[] => weatherWords.map(([id, words]) => shown(label(words), { field: field('condition'), equals: id }))
  const conditionLine = stack({ axis: 'vertical', gap: 0, align: 'start' }, ...condition())
  const big = shown(value(field('temperature'), { unit: '°', digits: 0, typography: { size: 40, weight: 'thin', leading: 'tight' } }), present(field('temperature')))
  // Lists that fit as many rows as the tile holds measure with the big temperature at normal leading: tight leading reads
  // as overflow (HAK-459) and would make every fit choose the shortest list.
  const bigFit = shown(value(field('temperature'), { unit: '°', digits: 0, typography: { size: 40, weight: 'thin', leading: 'normal' } }), present(field('temperature')))
  const title = shown(value(field('temperature'), { unit: '°', digits: 0, typography: { size: 16, weight: 'medium' } }), present(field('temperature')))
  const small = shown(value(field('temperature'), { unit: '°', digits: 0, typography: { size: 14, weight: 'medium' } }), present(field('temperature')))
  const highLow = shown(line(7, line(3.5, label('H'), degrees(field('high'))), line(3.5, label('L'), degrees(field('low')))), present(field('high')))
  // "Rain at 13:00" (1 PM on a 12-hour clock) when rain is next likely, else the other line.
  const rainLine = shown(line(4, label('Rain at'), number(rainAt, { format: 'hourOfDay' })), present(rainAt))
  const rainElse = (other: WidgetNode, align: 'start' | 'end' = 'start') =>
    stack({ axis: 'vertical', gap: 0, align }, rainLine, shown(other, present(rainAt, false)))

  /** Place and glyph, the big temperature, the condition and the rain hint or high and low (2×4). */
  const nowTall = column(2, 'stretch', line(4, placeColumn(1), glyphNow), big, conditionLine, rainElse(highLow))
  const nowTallFit = column(2, 'stretch', line(4, placeColumn(1), glyphNow), bigFit, conditionLine, rainElse(highLow))
  /** Place and big temperature left; glyph, condition and the rain hint or high and low right (6×3, 4×4, 4×6). */
  const headerOf = (temperature: WidgetNode) => stack({ axis: 'horizontal', gap: 8, align: 'start', justify: 'between' },
    column(2, 'start', ...place(1), temperature),
    column(2, 'end', line(4, glyphNow, ...condition()), rainElse(highLow, 'end')))
  const header = headerOf(big), headerFit = headerOf(bigFit)
  /** 4×2: one summary line under the glyph (rain hint, else condition), so the hours fit beneath. */
  const header42 = stack({ axis: 'horizontal', gap: 8, align: 'start', justify: 'between' },
    column(0, 'start', ...place(1), big),
    column(2, 'end', glyphNow, rainElse(conditionLine, 'end')))
  /** 2×2 lists: the temperature as a title with the glyph trailing. */
  const titleRow = stack({ axis: 'horizontal', gap: 4, align: 'center', justify: 'between' }, title, glyphNow)
  /** Daily 4×2: the place, then the temperature and condition, on one line. */
  const nowLine = stack({ axis: 'horizontal', gap: 8, align: 'center', justify: 'between' }, placeColumn(1),
    line(4, shown(degrees(field('temperature')), present(field('temperature'))), shown(label('·'), present(field('temperature')), present(field('condition'))), ...condition()))

  // The chance of rain: the key colour (white here) from 30%, else blank or secondary.
  const chance = (item: Record<string, WidgetRef>, always: boolean): WidgetNode[] => [
    shown(paint(caption(item.precipitation!, { unit: '%', digits: 0 }), 'accent'), { field: item.precipitation!, below: 30, not: true }),
    shown(always ? caption(item.precipitation!, { unit: '%', digits: 0 }) : text('\u00a0', 'caption', { lines: 1 }), { field: item.precipitation!, below: 30 }),
  ]

  // Hours.
  const noHours = label('No hourly forecast')
  /** A vertical hour row: 08:00 (or 8 AM) in its slot, the glyph beside it, the temperature at the end. */
  const hourList = (limit: number, gap: number, leading?: WidgetNode) => repeatList(hourly, {
    limit, gap, empty: noHours, ...(leading ? { leading } : {}),
    item: item => stack({ axis: 'horizontal', gap: 10, align: 'center', justify: 'start' },
      number(item.time!, { format: 'hourOfDay', pad: 2 }), glyph(item.condition!, 18),
      stack({ axis: 'horizontal', gap: 0, justify: 'end', fill: true }, degrees(item.temperature!, 2))),
  })
  /** A horizontal hour column: the bare hour (08), glyph, the chance of rain (Forecast), temperature. */
  const hours = (withChance: boolean, leading?: WidgetNode) => hoursOf(6, withChance, leading)
  const hoursOf = (limit: number, withChance: boolean, leading?: WidgetNode) => repeatList(hourly, {
    limit, axis: 'horizontal', gap: 0, justify: 'between', empty: noHours, ...(leading ? { leading } : {}),
    item: item => column(withChance ? 4 : 2, 'center', caption(item.time!, { format: 'hour' }), glyph(item.condition!, 18),
      ...(withChance ? chance(item, false) : []), degrees(item.temperature!)),
  })

  /** Hour columns, as many as fit at 40 wide up to `most` (doc 36: wider tiles show more hours, never bigger ones). */
  const hourColumns = (withChance: boolean, leading?: WidgetNode, most = 10): WidgetNode => {
    const strip = columns(hourly, { limit: most, minWidth: 40, item: item => column(withChance ? 4 : 2, 'center',
      caption(item.time!, { format: 'hour' }), glyph(item.condition!, 18), ...(withChance ? chance(item, false) : []), degrees(item.temperature!)) })
    return leading ? stack({ axis: 'vertical', gap: 6, align: 'stretch' }, leading, strip) : strip
  }

  // Days.
  const noDays = label('No daily forecast')
  /** Day name, then the glyph centred in its own column, so the glyphs line up down the list. */
  const dayLeft = (item: Record<string, WidgetRef>, withChance: boolean) => stack({ axis: 'horizontal', gap: 0, align: 'center', fill: true },
    stack({ axis: 'vertical', gap: 0, align: 'start', fill: true }, number(item.time!, { format: 'weekday' })),
    stack({ axis: 'vertical', gap: 0, align: 'center', fill: true }, line(4, glyph(item.condition!, 18), ...(withChance ? chance(item, true) : []))))
  /** A day list row (Daily 2×2, 2×4): day, glyph, the low dim without a degree sign, the high. */
  const dayList = (limit: number, gap: number, leading?: WidgetNode) => repeatList(daily, {
    limit, gap, ahead: true, empty: noDays, ...(leading ? { leading } : {}),
    item: item => stack({ axis: 'horizontal', gap: 4, align: 'center' }, dayLeft(item, false),
      stack({ axis: 'horizontal', gap: 8, justify: 'end', align: 'center', fill: true },
        number(item.low!, { digits: 0, pad: 2 }), degrees(item.high!, 2))),
  })
  /** A Forecast day row: day, glyph and chance of rain, low, a bar from low to high on the scale of the days shown, high. */
  const dayRows = (limit: number, spread: boolean, leading?: WidgetNode) => repeatList(daily, {
    limit, gap: 6, ahead: true, scale: { low: 'low', high: 'high' }, empty: noDays, ...(leading ? { leading } : {}),
    ...(spread ? { fill: true, justify: 'between' as const } : {}),
    // Fixed day and glyph columns, so glyphs line up and the bar takes the rest at any width.
    item: (item, list) => stack({ axis: 'horizontal', gap: 8, align: 'center' },
      modify(stack({ axis: 'horizontal', gap: 0, align: 'center' }, number(item.time!, { format: 'weekday' })), frame({ width: 40 })),
      modify(line(4, glyph(item.condition!, 18), ...chance(item, true)), frame({ width: 56 })),
      degrees(item.low!, 2),
      stack({ axis: 'horizontal', gap: 0, align: 'center', fill: true }, span(item.low!, item.high!, list.low, list.high)),
      degrees(item.high!, 2)),
  })
  /** A day column (Daily 4×2, 6×3): day, glyph, the chance of rain (6×3), high, low. */
  const dayColumns = (limit: number, withChance: boolean, leading?: WidgetNode) => repeatList(daily, {
    limit, axis: 'horizontal', gap: 0, justify: 'between', ahead: true, empty: noDays, ...(leading ? { leading } : {}),
    item: item => column(4, 'center', caption(item.time!, { format: 'weekday' }, true),
      glyph(item.condition!, 18), ...(withChance ? chance(item, false) : []), degrees(item.high!), caption(item.low!, { unit: '°', digits: 0 })),
  })

  /** Day columns, as many as fit at 40 wide up to `most`: wider tiles show more days (doc 36). */
  const dayColumnsFit = (withChance: boolean, leading?: WidgetNode, most = 10): WidgetNode => {
    const strip = columns(daily, { limit: most, minWidth: 40, ahead: true, item: item => column(4, 'center', caption(item.time!, { format: 'weekday' }, true),
      glyph(item.condition!, 18), ...(withChance ? chance(item, false) : []), degrees(item.high!), caption(item.low!, { unit: '°', digits: 0 })) })
    return leading ? stack({ axis: 'vertical', gap: 6, align: 'stretch' }, leading, strip) : strip
  }
  /** Day rows, as many as fit from `most` down to `least`; `spread` spaces the rows down the tile. */
  const dayRowsFit = (spread: boolean, leading?: WidgetNode, most = 10, least = 4) => ruled(leading, alternatives(
    ...[10, 9, 8, 7, 6, 5, 4, 3].filter(limit => limit <= most && limit >= least).map(limit => dayRows(limit, spread))))
  /** Day list rows (Daily tall tiles), as many as fit. */
  const dayListFit = (gap: number, leading?: WidgetNode, most = 10, least = 4) => ruled(leading, alternatives(
    ...[10, 9, 8, 7, 6, 5, 4].filter(limit => limit <= most && limit >= least).map(limit => dayList(limit, gap))))
  /** Hour list rows (Hourly tall tiles), as many as fit. */
  const hourListFit = (gap: number, leading?: WidgetNode, most = 12, least = 4) => ruled(leading, alternatives(
    ...[12, 11, 10, 9, 8, 7, 6, 5, 4].filter(limit => limit <= most && limit >= least).map(limit => hourList(limit, gap))))
  /** A rule above a row list, clear of the first row's glyph (the list gap alone left it touching). */
  const ruled = (leading: WidgetNode | undefined, list: WidgetNode) =>
    leading ? stack({ axis: 'vertical', gap: 10, align: 'stretch', justify: 'end', fill: true }, leading, list) : list

  return { nowTallFit, headerFit, hourColumns, dayColumnsFit, dayRowsFit, dayListFit, hourListFit, place, placeColumn, glyphNow, condition, conditionLine, big, title, small, highLow, rainElse, nowTall, header, header42, titleRow,
    nowLine, hourList, hours, dayList, dayRows, dayColumns, rule: () => rule() }
}

export const nameSetting = (settings: { label: unknown }) => setting(settings as never, 'label')
