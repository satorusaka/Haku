// SCRATCH (not for commit): /display/fixture?weatherRework&theme=… draws current Weather/Forecast beside proposed
// layouts built from real SDK primitives, so the mocks use the real renderer.
import type { V1RuntimeWidgetState, V2WidgetNode, V2WidgetPackage } from '@haku/contracts'
import { defaultDisplayStyle, StyledSurface, WidgetV2, type DisplayStyle, type DisplayWidget } from '@haku/renderer-react'
import {
  and, Bar, bind, eq, lt, lte, or, Caption, defineWidget, fallback, format, gte, HStack, item, join, Label, match, max, min, not, Repeat, Shape, setting, Spacer,
  templates, text, Text, VStack,
} from '@haku/sdk'
import { forecast } from '@haku/sdk/builtins'
import weather from '../../../packages/sdk/builtins/weather.ts'
import { fixtureCapabilities, pages, type Theme } from './templates-fixture.tsx'

const pitch = { x: (800 - 24 + 8) / 10, y: (480 - 24 + 8) / 6 }
const size = (cols: number, rows: number) => ({ width: cols * pitch.x - 8, height: rows * pitch.y - 8 })
const ids = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const now = new Date(2026, 11, 12, 7, 40)

// ---------- Proposed layouts
const ahead = gte(format.dayOffset(item('time')), 1)
// Round 5: ?filled swaps every weather glyph for the smaller filled variant.
const filledParam = new URLSearchParams(globalThis.location?.search ?? '').get('filled')
// Round 7: horizontal lists use a proposed in-between 'medium' glyph (18 px; regular is 24, small 14).
const wxIcon = (condition: Parameters<typeof templates.weatherIcon>[0], size?: 'medium'): V2WidgetNode[] => templates.weatherIcon(condition)
  .map(node => filledParam === 'outline' ? node : { ...node, fill: true, ...(size ? { size } : filledParam === 'small' ? { size: 'small' } : {}) } as V2WidgetNode)
const f = (p: string) => bind(`weather.${p}`)
const deg = (v: Parameters<typeof format.number>[0]) => format.number(v, { digits: 0, unit: '°' })
// Round 11: a one-digit number gets a leading figure space (as wide as a tabular digit), so columns of numbers keep
// their width and line up on the last digit. In the build this is a format option (pad to 2 digits) or a fixed slot.
const FS = '\u2007'
const oneDigit = (v: Parameters<typeof format.number>[0]) => and(gte(v, 0), lt(v, 10))
const padded = (v: Parameters<typeof format.number>[0], text: Parameters<typeof format.number>[0], options: Parameters<typeof Label>[1] = {}) => [
  Label(join('', FS, text), { lines: 1, ...options, when: oneDigit(v) }),
  Label(text, { lines: 1, ...options, when: not(oneDigit(v)) }),
]
const place = fallback(f('location'), setting('label'))
const rainAt = f('rainAt')
const condition = Label(match(f('condition'), templates.weatherWords), { lines: 1, when: f('condition') })
const highLow = Label(join('  ', join('', 'H ', deg(f('high'))), join('', 'L ', deg(f('low')))), { lines: 1, color: 'secondary', when: f('high') })
const rainLine = HStack([Label('Rain at', { lines: 1 }), Label(format.time(rainAt), { lines: 1 })], { gap: 1, when: rainAt })
const big = Text(deg(f('temperature')), { role: 'display', lines: 1, when: f('temperature') })

// Small: place, big temperature, then glyph, condition and the rain hint or high/low at the foot.
const small = VStack([
  Caption(place, { lines: 1 }),
  big,
  Spacer(),
  ...wxIcon(f('condition')),
  condition,
  rainLine,
  VStack([highLow], { gap: 0, when: not(rainAt) }),
], { gap: 0.5, align: 'start' })

