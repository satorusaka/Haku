// Calendar ranges for format 3 hosts (HAK-322): one checked report per resource, range and cap, shared for five
// minutes; a failed refresh keeps the last good report; a report for other dates is refused, never repaired.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { calendarRangeQuery, createCalendarRangeCache } from '../src/v1/modules/runtime/calendar-range.ts'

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
