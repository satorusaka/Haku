// Weather templates (ADR-033 amendment, December 2026): Now, Hourly, Daily and Forecast over weather.forecast.v1, after
// the Apple weather widgets' structure in Haku's own finish. Every tile is tinted by the condition now (ADR-032) and draws
// white text, filled glyphs and white bars. Lists use the medium glyph; day lists show the days ahead, never today; every
// number has tabular digits and one-digit numbers are padded, so columns line up on the last digit. Horizontal lists run
// flush with the content edges (`justify: 'between'`). Spread `weatherContainer(input)` and `weatherPalette` into the
// package.
import type { V2Expression, IconName, V2WidgetNode } from '@haku/contracts'
import {
  Bar, bind, Caption, eq, fallback, format, gte, HStack, Icon, item, join, Label, match, max, min, ne, not, or, Repeat, Shape, Spacer, Text, VStack,
} from './index.ts'

type Expr = V2Expression
type Layouts<F extends string> = Record<F, V2WidgetNode>

export type WeatherOptions = {
  /** An input with the weather.forecast.v1 capability. */
  input: string
  /** The name shown when the forecast has no location of its own. */
  name: Expr
}

/** What each condition is called on the tile. */
export const weatherWords: Record<string, string> = {
  sunny: 'Sunny', 'clear-night': 'Clear', 'partly-cloudy': 'Partly cloudy', cloudy: 'Cloudy', fog: 'Fog', rainy: 'Rain',
  pouring: 'Pouring', lightning: 'Lightning', 'lightning-rainy': 'Thunderstorm', snowy: 'Snow', 'snowy-rainy': 'Sleet',
  hail: 'Hail', windy: 'Windy', exceptional: 'Unusual weather',
}

/**
 * The colour a Weather tile takes for each condition (ADR-032), from the Haku DS "Weather colours" board: 9 colours for
 * Home Assistant's 14 conditions, similar ones shared. Each sits inside the background clamp with white text at 4.5:1.
 */
export const weatherColors: Record<string, string> = {
  sunny: '#3f78b0', // Clear
  'clear-night': '#3f4177', // Clear night
  'partly-cloudy': '#4b718b', // Partly cloudy
  cloudy: '#646a70', fog: '#646a70', // Overcast
  rainy: '#59647a', pouring: '#59647a', // Rain
  lightning: '#574477', 'lightning-rainy': '#574477', // Storm
  snowy: '#577782', 'snowy-rainy': '#577782', hail: '#577782', // Snow and ice
  windy: '#3f7773', // Wind
  exceptional: '#914f2f', // Exceptional
}

/** The slate a Weather tile shows while it has no condition. */
export const weatherPalette = { weather: { light: '#59647a', dark: '#59647a' } }
/** A Weather package's background: the condition's colour, else the slate. */
export const weatherContainer = (input: string) => ({
  background: { kind: 'color' as const, color: match(bind(`${input}.condition`), weatherColors), fallback: { palette: 'weather' } },
})

/** The condition glyph. Pass the rendered slot size for a large weather presentation. */
export function weatherIcon(condition: Expr, slotSizePx = 24): V2WidgetNode[] {
  const glyphs: [IconName, string[]][] = [
    ['sunny', ['sunny']], ['bedtime', ['clear-night']], ['partly_cloudy_day', ['partly-cloudy']], ['cloud', ['cloudy', 'fog']], ['warning', ['exceptional']],
    ['rainy', ['rainy', 'pouring', 'lightning-rainy']], ['bolt', ['lightning']], ['ac_unit', ['snowy', 'snowy-rainy', 'hail']], ['air', ['windy']],
  ]
  const weight = slotSizePx >= 48 ? { fill: true } as const : {}
  return glyphs.map(([icon, conditions]) => Icon(icon, { ...weight, when: conditions.length === 1 ? eq(condition, conditions[0]!) : or(...conditions.map(item => eq(condition, item))) }))
}