// Header used by the wide sizes: place and temperature left; glyph, condition and high/low right.
const header = HStack([
  VStack([Caption(place, { lines: 1 }), big], { gap: 0.5, grow: true, align: 'start' }),
  VStack([HStack([...wxIcon(f('condition')), condition], { gap: 1 }), VStack([rainLine], { gap: 0, align: 'end', when: rainAt }), VStack([highLow], { gap: 0, align: 'end', when: not(rainAt) })],
    { gap: 0.5, align: 'end' }),
], { gap: 2, align: 'start' })

const hourCol = (chance: boolean, clock: '24' | '12' = '24') => VStack([
  Caption(clock === '24' ? join('', format.hour(item('time')), ':00') : ({ op: 'format', value: item('time'), style: 'hourPeriod' } as never), { lines: 1, color: 'secondary' }),
  ...wxIcon(item('condition'), 'medium'),
  ...(chance ? [
    Caption(format.percent(item('precipitation')), { lines: 1, color: 'accent', when: gte(item('precipitation'), 30) }),
    Caption('\u00a0', { lines: 1, when: not(gte(item('precipitation'), 30)) }),
  ] : []),
  Label(deg(item('temperature')), { lines: 1 }),
], { gap: chance ? 1 : 0.5, align: 'center' })
const hours = (chance: boolean, clock: '24' | '12' = '24') => Repeat('weather.hourly', 6, hourCol(chance, clock), { axis: 'horizontal', gap: 0, justify: 'between' } as never)
// The 4×2 header: one summary line on the right (rain hint, else condition), so the hours fit beneath.
const summary = VStack([
  VStack([rainLine], { gap: 0, align: 'end', when: rainAt }),
  VStack([condition], { gap: 0, align: 'end', when: not(rainAt) }),
], { gap: 0, align: 'end' })
const header42 = HStack([
  VStack([Caption(place, { lines: 1 }), big], { gap: 0, grow: true, align: 'start' }),
  VStack([...wxIcon(f('condition')), summary], { gap: 0.5, align: 'end' }),
], { gap: 2, align: 'start' })
// Forecast 4×2: one caption line for now, then the days.
const nowLine = HStack([
  Caption(place, { lines: 1, grow: true }),
  Label(join(' · ', deg(f('temperature')), match(f('condition'), templates.weatherWords)), { lines: 1, color: 'secondary' }),
], { gap: 2 })

const dayName = fallback(match(format.dayOffset(item('time')), { 0: 'Today' }), format.weekday(item('time')))
const span = Bar(item('high'), { from: item('low'), min: min(bind('weather.daily'), 'low'), max: max(bind('weather.daily'), 'high') })
// Round 5: the glyph sits centred in its own column (the second quarter of the row), so the space before and after it
// is even and the glyphs line up down the list. The chance of rain always shows beside it (accent from 30%).
const chanceAlways = [
  Caption(format.percent(item('precipitation')), { lines: 1, color: 'accent', when: gte(item('precipitation'), 30) }),
  Caption(format.percent(item('precipitation')), { lines: 1, color: 'secondary', when: not(gte(item('precipitation'), 30)) }),
]
const glyphColumn = (chance: boolean) => VStack([HStack([...wxIcon(item('condition'), 'medium'), ...(chance ? chanceAlways : [])], { gap: 1 })], { gap: 0, grow: true, align: 'center' })
const dayRow = HStack([
  HStack([VStack([Label(dayName, { lines: 1 })], { gap: 0, grow: true, align: 'start' }), glyphColumn(true)], { gap: 0, grow: true }),
  HStack([...padded(item('low'), deg(item('low')), { color: 'secondary' }), span, ...padded(item('high'), deg(item('high')))], { gap: 2, grow: true }),
], { gap: 3 })
const dayCol = VStack([
  Caption(dayName, { lines: 1, color: 'secondary' }),
  ...wxIcon(item('condition'), 'medium'),
  Label(deg(item('high')), { lines: 1 }),
  Caption(deg(item('low')), { lines: 1, color: 'secondary' }),
], { gap: 1, align: 'center' })
const rule = Shape('rule', 'fillStrong')

