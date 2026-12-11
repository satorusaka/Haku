import {
  Bar, bind, Caption, defineWidget, fallback, format, HStack, item, join, Label, match, max, min, not, Repeat, setting, templates, text, Text,
  VStack, Well,
} from '../src/index.ts'

// Forecast (HA round-out, part 4) for weather.forecast.v1's daily forecast: the days ahead with each day's glyph, high and
// low, and a bar from low to high on the scale of the whole span, so warm and cool days read at a glance. Tinted by the
// condition now, like Weather. It reads only the standard report, so any weather source with a daily forecast fills it.
const daily = 'weather.daily'
const degrees = (value: Parameters<typeof format.number>[0]) => format.number(value, { digits: 0, unit: '°' })
// "Today", then the short weekday.
const dayName = fallback(match(format.dayOffset(item('time')), { 0: 'Today' }), format.weekday(item('time')))
const glyph = templates.weatherIcon(item('condition'))
const span = (axis: 'horizontal' | 'vertical') => Bar(item('high'), {
  from: item('low'), min: min(bind(daily), 'low'), max: max(bind(daily), 'high'), axis,
})
const header = (days: string) => Caption(join(' · ', fallback(bind('weather.location'), setting('label')), days), { lines: 1 })
const empty = Label('No daily forecast', { when: not(bind('weather.daily.0')) })

// 4×2: five columns, each the day, its glyph, the high over a vertical bar and the low beneath. Without a daily forecast it
// says so under the place's name.
const column = VStack([
  Caption(dayName, { lines: 1, color: 'secondary' }),
  ...glyph,
  Text(degrees(item('high')), { lines: 1 }),
  span('vertical'),
  Caption(degrees(item('low')), { lines: 1, color: 'secondary' }),
], { gap: 0.5, align: 'center' })

// 4×4: a row a day: the day, chance of rain and glyph, then the low, a bar across the week's span and the high.
// The two halves take equal shares whatever their text, so the bars line up down the week.
const row = HStack([
  HStack([
    Text(dayName, { lines: 1, grow: true }),
    Caption(format.percent(item('precipitation')), { lines: 1, color: 'secondary', when: item('precipitation') }),
    ...glyph,
  ], { gap: 2, grow: true }),
  HStack([
    Label(degrees(item('low')), { lines: 1, color: 'secondary' }),
    span('horizontal'),
    Text(degrees(item('high')), { lines: 1 }),
  ], { gap: 2, grow: true }),
], { gap: 3 })

export default defineWidget({
  key: 'haku.forecast', release: '1.0.0', title: 'Forecast',
  inputs: { weather: 'weather.forecast.v1' },
  settings: { label: text('Name', 'Forecast') },
  palette: templates.weatherPalette,
  container: templates.weatherContainer('weather'),
  layouts: {
    // The days fill a well, as Weather's hours do, so the columns share its width; at this height there is no room for a header.
    '4x2': VStack([
      Well([Repeat(daily, 5, column, { axis: 'horizontal', gap: 0 })], { grow: true, when: bind('weather.daily.0') }),
      VStack([header('5 days'), empty], { gap: 2, when: not(bind('weather.daily.0')) }),
    ], { gap: 0 }),
    '4x4': VStack([header('7 days'), Repeat(daily, 7, row, { gap: 2 }), empty], { gap: 2 }),
  },
  preview: {
    inputs: {
      weather: {
        location: 'Singapore', condition: 'rainy', temperature: 27, unit: '°C', high: 31, low: 25, humidity: 82, rainAt: null, hourly: [],
        daily: [
          ['rainy', 31, 25, 80], ['partly-cloudy', 32, 25, 30], ['sunny', 33, 26, 10], ['rainy', 30, 24, 70],
          ['cloudy', 31, 25, 40], ['lightning-rainy', 29, 24, 90], ['sunny', 32, 25, 10],
        ].map(([condition, high, low, precipitation], index) => ({
          time: `2026-12-0${index + 1}T12:00:00+08:00`, condition, high, low, precipitation,
        })),
      },
    },
  },
})