/** The pieces the four weather templates share, for one input. */
function parts({ input, name }: WeatherOptions) {
  const field = (path: string) => bind(`${input}.${path}`)
  const hourly = `${input}.hourly`, daily = `${input}.daily`
  // Filled glyphs: regular in headers, medium in lists.
  const glyph = (condition: Expr, size?: 'medium') => weatherIcon(condition).map(node => ({ ...node, fill: true, ...(size ? { size } : {}) }) as V2WidgetNode)
  const degrees = (value: Expr, pad?: 2) => format.number(value, { digits: 0, unit: '°', ...(pad ? { pad } : {}) })
  const bare = (value: Expr) => format.number(value, { digits: 0, pad: 2 })
  const number = (text: Expr, options: Parameters<typeof Label>[1] = {}) => Label(text, { lines: 1, tabular: true, ...options })
  const rainAt = field('rainAt')
  const place = fallback(field('location'), name)
  const glyphNow = glyph(field('condition'))
  const condition = Label(match(field('condition'), weatherWords), { lines: 1, when: field('condition') })
  const big = Text(degrees(field('temperature')), { role: 'display', lines: 1, tabular: true, when: field('temperature') })
  const title = Text(degrees(field('temperature')), { role: 'title', lines: 1, tabular: true, when: field('temperature') })
  const highLow = number(join('  ', join('', 'H ', degrees(field('high'))), join('', 'L ', degrees(field('low')))), { color: 'secondary', when: field('high') })
  // "Rain at 1 PM" (13:00 on a 24-hour clock) when rain is next likely.
  const rainLine = HStack([Label('Rain at', { lines: 1 }), number(format.hourOfDay(rainAt))], { gap: 1, when: rainAt })
  const rainElse = (other: V2WidgetNode, align?: 'end') => VStack([
    VStack([rainLine], { gap: 0, when: rainAt, ...(align ? { align } : {}) }),
    VStack([other], { gap: 0, when: not(rainAt), ...(align ? { align } : {}) }),
  ], { gap: 0, ...(align ? { align } : {}) })
  const rule = Shape('rule', 'fillStrong')
  const ahead = gte(format.dayOffset(item('time')), 1)
  // Days ahead to show: a daily forecast whose entries are all today or before shows none.
  const hasDays = or(ne(max(bind(daily), 'high', { where: ahead }), null), ne(min(bind(daily), 'low', { where: ahead }), null))
  const hasHours = bind(`${hourly}.0`)
  const dayName = format.weekday(item('time'))
  const chance = (always: boolean) => [
    Caption(format.percent(item('precipitation')), { lines: 1, tabular: true, color: 'accent', when: gte(item('precipitation'), 30) }),
    always
      ? Caption(format.percent(item('precipitation')), { lines: 1, tabular: true, color: 'secondary', when: not(gte(item('precipitation'), 30)) })
      : Caption(' ', { lines: 1, when: not(gte(item('precipitation'), 30)) }),
  ]

  // Headers.
  const placeRow = (lines: 1 | 2) => HStack([Caption(place, { lines, grow: true }), ...glyphNow], { gap: 1, align: 'start' })
  /** Place and glyph, the big temperature, the condition and the rain hint or high and low (2×4). */
  const nowTall = VStack([placeRow(1), big, condition, rainElse(highLow)], { gap: 0.5, align: 'stretch' })
  /** Place and big temperature left; glyph, condition and the rain hint or high and low right (6×3, 4×4, 4×6). */
  const header = HStack([
    VStack([Caption(place, { lines: 1 }), big], { gap: 0.5, grow: true, align: 'start' }),
    VStack([HStack([...glyphNow, condition], { gap: 1 }), rainElse(highLow, 'end')], { gap: 0.5, align: 'end' }),
  ], { gap: 2, align: 'start' })
  /** 4×2: one summary line under the glyph (rain hint, else condition), so the hours fit beneath. */
  const header42 = HStack([
    VStack([Caption(place, { lines: 1 }), big], { gap: 0, grow: true, align: 'start' }),
    VStack([...glyphNow, rainElse(condition, 'end')], { gap: 0.5, align: 'end' }),
  ], { gap: 2, align: 'start' })
  /** 2×2 lists: the temperature as a title with the glyph trailing. */
  const titleRow = HStack([title, Spacer(), ...glyphNow], { gap: 1 })
  /** Daily 4×2: the place, then the temperature and condition, on one line. */
  const nowLine = HStack([
    Caption(place, { lines: 1, grow: true }),
    number(join(' · ', degrees(field('temperature')), match(field('condition'), weatherWords)), { color: 'secondary' }),
  ], { gap: 2 })

  // Hours.
  /** A vertical hour row: 8 AM (or 08:00) right-aligned in its slot, the glyph beside it, the temperature at the end. */
  const hourRow = HStack([
    number(format.hourOfDay(item('time'), { pad: 2 }), { color: 'secondary' }),
    ...glyph(item('condition'), 'medium'),
    HStack([number(degrees(item('temperature'), 2))], { gap: 0, grow: true, justify: 'end' }),
  ], { gap: 2.5 })
  const hourList = (count: number, gap: number) => Repeat(hourly, count, hourRow, { gap, when: hasHours })
  /** A horizontal hour column: the bare hour (08), glyph, the chance of rain (Forecast), temperature. */
  const hourColumn = (withChance: boolean) => VStack([
    Caption(format.hour(item('time')), { lines: 1, tabular: true, color: 'secondary' }),
    ...glyph(item('condition'), 'medium'),
    ...(withChance ? chance(false) : []),
    number(degrees(item('temperature'))),
  ], { gap: withChance ? 1 : 0.5, align: 'center' })
  const hours = (withChance: boolean) => Repeat(hourly, 6, hourColumn(withChance), { axis: 'horizontal', gap: 0, justify: 'between', when: hasHours })
  const noHours = Label('No hourly forecast', { lines: 1, color: 'secondary', when: not(hasHours) })

  // Days.
  /** The glyph centred in its own column, so the space before and after it is even and the glyphs line up down the list. */
  const glyphColumn = (withChance: boolean) =>
    VStack([HStack([...glyph(item('condition'), 'medium'), ...(withChance ? chance(true) : [])], { gap: 1 })], { gap: 0, grow: true, align: 'center' })
  const dayLeft = (withChance: boolean) => HStack([VStack([Label(dayName, { lines: 1 })], { gap: 0, grow: true, align: 'start' }), glyphColumn(withChance)], { gap: 0, grow: true })
  /** A day list row (Daily 2×2, 2×4): day, glyph, the low dim without a degree sign, the high. */
  const dayListRow = HStack([
    dayLeft(false),
    HStack([number(bare(item('low')), { color: 'secondary' }), number(degrees(item('high'), 2))], { gap: 2, grow: true, justify: 'end' }),
  ], { gap: 1 })
  /** A Forecast day row: day, glyph and chance of rain, low, a bar from low to high on the scale of the days shown, high. */
  const span = (count: number) => Bar(item('high'), {
    from: item('low'), min: min(bind(daily), 'low', { where: ahead, limit: count }), max: max(bind(daily), 'high', { where: ahead, limit: count }),
  })
  const dayRow = (count: number) => HStack([
    dayLeft(true),
    HStack([number(degrees(item('low'), 2), { color: 'secondary' }), span(count), number(degrees(item('high'), 2))], { gap: 2, grow: true }),
  ], { gap: 3 })
  /** A day column (Daily 4×2, 6×3): day, glyph, the chance of rain (6×3), high, low. */
  const dayColumn = (withChance: boolean) => VStack([
    Caption(dayName, { lines: 1, color: 'secondary' }),
    ...glyph(item('condition'), 'medium'),
    ...(withChance ? chance(false) : []),
    number(degrees(item('high'))),
    Caption(degrees(item('low')), { lines: 1, tabular: true, color: 'secondary' }),
  ], { gap: 1, align: 'center' })
  const dayList = (count: number, gap: number) => Repeat(daily, count, dayListRow, { gap, where: ahead, when: hasDays })
  const dayColumns = (count: number, withChance: boolean) =>
    Repeat(daily, count, dayColumn(withChance), { axis: 'horizontal', gap: 0, justify: 'between', where: ahead, when: hasDays })
  const noDays = Label('No daily forecast', { lines: 1, color: 'secondary', when: not(hasDays) })

  return {
    glyphNow, condition, big, title, highLow, rainLine, rainElse, rule, placeRow, nowTall, header, header42, titleRow, nowLine,
    hourList, hours, noHours, hasHours, dayList, dayColumns, dayRow, ahead, hasDays, noDays, daily,
  }
}