const proposedWeather = defineWidget({
  key: 'haku.weather', release: '2.0.0-mock', title: 'Weather',
  inputs: { weather: 'weather.forecast.v1' },
  settings: { label: text('Name', 'Weather') },
  palette: templates.weatherPalette, container: templates.weatherContainer('weather'),
  layouts: {
    '2x2': small,
    '4x2': VStack([header42, Spacer(), hours(false)], { gap: 0 }),
    '4x4': VStack([header, rule, hours(true), rule, Repeat('weather.daily', 5, dayRow, { gap: 1 })], { gap: 3.5 }),
  },
}).package

const proposedForecast = defineWidget({
  key: 'haku.weather', release: '2.0.0-days', title: 'Weather',
  inputs: { weather: 'weather.forecast.v1' },
  settings: { label: text('Name', 'Forecast') },
  palette: templates.weatherPalette, container: templates.weatherContainer('weather'),
  layouts: {
    '4x2': VStack([nowLine, Spacer(), Repeat('weather.daily', 5, dayCol, { axis: 'horizontal', gap: 0, justify: 'between', where: ahead } as never)], { gap: 1 }),
  },
}).package

// ---------- Data
const hourly = (start: number, rows: [string, number, number][]) => rows.map(([condition, temperature, precipitation], i) => ({
  time: new Date(2026, 11, 12, start + i).toISOString(), condition, temperature, precipitation,
}))
const days = (rows: [string, number, number, number][]) => rows.map(([condition, high, low, precipitation], i) => ({
  time: new Date(2026, 11, 12 + i, 12).toISOString(), condition, high, low, precipitation,
}))
const singapore = {
  location: 'Singapore', condition: 'partly-cloudy', temperature: 26, unit: '°C', high: 32, low: 25, humidity: 78, rainAt: new Date(2026, 11, 12, 13).toISOString(),
  hourly: hourly(8, [['partly-cloudy', 27, 10], ['cloudy', 28, 20], ['partly-cloudy', 29, 20], ['partly-cloudy', 30, 30], ['rainy', 31, 60], ['rainy', 30, 70]]),
  daily: days([['partly-cloudy', 32, 25, 30], ['rainy', 32, 26, 80], ['rainy', 31, 25, 70], ['lightning-rainy', 30, 24, 90], ['cloudy', 31, 25, 40], ['sunny', 33, 26, 10], ['partly-cloudy', 32, 25, 20],
    ['rainy', 31, 25, 60], ['partly-cloudy', 32, 26, 20], ['sunny', 33, 26, 10]]),
}
const phoenix = {
  location: 'Phoenix', condition: 'sunny', temperature: 58, unit: '°F', high: 71, low: 46, humidity: 20, rainAt: null,
  hourly: hourly(8, [['sunny', 52, 0], ['sunny', 56, 0], ['sunny', 60, 0], ['sunny', 63, 0], ['partly-cloudy', 66, 0], ['sunny', 69, 0]]),
  daily: days([['sunny', 71, 46, 0], ['sunny', 74, 48, 0], ['partly-cloudy', 69, 45, 10], ['windy', 63, 41, 0], ['sunny', 66, 43, 0], ['clear-night', 70, 47, 0], ['sunny', 72, 48, 0], ['partly-cloudy', 68, 46, 10], ['sunny', 70, 45, 0], ['sunny', 73, 47, 0]]),
}

