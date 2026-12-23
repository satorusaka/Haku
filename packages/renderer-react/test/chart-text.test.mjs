import test from 'node:test'
import assert from 'node:assert/strict'
import { chooseBucketLabels, chooseCategoryLabels, chooseTimeTicks, chooseValueTicks, describeChart, periodText, ruleText, stepDecimals, timeTicks, windowPhrase } from '../src/widgets/chart-text.ts'
import { clock, fixtures } from '../../../apps/server/dev/widgets/history-fixtures-bridge.mjs'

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

test('category labels thin out from the last when they collide; day bars name each bar, shortest format that fits (HAK-484)', () => {
  const bands = ['Living', 'Bed', 'Study', 'Kids', 'Kitchen'].map((text, i) => ({ at: 50 + i * 100, text }))
  assert.deepEqual(chooseCategoryLabels(bands, 500, measure, 4).map(l => l.text), ['Living', 'Bed', 'Study', 'Kids', 'Kitchen'])
  assert.deepEqual(chooseCategoryLabels(bands.map(b => ({ ...b, at: b.at / 5 })), 100, measure, 4).map(l => l.text), ['Bed', 'Kitchen'],
    'every third fits at 100 px, counted back from the last')
  const day = 86_400_000, start = at('2026-12-05T16:00:00Z') // Sunday 6 December, local midnight
  const buckets = Array.from({ length: 7 }, (_, i) => ({ at: 40 + i * 80, t: start + i * day, span: day }))
  assert.deepEqual(chooseBucketLabels(buckets, 560, measure, sg, 4).labels.map(l => l.text), ['Sun 6', 'Mon 7', 'Tue 8', 'Wed 9', 'Thu 10', 'Fri 11', 'Sat 12'])
  const narrow = chooseBucketLabels(buckets.map(b => ({ ...b, at: b.at / 4 })), 140, measure, sg, 4)
  assert.deepEqual(narrow.labels.map(l => l.text), ['S', 'M', 'T', 'W', 'T', 'F', 'S'])
  assert.equal(narrow.text(start + 6 * day, day), 'S', 'the pill uses the same format')
  assert.equal(chooseBucketLabels(buckets.map(b => ({ ...b, span: 3_600_000 })), 560, measure, sg, 4), undefined, 'hours take the time ladder')
  // A rolling day that ends now names the day it ends on: today.
  assert.equal(chooseBucketLabels([{ at: 40, t: at('2026-12-11T02:09:30Z'), span: day }], 80, measure, sg, 4).labels[0].text, 'Sat 12')
})

test('the current label, rule values and lists in words (HAK-485, HAK-486)', () => {
  assert.equal(periodText(at('2026-12-12T02:00:00Z'), 3_600_000, sg), '10:00')
  assert.equal(periodText(at('2026-12-11T16:00:00Z'), 86_400_000, sg), 'Sat 12')
  assert.equal(ruleText('{value} AVG', 10.84, sg), '10.8 AVG')
  assert.equal(ruleText('{value} ppm', 1000, sg), '1,000 ppm')
  const parts = { type: 'chart', sources: { m: { ref: 'm.entries' } }, scales: {}, summary: 'latest',
    marks: [{ type: 'parts', source: 'm', value: 'value', paint: 'entry', shape: 'ring', center: { total: true, unit: 'kW' } }] }
  const items = [['Aircon', 1.2], ['Kitchen', 0.62], ['Idle', null]].map(([name, value]) => ({ value, entry: { name } }))
  assert.equal(describeChart(parts, { m: { label: 'Power now', items } }, 0, sg), 'Power now, Aircon 1.2 kW, Kitchen 0.62 kW, total 1.82 kW.')
  const rooms = { type: 'chart', sources: { r: { ref: 'r.entries' } }, scales: { x: { kind: 'category', field: 'entry.name' }, y: { kind: 'linear', domain: 'fit', unit: '°C' } }, summary: 'latest',
    marks: [{ type: 'bar', source: 'r', x: 'entry.name', y: 'value', paint: 'accent' }] }
  assert.equal(describeChart(rooms, { r: { label: 'Rooms', items: [{ value: 22.8, entry: { name: 'Living' } }] } }, 0, sg), 'Rooms, Living 22.8°C.')
  assert.equal(describeChart(rooms, { r: { label: 'Rooms', items: [] } }, 0, sg), 'Rooms, no readings.')
})

test('day bars: a short weekday pill reads today; a month of days shows its dates every seventh bar and the last (HAK-488)', () => {
  const day = 86_400_000, start = at('2026-12-05T16:00:00Z')
  const week = Array.from({ length: 7 }, (_, i) => ({ at: 20 + i * 40, t: start + i * day, span: day }))
  const now = at('2026-12-12T02:09:30Z')
  const short = chooseBucketLabels(week, 280, text => text.length * 7, sg, 4, now)
  assert.deepEqual(short.labels.map(l => l.text), ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'])
  assert.equal(short.text(start + 6 * day, day), 'today', 'the bar that holds now')
  assert.equal(short.text(start + 5 * day, day), 'Fri')
  const first = at('2026-11-30T16:00:00Z') // 1 December, local midnight
  const month = Array.from({ length: 31 }, (_, i) => ({ at: 5 + i * 10, t: first + i * day, span: day }))
  const dates = chooseBucketLabels(month, 310, measure, sg, 4, now)
  assert.deepEqual(dates.labels.map(l => l.text), ['1', '8', '15', '22', '29', '31'].filter(text => dates.labels.some(l => l.text === text)))
  assert.equal(dates.labels[0].text, '1')
  assert.equal(dates.labels.at(-1).text, '31')
  assert.equal(dates.text(first + 11 * day, day), '12', 'the pill names the date')
})

test('a window of a day reads in clock times, without the next midnight (HAK-488)', () => {
  const ticks = chooseTimeTicks(at('2026-12-11T16:00:00Z'), at('2026-12-12T16:00:00Z'), 280, measure, sg, 4)
  assert.equal(ticks.labels[0].text, '00:00')
  assert.ok(ticks.labels.every(label => !/Sat|Sun/.test(label.text)))
  assert.notEqual(ticks.labels.at(-1).text, '00:00')
})
