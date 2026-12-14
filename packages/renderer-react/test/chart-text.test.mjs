import test from 'node:test'
import assert from 'node:assert/strict'
import { chooseTimeTicks, chooseValueTicks, describeChart, stepDecimals, timeTicks, windowPhrase } from '../src/v3/chart-text.ts'
import { clock, fixtures } from '../../../apps/server/dev/v3/history-fixtures-bridge.mjs'

const sg = { locale: 'en-GB', timeZone: 'Asia/Singapore', hourCycle: 'h23' }
const measure = text => text.length * 7
const at = text => Date.parse(text)

test('time ticks sit on the zone\'s wall clock, including half-hour offsets', () => {
  const start = at('2026-12-12T00:10:00Z'), end = at('2026-12-12T06:10:00Z')
  // Singapore is UTC+8, so local hours are UTC hours: 09:00 local is 01:00Z.
  assert.deepEqual(timeTicks(start, end, 120, sg).map(t => new Date(t.t).toISOString().slice(11, 16)), ['02:00', '04:00', '06:00'])
  const india = { ...sg, timeZone: 'Asia/Kolkata' }
  assert.deepEqual(timeTicks(start, end, 120, india).map(t => new Date(t.t).toISOString().slice(11, 16)), ['00:30', '02:30', '04:30'], 'UTC+5:30 even hours')
})

test('a 25-hour day keeps both 01:00 labels apart by offset', () => {
  const ny = { ...sg, timeZone: 'America/New_York' }
  const { labels } = chooseTimeTicks(at('2026-11-01T04:00:00Z'), at('2026-11-01T08:00:00Z'), 2000, measure, ny, 4)
  const texts = labels.map(l => l.text)
  assert.ok(texts.includes('01:00') && texts.some(text => text.startsWith('01:00 GMT')), texts.join(' | '))
})

test('the densest noncolliding ladder wins, then the window ends', () => {
  const start = at('2026-12-11T20:09:30Z'), end = at('2026-12-12T02:09:30Z')
  const wide = chooseTimeTicks(start, end, 600, measure, sg, 6)
  assert.equal(wide.interval, 30, 'six hours at 600 px fit a label every 30 minutes')
  const narrow = chooseTimeTicks(start, end, 200, measure, sg, 6)
  assert.equal(narrow.interval, 120)
  assert.deepEqual(narrow.labels.map(l => l.text), ['06:00', '08:00', '10:00'])
  const tiny = chooseTimeTicks(start, end, 76, measure, sg, 6)
  assert.equal(tiny.interval, undefined)
  assert.deepEqual(tiny.labels.map(l => [l.text, l.anchor]), [['04:09', 'start'], ['10:09', 'end']])
  assert.deepEqual(chooseTimeTicks(start, end, 60, measure, sg, 6).labels, [], 'too narrow even for the ends')
})

test('value ticks coarsen until they clear, and the top carries the unit', () => {
  assert.deepEqual(chooseValueTicks([20, 25], 1, 200, 14, '°C', sg).map(t => t.text), ['20', '21', '22', '23', '24', '25 °C'])
  assert.deepEqual(chooseValueTicks([20, 25], 1, 60, 14, '°C', sg).map(t => t.text), ['20', '22', '24 °C'], 'every second step clears 14 px lines in 60 px')
  assert.deepEqual(chooseValueTicks([0, 2.5], 0.5, 100, 14, 'kWh', sg).map(t => t.text), ['0.0', '0.5', '1.0', '1.5', '2.0', '2.5 kWh'])
  assert.deepEqual(chooseValueTicks([0, 1], 0.25, 10, 14, undefined, sg).map(t => t.text), ['1.00'])
  assert.equal(stepDecimals(0.5), 1)
  assert.equal(stepDecimals(2), 0)
})

const byId = Object.fromEntries(fixtures.map(f => [f.id, f]))
const now = Date.parse(clock)
const chartOf = summary => ({ type: 'chart', sources: {}, scales: {}, marks: [], summary })

test('descriptions state what the data proves', () => {
  const source = id => ({ label: byId[id].label, report: byId[id].report })
  assert.equal(windowPhrase(byId['indoor-history'].report, sg), 'last 6 hours')
  assert.equal(describeChart(chartOf('extrema'), { a: source('indoor-history') }, now, sg),
    'Living room, last 6 hours, latest 22.8°C, low 20.4°C, high 24.1°C, 40 minutes unknown.')
  assert.equal(describeChart(chartOf('compare'), { inside: source('indoor-history'), outside: source('outdoor-history') }, now, sg),
    'Living room, last 6 hours, Inside latest 22.8°C (40 minutes unknown), Outside latest 26.5°C (one hour unknown).')
  assert.equal(describeChart(chartOf('sum'), { e: source('energy-history') }, now, sg),
    'Energy, last 24 hours, 16.7 kWh known, current period partial, one hour unknown.')
  assert.equal(describeChart(chartOf('transitions'), { d: source('door-history') }, now, sg),
    'Front door, last 6 hours, 2 confirmed openings, still open at 10:09, one hour unknown.')
  assert.match(describeChart(chartOf('latest'), { a: source('stale-history') }, now, sg), /last updated 10:09, stale\.$/)
  assert.equal(describeChart(chartOf('latest'), { a: source('empty-history') }, now, sg), 'Living room (no readings), last 6 hours, no readings.')
  assert.equal(describeChart(chartOf('latest'), { a: { label: 'History unavailable' } }, now, sg), 'History unavailable, unavailable.')
})