// Round 11: single- and double-digit numbers mixed, to show the tabular columns line up.
const london = {
  location: 'London', condition: 'cloudy', temperature: 1, unit: '°C', high: 11, low: 0, humidity: 88, rainAt: null,
  hourly: hourly(8, [['cloudy', 1, 20], ['cloudy', 3, 30], ['rainy', 6, 60], ['rainy', 9, 70], ['cloudy', 11, 40], ['cloudy', 10, 20]]),
  daily: days([['cloudy', 11, 0, 30], ['rainy', 11, 7, 70], ['cloudy', 13, 7, 20], ['rainy', 14, 10, 80], ['rainy', 12, 8, 60], ['snowy', 4, -1, 50], ['cloudy', 9, 1, 20],
    ['sunny', 10, 2, 0], ['rainy', 8, 3, 70], ['cloudy', 7, 1, 30]]),
}
type Row = { label: string; pkg: V2WidgetPackage; footprints: string[] }
const rows: Row[] = [
  { label: 'Weather · current', pkg: weather.package, footprints: ['2x2', '4x2'] },
  { label: 'Forecast · current (retired)', pkg: forecast.package, footprints: ['4x2', '4x4'] },
  { label: 'Weather · proposed', pkg: proposedWeather, footprints: ['2x2', '4x2', '4x4'] },
  { label: 'Weather · proposed, Show: Days at 4×2 (replaces Forecast)', pkg: proposedForecast, footprints: ['4x2'] },
]

let n = 0
function Tile({ manifest, footprint, style, value, caption }: { manifest: V2WidgetPackage; footprint: string; style: DisplayStyle; value: object; caption: string }) {
  const [cols, rows] = footprint.split('x').map(Number) as [number, number]
  const i = ++n
  const widget: DisplayWidget = { id: ids(i), definitionId: ids(i + 500), settings: { label: 'Home' }, bindings: { weather: ids(i + 900) } }
  const state: V1RuntimeWidgetState = { instanceId: widget.id, availableActions: [], inputs: { weather: { availability: 'ready', receivedAt: now.toISOString(), value: value as never } } }
  return <figure style={{ margin: 0 }}>
    <figcaption style={{ font: '11px ui-monospace, monospace', color: 'var(--cap, #8a8f98)', marginBottom: 4 }}>{caption}</figcaption>
    <div data-tile={`${manifest.release}:${footprint}`} style={{ position: 'relative', ...size(cols, rows) }}>
      <WidgetV2 widget={widget} manifest={manifest} cols={cols} rows={rows} style={style} state={state} now={now} locale="en-GB"
        capabilities={fixtureCapabilities} onIntent={() => {}} />
    </div>
  </figure>
}

export function WeatherReworkFixture({ theme = 'solid-dark', only }: { theme?: Theme; only?: string }) {
  const { style: partial, page } = pages[theme]
  const style: DisplayStyle = { ...defaultDisplayStyle, ...partial }
  const shown = only ? rows.filter(r => r.label.toLowerCase().startsWith(only)) : rows
  return <StyledSurface style={style}>
    <div data-board="weather-rework" style={{ display: 'grid', gap: 22, padding: 20, width: 1080, ...page }}>
      {shown.map(row => <div key={row.label}>
        <div style={{ font: '600 13px ui-sans-serif, system-ui', color: theme.endsWith('light') ? '#333' : '#ddd', marginBottom: 8 }}>{row.label}</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 12 }}>
          {row.footprints.map(fp => <Tile key={fp} manifest={row.pkg} footprint={fp} style={style} value={singapore} caption={`${fp.replace('x', '×')} · Singapore`} />)}
          {row.footprints.includes('4x2') && <Tile manifest={row.pkg} footprint="4x2" style={style} value={phoenix} caption="4×2 · Phoenix °F" />}
        </div>
      </div>)}
    </div>
  </StyledSurface>
}


