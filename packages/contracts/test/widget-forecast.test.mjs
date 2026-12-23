import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mappedIcon, validateManifest, weatherConditionIcons, weatherConditions } from '@haku/contracts/widgets'

const codes = manifest => validateManifest(manifest).map(d => d.code + ' ' + d.path)
const widget = (root, inputs = { weather: { capability: 'weather.forecast.v1' } }) => ({
  formatVersion: 1, kind: 'widget', key: 'demo.forecast', release: '1.0.0', title: 'Forecast', inputs, settings: {},
  layouts: [{ footprint: '4x2', root }],
})
const hourly = item => ({ type: 'columns', source: { ref: 'weather.hourly' }, limit: 12, minWidth: 44, gap: 4, item })
const cell = { type: 'column', children: [
  { type: 'value', value: { ref: '$item.time' }, format: 'time' },
  { type: 'icon', name: { ref: '$item.condition', map: 'weather' } },
  { type: 'value', value: { ref: '$item.temperature' }, digits: 0 },
] }

test('every weather condition has a host glyph', () => {
  for (const condition of weatherConditions) assert.ok(weatherConditionIcons[condition], condition)
  assert.equal(mappedIcon('weather', 'partly-cloudy'), 'partly_cloudy_day')
  assert.equal(mappedIcon('weather', 'tornado'), undefined)
  assert.equal(mappedIcon('weather', null), undefined)
})

test('an icon maps only a weather condition field', () => {
  assert.deepEqual(codes(widget({ type: 'icon', name: { ref: 'weather.condition', map: 'weather' } })), [])
  assert.deepEqual(codes(widget({ type: 'icon', name: { ref: 'weather.location', map: 'weather' } })),
    ['ICON_MAP /layouts/0/root/name'])
  assert.deepEqual(codes(widget({ type: 'icon', name: { ref: 'weather.temperature', map: 'weather' } })),
    ['FIELD_TYPE /layouts/0/root/name'])
  assert.ok(codes(widget({ type: 'icon', name: { ref: 'weather.condition', map: 'moods' } })).length)
  // A plain ref names the icon directly (HAK-305): a condition such as "partly-cloudy" isn't a Material Symbols name
  // and draws an empty box, which is why weather icons go through the map.
  assert.deepEqual(codes(widget({ type: 'icon', name: { ref: 'weather.condition' } })), [])
})

test('columns repeat an item over a list, once and never nested', () => {
  assert.deepEqual(codes(widget(hourly(cell))), [])
  assert.deepEqual(codes(widget(hourly({ type: 'text', text: { ref: '$item.missing' } }))), ['FIELD_MISSING /layouts/0/root/item/text'])
  assert.deepEqual(codes(widget(hourly(hourly(cell)))), ['NESTED_LIST /layouts/0/root/item'])
  assert.deepEqual(codes(widget({ ...hourly(cell), source: { ref: 'weather.location' } })), ['LIST_REQUIRED /layouts/0/root/source'])
  assert.ok(codes(widget({ ...hourly(cell), limit: 30 })).length)
  assert.ok(codes(widget({ ...hourly(cell), minWidth: 4 })).length)
})

const curve = (domain, x = 'time') => ({
  type: 'chart', sources: { hours: { ref: 'weather.hourly' } }, summary: 'extrema',
  scales: { x: { kind: 'time', domain }, y: { kind: 'linear', domain: 'fit' } },
  marks: [{ type: 'line', source: 'hours', x, y: 'temperature', paint: 'accent', gaps: 'break' }],
})

test('a chart plots a forecast over its own instants', () => {
  assert.deepEqual(codes(widget(curve('items'))), [])
  // The window domain stays for history, so forecasts must say items.
  assert.deepEqual(codes(widget(curve('window'))), ['FIELD_TYPE /layouts/0/root/marks/0/x'])
  assert.deepEqual(codes(widget(curve('items', 'condition'))), ['FIELD_TYPE /layouts/0/root/marks/0/x'])
})

test('a repeat takes a separator from outside the list, and fills and fits (HAK-454)', () => {
  const days = extra => ({ type: 'repeat', source: { ref: 'weather.daily' }, limit: 10, fill: true, fit: true, item: { type: 'text', text: { ref: '$item.time' } }, ...extra })
  assert.deepEqual(codes(widget(days({ separator: { type: 'rule', axis: 'horizontal' } }))), [])
  // The separator sits between items, so it can't read one.
  assert.deepEqual(codes(widget(days({ separator: { type: 'text', text: { ref: '$item.time' } } }))), ['SCOPE_INVALID /layouts/0/root/separator/text'])
  assert.ok(codes(widget(days({ fit: 'yes' }))).length)
})

test('a forecast chart takes a monotone curve and half-step padding on items time only (HAK-458)', () => {
  const chart = x => ({ type: 'chart', sources: { a: { ref: 'weather.hourly' } }, summary: 'latest',
    scales: { x, y: { kind: 'linear', domain: 'fit', padding: 'auto' } },
    marks: [{ type: 'line', source: 'a', x: 'time', y: 'temperature', paint: 'accent', curve: 'monotone', gaps: 'break' }] })
  assert.deepEqual(codes(widget(chart({ kind: 'time', domain: 'items', padding: 'halfStep' }))), [])
  assert.ok(codes(widget(chart({ kind: 'time', domain: 'window', padding: 'halfStep' }))).includes('SCALE_PADDING /layouts/0/root/scales/x/padding'))
})