/** Now: the weather where you are. 2×1 temperature and high/low, 4×1 one line, 2×2 the place, temperature and condition. */
export function WeatherNow(options: WeatherOptions): Layouts<'2x1' | '4x1' | '2x2'> {
  const p = parts(options)
  return {
    '2x1': HStack([VStack([p.title, p.highLow], { gap: 0, grow: true }), ...p.glyphNow], { gap: 2 }),
    '4x1': HStack([...p.glyphNow, p.title, VStack([p.rainElse(p.condition)], { gap: 0, grow: true }), p.highLow], { gap: 2 }),
    '2x2': VStack([p.placeRow(2), p.big, Spacer(), p.condition, p.rainElse(p.highLow)], { gap: 0.5, align: 'stretch' }),
  }
}

/** Hourly: the hours ahead. 2×2 four hours, 4×2 a header and six hour columns, 2×4 now and six hours. */
export function HourlyForecast(options: WeatherOptions): Layouts<'2x2' | '4x2' | '2x4'> {
  const p = parts(options)
  return {
    '2x2': VStack([p.titleRow, Spacer(), p.hourList(4, 0.5), p.noHours], { gap: 1 }),
    '4x2': VStack([p.header42, Spacer(), p.hours(false), p.noHours], { gap: 0 }),
    '2x4': VStack([p.nowTall, p.rule, p.hourList(6, 1.5), p.noHours], { gap: 3 }),
  }
}