// ---------- More sizes (round 2)
const tempTitle = Text(deg(f('temperature')), { role: 'title', lines: 1, when: f('temperature') })
const glyphNow = wxIcon(f('condition'))
const hl = Label(join('  ', join('', 'H ', deg(f('high'))), join('', 'L ', deg(f('low')))), { lines: 1, color: 'secondary', when: f('high') })
const hint = VStack([VStack([rainLine], { gap: 0, when: rainAt }), VStack([condition], { gap: 0, when: not(rainAt) })], { gap: 0 })
const hint2 = VStack([VStack([rainLine], { gap: 0, when: rainAt }), VStack([hl], { gap: 0, when: not(rainAt) })], { gap: 0 })
const nowBlock = VStack([Caption(place, { lines: 1 }), big, Spacer(), HStack([...glyphNow, condition], { gap: 1 }), hint2], { gap: 0.5, align: 'start' })
// Round 3: glyph top right beside the place (2×2 A, 2×4).
const placeRow = HStack([Caption(place, { lines: 1, grow: true }), ...glyphNow], { gap: 1, align: 'start' })
const nowTall = VStack([placeRow, big, condition, hint2], { gap: 0.5, align: 'stretch' })
const small3 = VStack([placeRow, big, Spacer(), condition, hint2], { gap: 0.5, align: 'stretch' })
const centred = (node: V2WidgetNode) => VStack([node], { gap: 0, grow: true, align: 'center' })
// Round 13: time formats for the hourly lists. 'hour' = 08, 'time' = 08:00 / 8:00 AM, 'hourPeriod' = 8 AM (scratch format).
type TimeFormat = 'hour' | 'time' | 'hourPeriod' | 'hhmm' | 'timeWide'
const timeText = (fmt: TimeFormat) => fmt === 'hour' ? format.hour(item('time')) : fmt === 'time' ? format.time(item('time')) : (fmt as string) === 'hhmm' ? join('', format.hour(item('time')), ':00')
  : ({ op: 'format', value: item('time'), style: 'hourPeriod' } as never)
const hourRowWith = (fmt: TimeFormat) => HStack([
  VStack([Label(timeText(fmt), { lines: 1, color: 'secondary' })], { gap: 0, grow: true, align: 'start' }),
  centred(HStack(wxIcon(item('condition'), 'medium'), { gap: 0 })),
  VStack([HStack(padded(item('temperature'), deg(item('temperature'))), { gap: 0 })], { gap: 0, grow: true, align: 'end' }),
], { gap: 0 })
// 12-hour 8:00 AM is too wide for a third of a 2-column tile: the time takes the spare width, glyph and temperature sit right.
const hourRowWide = HStack([
  Label(format.time(item('time')), { lines: 1, color: 'secondary', grow: true }),
  ...wxIcon(item('condition'), 'medium'),
  HStack(padded(item('temperature'), deg(item('temperature'))), { gap: 0 }),
], { gap: 3 })
// Round 14 (Jimmy): 24h shows 08:00, 12h shows 8 AM. The time is right-aligned inside a fixed slot (a one-digit hour gets a
// leading figure space), so AM/PM line up while the column stays at the left. The glyph sits beside the time, as on the
// day list.
const h2 = format.hour(item('time'))
const twoDigitHour12 = or(eq(h2, '10'), eq(h2, '11'), eq(h2, '12'))
const period = { op: 'format', value: item('time'), style: 'hourPeriod' } as never
const clockLabel = (clock: '24' | '12') => clock === '24'
  ? [Label(join('', h2, ':00'), { lines: 1, color: 'secondary' })]
  : [Label(join('', FS, period), { lines: 1, color: 'secondary', when: not(twoDigitHour12) }), Label(period, { lines: 1, color: 'secondary', when: twoDigitHour12 })]
