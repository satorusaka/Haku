// An adapter or extension calendar reports calendar.events.v1 only; Haku answers calendar.range.v1 from that report so
// Calendar widgets (and Smart rotate's Event starting) work with it, as they do with Home Assistant.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkCalendarRange } from '@haku/contracts/widgets'
import { rangeFromEvents, withCalendarRange } from '../src/v1/modules/integrations/calendar-events-range.ts'

const zone = 'Asia/Singapore'
const now = Date.parse('2026-12-20T02:00:00Z') // 10 AM on 20 December in Singapore

test('a calendar that reports events also offers ranges; other resources keep their capabilities', () => {
  assert.deepEqual(withCalendarRange({ key: 'calendar.family', capabilities: ['calendar.events.v1'] }).capabilities,
    ['calendar.events.v1', 'calendar.range.v1'])
  const speaker = { key: 'media.living-room', capabilities: ['media.playback.v1'] }
  assert.equal(withCalendarRange(speaker), speaker)
})

test('the events report answers a range from today, keeping all-day events as civil dates', () => {
  const value = { events: [
    { title: 'Dinner', start: '2026-12-20T11:00:00Z', end: '2026-12-20T12:00:00Z', allDay: false, calendar: 'Family' },
    // Midnight to midnight in the household zone.
    { title: 'Holiday', start: '2026-12-24T16:00:00Z', end: '2026-12-25T16:00:00Z', allDay: true, calendar: 'Family' },
    { title: 'Next year', start: '2027-01-05T01:00:00Z', end: '2027-01-05T02:00:00Z', allDay: false, calendar: 'Family' },
  ] }
  const range = { start: '2026-12-14', end: '2026-12-28' }
  const report = rangeFromEvents(value, 'Family', range, 80, zone, now)
  assert.deepEqual(checkCalendarRange(report).issues, [])
  assert.deepEqual(report.coverage, [{ start: '2026-12-20', end: '2026-12-28' }])
  assert.equal(report.truncated, false)
  assert.deepEqual(report.calendars, [{ name: 'Family' }])
  assert.deepEqual(report.events.map(event => [event.title, event.start, event.end, event.allDay]), [
    ['Dinner', '2026-12-20T11:00:00.000Z', '2026-12-20T12:00:00.000Z', false],
    ['Holiday', '2026-12-25', '2026-12-26', true],
  ])
})

test('a full events report knows only the days before its last event, and says it was cut short', () => {
  const events = Array.from({ length: 40 }, (_, index) => ({
    title: 'Busy ' + index, start: new Date(now + index * 3_600_000).toISOString(), end: new Date(now + (index + 1) * 3_600_000).toISOString(), allDay: false,
  }))
  const report = rangeFromEvents({ events }, 'Work', { start: '2026-12-20', end: '2026-12-27' }, 80, zone, now)
  assert.deepEqual(checkCalendarRange(report).issues, [])
  assert.equal(report.truncated, true)
  // The 40th event starts at 1 AM on 22 December: the 20th and 21st are fully known.
  assert.deepEqual(report.coverage, [{ start: '2026-12-20', end: '2026-12-22' }])
})

test('a range wholly in the past has no coverage', () => {
  const report = rangeFromEvents({ events: [] }, 'Family', { start: '2026-11-01', end: '2026-12-01' }, 80, zone, now)
  assert.deepEqual(report.coverage, [])
  assert.deepEqual(checkCalendarRange(report).issues, [])
})
