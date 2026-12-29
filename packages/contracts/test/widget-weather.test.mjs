import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mappedTint, validateManifest, weatherConditionColors, weatherConditions, weatherSlate } from '../src/widgets/index.ts'
import weather from '../../../examples/widgets/weather.ts'
import hourly from '../../../examples/widgets/hourly.ts'
import daily from '../../../examples/widgets/daily.ts'
import forecast from '../../../examples/widgets/forecast.ts'

const codes = manifest => validateManifest(manifest).map(d => d.code + ' ' + d.path)
const widget = (root, layout = {}) => ({
  formatVersion: 1, kind: 'widget', key: 'demo.days', release: '1.0.0', title: 'Days', inputs: { weather: { capability: 'weather.forecast.v1' } }, settings: {},
  layouts: [{ footprint: '4x4', root, ...layout }],
})
const find = (node, test, out = []) => {
  if (node && typeof node === 'object') { if (test(node)) out.push(node); for (const value of Object.values(node)) find(value, test, out) }
  return out
}
const days = (item, options = {}) => ({ type: 'repeat', source: { ref: 'weather.daily' }, limit: 8, ahead: true, scale: { low: 'low', high: 'high' }, item, ...options })
const bar = { type: 'span', from: { ref: '$item.low' }, to: { ref: '$item.high' }, min: { ref: '$list.low' }, max: { ref: '$list.high' } }

test('the four weather widgets come in their chosen sizes (HAK-814) and validate (HAK-313)', () => {
  const sizes = { weather: ['2x1, 3x1', '2x2, 3x2', '4x1', '4x2'], hourly: ['2x2', '2x4, 2x5, 2x6', '3x2, 4x2, 5x2, 6x2'],
    daily: ['2x2', '2x4, 2x5', '3x2, 4x2, 5x2, 6x2', '4x3, 5x3, 6x3, 7x3, 8x3'], forecast: ['4x4, 5x4, 6x4, 7x4, 8x4, 4x5, 5x5, 6x5, 7x5, 8x5, 4x6, 5x6, 6x6, 7x6, 8x6'] }
  for (const [name, manifest] of Object.entries({ weather, hourly, daily, forecast })) {
    assert.deepEqual(validateManifest(manifest), [], name)
    assert.deepEqual(manifest.layouts.map(layout => layout.footprint).sort(), sizes[name], name)
    // Every size takes the condition's colour.
    for (const layout of manifest.layouts) assert.deepEqual(layout.tint, { map: 'weather', value: { ref: 'weather.condition' } }, name)
  }
  // Day lists show the days ahead; Forecast's bars share one scale.
  for (const node of find(daily.layouts, node => node.type === 'repeat')) assert.equal(node.ahead, true)
  // One bar per alternative day list: Forecast fits from nine days down to three (doc 36).
  assert.equal(find(forecast.layouts, node => node.type === 'span').length, 7)
})

test('a repeat keeps days ahead only over timed items, and scales only numeric fields', () => {
  assert.deepEqual(codes(widget(days(bar))), [])
  assert.deepEqual(codes(widget(days(bar, { scale: { low: 'low', high: 'condition' } }))), ['SCALE_FIELD /layouts/0/root/scale'])
  // $list.low and $list.high exist only with a scale.
  const { scale, ...unscaled } = days(bar)
  assert.deepEqual(codes(widget(unscaled)), ['FIELD_MISSING /layouts/0/root/item/max', 'FIELD_MISSING /layouts/0/root/item/min'])
  assert.deepEqual(codes(widget(days(days(bar)))), ['NESTED_LIST /layouts/0/root/item'])
  assert.ok(codes(widget(days(bar, { limit: 30 }))).length)
  // A leading rule and an empty note are checked outside the list.
  assert.deepEqual(codes(widget(days(bar, { leading: { type: 'rule', axis: 'horizontal' }, empty: { type: 'text', text: 'No daily forecast' } }))), [])
  assert.ok(codes(widget(days(bar, { empty: { type: 'text', text: { ref: '$item.time' } } }))).length)
})

test('hour and weekday formats read instants', () => {
  const value = format => days({ type: 'value', value: { ref: '$item.time' }, format, pad: 2 })
  for (const format of ['hour', 'hourOfDay', 'weekday']) assert.deepEqual(codes(widget(value(format))), [])
  assert.deepEqual(codes(widget(days({ type: 'value', value: { ref: '$item.high' }, format: 'weekday' }))), ['FIELD_TYPE /layouts/0/root/item/value'])
})

test('the condition tint is the host colour for a condition field, a slate without one', () => {
  for (const condition of weatherConditions) assert.match(weatherConditionColors[condition], /^#[0-9a-f]{6}$/)
  assert.equal(mappedTint('weather', 'sunny'), '#3f78b0')
  assert.equal(mappedTint('weather', null), weatherSlate)
  assert.equal(mappedTint('weather', 'tornado'), weatherSlate)
  const tint = value => widget({ type: 'text', text: 'Now' }, { tint: { map: 'weather', value: { ref: value } } })
  assert.deepEqual(codes(tint('weather.condition')), [])
  assert.deepEqual(codes(tint('weather.location')), ['ICON_MAP /layouts/0/tint/name'])
})