// The time slot has a fixed width (tabular digits, padded hour), so the glyph right after it lines up down the list.
const hourListFinal = (clock: '24' | '12') => HStack([
  ...clockLabel(clock),
  ...wxIcon(item('condition'), 'medium'),
  HStack(padded(item('temperature'), deg(item('temperature'))), { gap: 0, grow: true, justify: 'end' }),
], { gap: 2.5 })
const hourRowCentred = HStack([
  VStack([Label(format.hour(item('time')), { lines: 1, color: 'secondary' })], { gap: 0, grow: true, align: 'start' }),
  centred(HStack(wxIcon(item('condition'), 'medium'), { gap: 0 })),
  VStack([HStack(padded(item('temperature'), deg(item('temperature'))), { gap: 0 })], { gap: 0, grow: true, align: 'end' }),
], { gap: 0 })
const hourRow = HStack([
  Label(format.hour(item('time')), { lines: 1, color: 'secondary', grow: true }),
  ...wxIcon(item('condition')),
  Label(deg(item('temperature')), { lines: 1, grow: true, align: 'end' } as never),
], { gap: 2 })
// Round 7 day list (after Jimmy's reference): day, glyph in a centred column, then low (dim, no degree sign) and high.
const lowBare = format.number(item('low'), { digits: 0 })
const dayListRow = HStack([
  HStack([VStack([Label(dayName, { lines: 1 })], { gap: 0, grow: true, align: 'start' }), glyphColumn(false)], { gap: 0, grow: true }),
  HStack([...padded(item('low'), lowBare, { color: 'secondary' }), ...padded(item('high'), deg(item('high')))], { gap: 2, grow: true, justify: 'end' }),
], { gap: 1 })
const upDown = VStack([
  Label(join('', '↑', deg(f('high'))), { lines: 1, when: f('high') }),
  Label(join('', '↓', deg(f('low'))), { lines: 1, color: 'secondary', when: f('low') }),
], { gap: 0, align: 'end' })
const dailyHeader = HStack([
  VStack([Caption(place, { lines: 1 }), big], { gap: 0, grow: true, align: 'start' }),
  VStack([...wxIcon(f('condition')), upDown], { gap: 0.5, align: 'end' }),
], { gap: 2, align: 'start' })
// Hourly 2×2: the day list's shape with the hour in place of the day.
const hourListRow = HStack([
  HStack([VStack([Label(format.hour(item('time')), { lines: 1, color: 'secondary' })], { gap: 0, grow: true, align: 'start' }), glyphColumn(false)], { gap: 0, grow: true }),
  HStack([Label(deg(item('temperature')), { lines: 1 })], { gap: 0, grow: true, justify: 'end' }),
], { gap: 1 })
// Equal halves, so the temperatures' width never moves the glyph column.
const dayRowCompact = HStack([
  HStack([VStack([Label(dayName, { lines: 1 })], { gap: 0, grow: true, align: 'start' }), glyphColumn(false)], { gap: 0, grow: true }),
  HStack([Label(deg(item('high')), { lines: 1 }), Label(deg(item('low')), { lines: 1, color: 'secondary' })], { gap: 1.5, grow: true, justify: 'end' }),
], { gap: 1 })
const dayColChance = VStack([
  Caption(dayName, { lines: 1, color: 'secondary' }),
  ...wxIcon(item('condition'), 'medium'),
  Caption(format.percent(item('precipitation')), { lines: 1, color: 'accent', when: gte(item('precipitation'), 30) }),
  Caption(' ', { lines: 1, when: not(gte(item('precipitation'), 30)) }),
  Label(deg(item('high')), { lines: 1 }),
  Caption(deg(item('low')), { lines: 1, color: 'secondary' }),
], { gap: 1, align: 'center' })
const hoursPlain = (n: number) => Repeat('weather.hourly', n, hourCol(false), { axis: 'horizontal', gap: 0 })
const hourMini = VStack([Caption(format.hour(item('time')), { lines: 1, color: 'secondary' }), Label(deg(item('temperature')), { lines: 1 })], { gap: 0, align: 'center' })