/** Daily: the days ahead. 2×2 four days, 4×2 five day columns, 2×4 now and six days, 6×3 a header and eight day columns. */
export function DailyForecast(options: WeatherOptions): Layouts<'2x2' | '4x2' | '2x4' | '6x3'> {
  const p = parts(options)
  return {
    '2x2': VStack([p.titleRow, Spacer(), p.dayList(4, 0.5), p.noDays], { gap: 1 }),
    '4x2': VStack([p.nowLine, Spacer(), p.dayColumns(5, false), p.noDays], { gap: 1 }),
    '2x4': VStack([p.nowTall, p.rule, p.dayList(6, 1.5), p.noDays], { gap: 3 }),
    '6x3': VStack([p.header, Shape('rule', 'fillStrong', { when: p.hasDays }), p.dayColumns(8, true), p.noDays], { gap: 3, justify: 'between' }),
  }
}

/** Forecast: now, the hours and the days. 4×4 four days, 4×6 eight days spread down the tile. */
export function Forecast(options: WeatherOptions): Layouts<'4x4' | '4x6'> {
  const p = parts(options)
  const days = (count: number, spread: boolean) => Repeat(p.daily, count, p.dayRow(count), {
    gap: 1.5, where: p.ahead, when: p.hasDays, ...(spread ? { grow: true, justify: 'between' as const } : {}),
  })
  const daysRule = Shape('rule', 'fillStrong', { when: p.hasDays })
  const hoursRule = Shape('rule', 'fillStrong', { when: p.hasHours })
  return {
    '4x4': VStack([p.header, hoursRule, p.hours(true), daysRule, days(4, false), p.noDays], { gap: 3.5, justify: 'between' }),
    '4x6': VStack([p.header, hoursRule, p.hours(true), daysRule, days(8, true), p.noDays], { gap: 3.5 }),
  }
}
