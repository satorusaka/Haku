import test from 'node:test'
import assert from 'node:assert/strict'
import { environment, formatValue, itemScope, tilePaint } from '../src/widgets/model.ts'
import { repeatedItems } from '../src/widgets/repeat-model.ts'

const ref = name => ({ ref: name })
const env = environment('4x4', { timeZone: 'Asia/Singapore', locale: 'en-GB', hourCycle: 'h23', now: Date.parse('2026-12-12T00:40:00Z') })
const at = { $item: { time: '2026-12-12T00:00:00Z', low: 7, high: 31 } }

test('forecast formats read the household clock, as v2 (HAK-313)', () => {
  assert.equal(formatValue({ type: 'value', format: 'hour', value: ref('$item.time') }, at, env), '08')
  assert.equal(formatValue({ type: 'value', format: 'hourOfDay', value: ref('$item.time') }, at, env), '08:00')
  assert.equal(formatValue({ type: 'value', format: 'weekday', value: ref('$item.time') }, at, env), 'Sat')
  const twelve = { ...env, hourCycle: 'h12', locale: 'en-US' }
  assert.equal(formatValue({ type: 'value', format: 'hour', value: ref('$item.time') }, { $item: { time: '2026-12-12T12:00:00Z' } }, twelve), '08')
  assert.equal(formatValue({ type: 'value', format: 'hourOfDay', value: ref('$item.time'), pad: 2 }, at, twelve), ' 8 AM')
  // pad 2 puts a figure space before one digit, so a column lines up on its last digit.
  assert.equal(formatValue({ type: 'value', value: ref('$item.low'), digits: 0, unit: '°', pad: 2 }, at, env), ' 7°')
  assert.equal(formatValue({ type: 'value', value: ref('$item.high'), digits: 0, unit: '°', pad: 2 }, at, env), '31°')
})

test('a repeat keeps the days ahead and scales to the items shown', () => {
  const day = (offset, low, high) => ({ time: new Date(Date.parse('2026-12-12T04:00:00Z') + offset * 86_400_000).toISOString(), low, high })
  const scope = { weather: { daily: [day(-1, 0, 40), day(0, 20, 35), day(1, 25, 32), day(2, 24, 30), day(3, 22, 33), day(4, 10, 39)] } }
  const shown = repeatedItems({ type: 'repeat', source: ref('weather.daily'), limit: 3, ahead: true, scale: { low: 'low', high: 'high' }, item: { type: 'rule' } }, scope, env)
  assert.deepEqual(shown.items.map(item => item.low), [25, 24, 22])
  assert.equal(shown.list.low, 22)
  assert.equal(shown.list.high, 33)
  assert.equal(repeatedItems({ type: 'repeat', source: ref('weather.daily'), limit: 9, item: { type: 'rule' } }, scope, env).items.length, 6)
  assert.equal(repeatedItems({ type: 'repeat', source: ref('weather.missing'), limit: 9, item: { type: 'rule' } }, scope, env), undefined)
})

test('tinted appearance keeps a condition-tinted tile on the theme surface, so its ink follows the theme', () => {
  // Brand paint turns rain chances and range bars white; on a light tinted tile that was white on white.
  assert.equal(tilePaint({ conditionTint: '#3f4b58', tinted: false }), 'brand')
  assert.equal(tilePaint({ conditionTint: '#3f4b58', tinted: true }), undefined)
  assert.equal(tilePaint({ surface: 'brand', tinted: true }), undefined)
  assert.equal(tilePaint({ artwork: {}, tinted: false }), 'brand')
  assert.equal(tilePaint({ artwork: { image: 'a.jpg' }, tinted: true }), 'artwork')
  assert.equal(tilePaint({ tinted: false }), undefined)
})

test('times in a report that names its time zone read as clocks there', () => {
  // 2:20 PM on Tuesday in Singapore is 1:20 AM on Tuesday in New York.
  const here = { ...env, now: Date.parse('2026-12-22T06:20:00Z') }
  const away = { weather: {
    timeZone: 'America/New_York', rainAt: '2026-12-22T08:00:00Z',
    // Each at midday in New York, which is the next day in Singapore.
    daily: ['2026-12-22T17:00:00Z', '2026-12-23T17:00:00Z'].map(time => ({ time })),
  } }
  const text = (format, value, scope) => formatValue({ type: 'value', format, value: ref(value) }, scope, here)
  assert.equal(text('hourOfDay', 'weather.rainAt', away), '03:00')
  const days = repeatedItems({ type: 'repeat', source: ref('weather.daily'), limit: 9, ahead: true, item: { type: 'rule' } }, away, here)
  assert.deepEqual(days.items.map(item => item.time), ['2026-12-23T17:00:00Z'])
  assert.equal(text('weekday', '$item.time', { ...itemScope(ref('weather.daily'), away), $item: days.items[0] }), 'Wed')
  // A zone the browser doesn't know, or none, keeps the household's.
  assert.equal(text('hourOfDay', 'weather.rainAt', { weather: { ...away.weather, timeZone: 'Mars/Base' } }), '16:00')
  assert.equal(text('hourOfDay', 'weather.rainAt', { weather: { ...away.weather, timeZone: undefined } }), '16:00')
})

test('a value that rounds to zero has no minus sign', () => {
  const text = (value, digits) => formatValue({ type: 'value', value: ref('$item.low'), unit: '°', ...(digits === undefined ? {} : { digits }) }, { $item: { low: value } }, env)
  assert.equal(text(-0.4, 0), '0°')
  assert.equal(text(-0.04, 1), '0.0°')
  assert.equal(text(-0.6, 0), '-1°')
  assert.equal(text(-0.4), '-0.4°')
})