type Opt = { size: string; option: string; note: string; layout: V2WidgetNode; group?: string; locale?: string }
const opts: Opt[] = [
  // Now
  { group: 'Now', size: '2x1', option: 'B', note: 'Temperature + high/low, glyph trailing', layout: HStack([VStack([tempTitle, hl], { gap: 0, grow: true }), ...glyphNow], { gap: 2 }) },
  { group: 'Now', size: '4x1', option: 'A', note: 'Now in one line', layout: HStack([...glyphNow, tempTitle, VStack([hint], { gap: 0, grow: true }), hl], { gap: 2 }) },
  { group: 'Now', size: '2x2', option: 'A', note: 'Glyph top right', layout: small3 },
  // Hourly
  { group: 'Hourly', size: '2x2', option: 'D', note: 'Now + next 4 hours · 24h', layout: VStack([HStack([tempTitle, Spacer(), ...glyphNow], { gap: 1 }), Spacer(), Repeat('weather.hourly', 4, hourListFinal('24'), { gap: 0.5 })], { gap: 1 }) },
  { group: 'Hourly', size: '2x2', option: 'D 12h', note: 'Now + next 4 hours · 12h', locale: 'en-US', layout: VStack([HStack([tempTitle, Spacer(), ...glyphNow], { gap: 1 }), Spacer(), Repeat('weather.hourly', 4, hourListFinal('12'), { gap: 0.5 })], { gap: 1 }) },
  { group: 'Hourly', size: '4x2', option: 'A', note: 'Header + 6 hours · 24h', layout: VStack([header42, Spacer(), hours(false)], { gap: 0 }) },
  { group: 'Hourly', size: '4x2', option: 'A 12h', note: 'Header + 6 hours · 12h', locale: 'en-US', layout: VStack([header42, Spacer(), hours(false, '12')], { gap: 0 }) },
  { group: 'Hourly', size: '2x4', option: 'B', note: 'Now + 6 hours · 24h', layout: VStack([nowTall, rule, Repeat('weather.hourly', 6, hourListFinal('24'), { gap: 1.5 })], { gap: 3 }) },
  { group: 'Hourly', size: '2x4', option: 'B 12h', note: 'Now + 6 hours · 12h', locale: 'en-US', layout: VStack([nowTall, rule, Repeat('weather.hourly', 6, hourListFinal('12'), { gap: 1.5 })], { gap: 3 }) },
  // Daily
  { group: 'Daily', size: '2x2', option: 'C', note: 'Now + next 4 days', layout: VStack([HStack([tempTitle, Spacer(), ...glyphNow], { gap: 1 }), Spacer(), Repeat('weather.daily', 4, dayListRow, { gap: 0.5, where: ahead })], { gap: 1 }) },
  { group: 'Daily', size: '4x2', option: 'B', note: 'Now line + 5 day columns', layout: VStack([nowLine, Spacer(), Repeat('weather.daily', 5, dayCol, { axis: 'horizontal', gap: 0, justify: 'between', where: ahead } as never)], { gap: 1 }) },
  { group: 'Daily', size: '2x4', option: 'A', note: 'Hourly 2×4 header + 6 days', layout: VStack([nowTall, rule, Repeat('weather.daily', 6, dayListRow, { gap: 1.5, where: ahead })], { gap: 3 }) },
  { group: 'Daily', size: '6x3', option: 'D', note: 'Header + 8 day columns', layout: VStack([header, rule, Repeat('weather.daily', 8, dayColChance, { axis: 'horizontal', gap: 0, justify: 'between', where: ahead } as never)], { gap: 3, justify: 'between' }) },
  // Forecast (combined)
  { group: 'Forecast', size: '4x4', option: 'A', note: 'Header, hours, 4 days', layout: VStack([header, rule, hours(true), rule, Repeat('weather.daily', 4, dayRow, { gap: 1.5, where: ahead })], { gap: 3.5, justify: 'between' }) },
  { group: 'Forecast', size: '4x6', option: 'D', note: 'Header, hours, 8 days', layout: VStack([header, rule, hours(true), rule, Repeat('weather.daily', 8, dayRow, { gap: 1.5, where: ahead, grow: true, justify: 'between' } as never)], { gap: 3.5 }) },
]
const optPackage = (o: Opt): V2WidgetPackage => defineWidget({
  key: 'haku.weather', release: `2.0.0-${o.size}-${o.option.replace(' ', '')}`, title: 'Weather',
  inputs: { weather: 'weather.forecast.v1' }, settings: { label: text('Name', 'Weather') },
  palette: templates.weatherPalette, container: templates.weatherContainer('weather'),
  layouts: { [o.size]: o.size === 'full' ? { padding: 8, background: templates.weatherContainer('weather').background, root: o.layout } : o.layout } as never,
}).package

