// Calendar ranges for displays and Studio (HAK-322): one checked report per resource, range and cap, shared for five
// minutes; a failed refresh keeps the last good report; a report for other dates is refused, never repaired.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { V1Problem } from '../src/v1/problem.ts'
import { calendarIds, calendarRangeQuery, createCalendarRangeCache, readCalendarRanges } from '../src/v1/modules/runtime/calendar-range.ts'

const query = { start: '2026-11-30', end: '2027-01-11', maxItems: 80 }
const report = (extra = {}) => ({
  zone: 'Asia/Singapore', range: { start: query.start, end: query.end }, coverage: [{ start: query.start, end: query.end }],
  truncated: false, maxItems: 80, asOf: '2026-12-17T01:00:00Z', calendars: [{ name: 'Family' }],
  events: [{ id: 'e1', title: 'Dinner', start: '2026-12-18T11:00:00+08:00', end: '2026-12-18T13:00:00+08:00', allDay: false, calendarIndex: 0 }],
  ...extra,
})

test('a range is fetched once and shared for five minutes, then refreshed', async () => {
  let now = 0, calls = 0
  const cache = createCalendarRangeCache(() => now)
  const fetch = async () => { calls++; return { report: report() } }
  const [a, b] = await Promise.all([cache.get('r1', query, fetch), cache.get('r1', query, fetch)])
  assert.equal(calls, 1)
  assert.equal(a, b)
  now = 4 * 60_000
  await cache.get('r1', query, fetch)
  assert.equal(calls, 1)
  now = 6 * 60_000
  await cache.get('r1', query, fetch)
  assert.equal(calls, 2)
  // Another range or cap is its own entry.
  await cache.get('r1', { ...query, maxItems: 40 }, async () => { calls++; return { report: report({ maxItems: 40 }) } })
  assert.equal(calls, 3)
})

test('a failed refresh keeps the last good report; with none it fails', async () => {
  let now = 0
  const cache = createCalendarRangeCache(() => now)
  const good = await cache.get('r1', query, async () => ({ report: report() }))
  now = 10 * 60_000
  assert.equal(await cache.get('r1', query, async () => undefined), good)
  await assert.rejects(cache.get('r2', query, async () => undefined), { code: 'CALENDAR_UNAVAILABLE' })
})

test('a report for other dates or with bad events is refused', async () => {
  const cache = createCalendarRangeCache()
  await assert.rejects(cache.get('r1', query, async () => ({ report: report({ range: { start: '2026-12-01', end: '2027-01-11' }, coverage: [] }) })),
    { code: 'CALENDAR_INVALID' })
  await assert.rejects(cache.get('r2', query, async () => ({ report: report({ events: [{ id: 'x', title: 'Bad', start: 'soon', end: 'later', allDay: false, calendarIndex: 0 }] }) })),
    { code: 'CALENDAR_INVALID' })
})

test('the query asks for 1 to 160 days and at most 80 events', () => {
  assert.ok(calendarRangeQuery.safeParse({ ...query, maxItems: '80' }).success)
  assert.ok(!calendarRangeQuery.safeParse({ ...query, maxItems: '81' }).success)
  assert.ok(!calendarRangeQuery.safeParse({ ...query, start: query.end, end: query.start }).success)
  assert.ok(!calendarRangeQuery.safeParse({ start: '2026-01-01', end: '2026-12-31', maxItems: 10 }).success)
})

// HAK-353: an input bound to several calendars reads each (cached on its own) and merges them in binding order.
test('several calendars merge into one report, each in its own colour', async () => {
  const cache = createCalendarRangeCache()
  const family = report()
  const work = report({ calendars: [{ name: 'Provider name' }], events: [
    { id: 'w1', title: 'Stand-up', start: '2026-12-18T09:00:00+08:00', end: '2026-12-18T09:15:00+08:00', allDay: false, calendarIndex: 0 },
    { id: 'e1', title: 'Dinner', start: '2026-12-18T11:00:00+08:00', end: '2026-12-18T13:00:00+08:00', allDay: false, calendarIndex: 0 },
  ] })
  const read = (id, value) => () => cache.get(id, query, async () => ({ report: value }))
  const merged = await readCalendarRanges([{ name: 'Family', color: 'pink', read: read('a', family) }, { name: 'Work', color: 'teal', read: read('b', work) }], query, 'Asia/Singapore')
  assert.deepEqual(merged.calendars, [{ name: 'Family', color: 'pink' }, { name: 'Work', color: 'teal' }])
  // The shared dinner shows once, as Family's; the stand-up is Work's. Each carries its calendar's colour (HAK-371).
  assert.deepEqual(merged.events.map(event => [event.id, event.calendarIndex, event.color]), [['w1', 1, 'teal'], ['e1', 0, 'pink']])
  // One that fails leaves its days unknown; when every one fails the read fails.
  const down = () => Promise.reject(new V1Problem(503, 'CALENDAR_UNAVAILABLE', 'The calendar is not connected.'))
  const partial = await readCalendarRanges([{ name: 'Family', read: read('a', family) }, { name: 'Work', read: down }], query, 'Asia/Singapore')
  assert.deepEqual(partial.coverage, [])
  assert.equal(partial.events.length, 1)
  await assert.rejects(readCalendarRanges([{ name: 'A', read: down }, { name: 'B', read: down }], query, 'Asia/Singapore'), { code: 'CALENDAR_UNAVAILABLE' })
  // One calendar answers as it is, in its colour; the cached report keeps none of it, so a new colour shows at once.
  const alone = await readCalendarRanges([{ name: 'Family', color: 'teal', read: read('a', family) }], query, 'Asia/Singapore')
  assert.deepEqual(alone, { ...await read('a', family)(), calendars: [{ name: 'Family', color: 'teal' }],
    events: family.events.map(event => ({ ...event, color: 'teal' })) })
  const recoloured = await readCalendarRanges([{ name: 'Family', color: 'green', read: read('a', family) }], query, 'Asia/Singapore')
  assert.deepEqual(recoloured.events.map(event => event.color), ['green'])
})

test('the path names any number of calendars, each once', () => {
  const id = n => `00000000-0000-4000-8000-00000000000${n}`
  assert.deepEqual(calendarIds.parse(id(1)), [id(1)])
  assert.deepEqual(calendarIds.parse([1, 2, 3].map(id).join(',')), [1, 2, 3].map(id))
  assert.ok(!calendarIds.safeParse([1, 1].map(id).join(',')).success)
  assert.equal(calendarIds.parse([1, 2, 3, 4, 5, 6, 7, 8, 9].map(id).join(',')).length, 9)
  assert.ok(!calendarIds.safeParse(id(1) + ',nope').success)
})