const fullSize = { width: 800, height: 480 }
function SizeTile({ o, style, value, caption }: { o: Opt; style: DisplayStyle; value: object; caption: string }) {
  const manifest = optPackage(o)
  const [cols, rows] = o.size === 'full' ? [0, 0] : o.size.split('x').map(Number) as [number, number]
  const i = ++n
  const widget: DisplayWidget = { id: ids(i), definitionId: ids(i + 500), settings: { label: 'Home' }, bindings: { weather: ids(i + 900) } }
  const state: V1RuntimeWidgetState = { instanceId: widget.id, availableActions: [], inputs: { weather: { availability: 'ready', receivedAt: now.toISOString(), value: value as never } } }
  return <figure style={{ margin: 0 }}>
    <figcaption style={{ font: '11px ui-monospace, monospace', color: '#8a8f98', marginBottom: 4, maxWidth: o.size === 'full' ? 800 : size(cols, rows).width + 60 }}>{caption}</figcaption>
    <div data-tile={`${o.size}:${o.option}`} style={{ position: 'relative', ...(o.size === 'full' ? fullSize : size(cols, rows)) }}>
      <WidgetV2 widget={widget} manifest={manifest} cols={cols} rows={rows} style={style} state={state} now={now} locale={o.locale ?? 'en-GB'}
        capabilities={fixtureCapabilities} onIntent={() => {}} />
    </div>
  </figure>
}

export function WeatherSizesFixture({ theme = 'solid-dark', only }: { theme?: Theme; only?: string }) {
  const { style: partial, page } = pages[theme]
  const style: DisplayStyle = { ...defaultDisplayStyle, ...partial }
  const groups = [...new Set(opts.map(o => o.group ?? o.size))].filter(g => !only || only.split(',').includes(g))
  const ink = theme.endsWith('light') ? '#333' : '#ddd'
  return <StyledSurface style={style}>
    {/* Round 11: every number uses Geist's tabular figures (proposed text option \`tabular\`). */}
    <style>{'[data-board="weather-sizes"] .hd2-text { font-variant-numeric: tabular-nums; }'}</style>
    <div data-board="weather-sizes" style={{ display: 'grid', gap: 26, padding: 20, width: 1600, ...page }}>
      {groups.map(g => <div key={g}>
        <div style={{ font: '600 15px ui-sans-serif, system-ui', color: ink, marginBottom: 10 }}>{g === 'Forecast' ? 'Forecast (now + hours + days)' : g}</div>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 16 }}>
          {opts.filter(o => (o.group ?? o.size) === g).flatMap(o => [
            <SizeTile key={o.size + o.option} o={o} style={style} value={singapore} caption={`${o.size.replace('x', '×')} ${o.option} · ${o.note}`} />,
            ...(!o.option.startsWith('T') && ['2x1', '4x1', '2x2'].includes(o.size) ? [<SizeTile key={o.size + o.option + 'p'} o={o} style={style} value={phoenix} caption={`${o.size.replace('x', '×')} ${o.option} · Phoenix`} />] : []),
            ...(o.group !== 'Now' && !o.option.startsWith('T') && ['2x2', '2x4', '4x4', '4x6'].includes(o.size) ? [<SizeTile key={o.size + o.option + 'l'} o={o} style={style} value={london} caption={`${o.size.replace('x', '×')} ${o.option} · London`} />] : []),
          ])}
        </div>
      </div>)}
    </div>
  </StyledSurface>
}

