// Reading calendar files for extensions (HAK-551): what events a file has on the asked dates.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readCalendarFile } from '@haku/extension-host/calendar-file'

const zone = 'Asia/Singapore'
const lines = (...parts) => parts.flat(Infinity).join('\r\n') + '\r\n'
const event = (...body) => ['BEGIN:VEVENT', 'DTSTAMP:20260101T000000Z', ...body, 'END:VEVENT']
const calendar = (...events) => lines('BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Test//EN', ...events, 'END:VCALENDAR')
const read = (text, start, end, options = {}) => readCalendarFile(text, { start, end, zone, maxItems: 500, ...options })
/** Each event as `start title`, which is what most tests are about. */
const list = (text, start, end, options) => read(text, start, end, options).events.map(item => `${item.allDay ? item.startDate : item.start} ${item.title}`)

test('reads the events on the asked dates, earliest first', () => {
  const file = calendar(
    event('UID:late', 'SUMMARY:Dinner', 'DTSTART:20261222T110000Z', 'DTEND:20261222T130000Z', 'LOCATION:12 Kent Road\\, Level 2'),
    event('UID:early', 'SUMMARY:School run', 'DTSTART;TZID=Asia/Singapore:20261222T074500', 'DTEND;TZID=Asia/Singapore:20261222T081500'),
    event('UID:other', 'SUMMARY:Tomorrow', 'DTSTART:20261223T110000Z', 'DTEND:20261223T130000Z'),
  )
  const { events, truncated } = read(file, '2026-12-22', '2026-12-23')
  assert.deepEqual(events.map(({ id, ...rest }) => (assert.match(id, /^[0-9a-f]{24}$/), rest)), [
    { title: 'School run', start: '2026-12-21T23:45:00.000Z', end: '2026-12-22T00:15:00.000Z', allDay: false, location: null },
    { title: 'Dinner', start: '2026-12-22T11:00:00.000Z', end: '2026-12-22T13:00:00.000Z', allDay: false, location: '12 Kent Road, Level 2' },
  ])
  assert.equal(truncated, false)
  assert.deepEqual(read(file, '2026-12-22', '2026-12-23').events.map(item => item.id), events.map(item => item.id))
})

test('takes exact times as well as dates', () => {
  const file = calendar(
    event('UID:a', 'SUMMARY:Over', 'DTSTART:20261222T010000Z', 'DTEND:20261222T020000Z'),
    event('UID:b', 'SUMMARY:On now', 'DTSTART:20261222T013000Z', 'DTEND:20261222T030000Z'),
    event('UID:c', 'SUMMARY:A reminder', 'DTSTART:20261222T020000Z'),
  )
  assert.deepEqual(list(file, '2026-12-22T02:00:00Z', '2026-12-23T00:00:00Z'), ['2026-12-22T01:30:00.000Z On now', '2026-12-22T02:00:00.000Z A reminder'])
})

test('all-day events keep their dates and start at the household’s midnight', () => {
  const file = calendar(
    event('UID:holiday', 'SUMMARY:Holiday', 'DTSTART;VALUE=DATE:20261224', 'DTEND;VALUE=DATE:20261227'),
    event('UID:birthday', 'SUMMARY:Birthday', 'DTSTART;VALUE=DATE:20261224'),
  )
  const [birthday, holiday] = read(file, '2026-12-24', '2026-12-25').events.sort((a, b) => a.title.localeCompare(b.title))
  assert.deepEqual([holiday.start, holiday.end, holiday.startDate, holiday.endDate], ['2026-12-23T16:00:00.000Z', '2026-12-26T16:00:00.000Z', '2026-12-24', '2026-12-27'])
  assert.deepEqual([birthday.startDate, birthday.endDate], ['2026-12-24', '2026-12-25'])
  assert.deepEqual(list(file, '2026-12-26', '2026-12-27'), ['2026-12-24 Holiday'])
  assert.deepEqual(list(file, '2026-12-27', '2026-12-28'), [])
  assert.deepEqual(list(file, '2026-12-23', '2026-12-24'), [])
})

test('reads Outlook’s all-day events, which are written as midnights', () => {
  const file = calendar(event('UID:o', 'SUMMARY:Leave', 'DTSTART;TZID=Singapore Standard Time:20261224T000000', 'DTEND;TZID=Singapore Standard Time:20261225T000000', 'X-MICROSOFT-CDO-ALLDAYEVENT:TRUE'))
  const [leave] = read(file, '2026-12-24', '2026-12-25', { zone: 'Europe/Berlin' }).events
  assert.deepEqual([leave.allDay, leave.startDate, leave.endDate], [true, '2026-12-24', '2026-12-25'])
})

test('repeats an event by its rule, at the same local time across a clock change', () => {
  const file = calendar(event('UID:r', 'SUMMARY:Standup', 'DTSTART;TZID=Europe/Berlin:20260105T090000', 'DTEND;TZID=Europe/Berlin:20260105T091500', 'RRULE:FREQ=WEEKLY;BYDAY=MO'))
  assert.deepEqual(list(file, '2026-03-20', '2026-04-08', { zone: 'Europe/Berlin' }),
    ['2026-03-23T08:00:00.000Z Standup', '2026-03-30T07:00:00.000Z Standup', '2026-04-06T07:00:00.000Z Standup'])
  const ids = read(file, '2026-03-20', '2026-04-08').events.map(item => item.id)
  assert.equal(new Set(ids).size, 3)
})

test('ends a repeating event at its count or its last date', () => {
  const daily = (rule, start = 'DTSTART;TZID=America/New_York:20261220T200000') => calendar(event('UID:u', 'SUMMARY:Pill', start, `RRULE:FREQ=DAILY;${rule}`))
  const newYork = { zone: 'America/New_York' }
  const days = file => read(file, '2026-12-01', '2027-02-01', newYork).events.length
  assert.equal(days(daily('COUNT=3')), 3)
  // 8 PM on the 22nd in New York is 1 AM on the 23rd in UTC, which is how the last date is written.
  assert.equal(days(daily('UNTIL=20261223T010000Z')), 3)
  assert.equal(days(daily('UNTIL=20261223T005959Z')), 2)
  assert.equal(days(daily('UNTIL=20261222')), 3)
  assert.equal(days(daily('UNTIL=20261222', 'DTSTART;VALUE=DATE:20261220')), 3)
  assert.equal(days(daily('UNTIL=20261222T000000Z', 'DTSTART;VALUE=DATE:20261220')), 3)
})

test('leaves out removed dates and adds extra ones', () => {
  const file = calendar(event('UID:x', 'SUMMARY:Swim', 'DTSTART;TZID=Asia/Singapore:20261221T180000', 'DURATION:PT1H', 'RRULE:FREQ=DAILY;COUNT=5',
    'EXDATE;TZID=Asia/Singapore:20261222T180000,20261223T180000', 'EXDATE:20261224T100000Z', 'RDATE;TZID=Asia/Singapore:20261230T070000'))
  assert.deepEqual(list(file, '2026-12-20', '2027-01-01'), ['2026-12-21T10:00:00.000Z Swim', '2026-12-25T10:00:00.000Z Swim', '2026-12-29T23:00:00.000Z Swim'])
  const wholeDay = calendar(event('UID:y', 'SUMMARY:Swim', 'DTSTART;TZID=Asia/Singapore:20261221T180000', 'RRULE:FREQ=DAILY;COUNT=3', 'EXDATE;VALUE=DATE:20261222'))
  assert.equal(read(wholeDay, '2026-12-20', '2027-01-01').events.length, 2)
})

test('follows a changed, moved or cancelled date of a repeating event', () => {
  const file = calendar(
    event('UID:m', 'SUMMARY:Moved to Friday', 'RECURRENCE-ID;TZID=Asia/Singapore:20261222T090000', 'DTSTART;TZID=Asia/Singapore:20261225T100000', 'DTEND;TZID=Asia/Singapore:20261225T110000'),
    event('UID:m', 'SUMMARY:Class', 'RECURRENCE-ID:20261223T010000Z', 'DTSTART:20261223T010000Z', 'STATUS:CANCELLED'),
    event('UID:m', 'SUMMARY:Class', 'DTSTART;TZID=Asia/Singapore:20261221T090000', 'DTEND;TZID=Asia/Singapore:20261221T100000', 'RRULE:FREQ=DAILY;COUNT=4'),
    event('UID:gone', 'SUMMARY:Cancelled', 'STATUS:CANCELLED', 'DTSTART:20261221T010000Z', 'RRULE:FREQ=DAILY'),
  )
  assert.deepEqual(list(file, '2026-12-21', '2026-12-31'), ['2026-12-21T01:00:00.000Z Class', '2026-12-24T01:00:00.000Z Class', '2026-12-25T02:00:00.000Z Moved to Friday'])
  // The date it moved from is free, even when the asked dates end before the new one.
  assert.deepEqual(list(file, '2026-12-22', '2026-12-23'), [])
  assert.deepEqual(list(file, '2026-12-25', '2026-12-26'), ['2026-12-25T02:00:00.000Z Moved to Friday'])
})

test('reads time zones by name, by the end of a path, and from the file', () => {
  const at = (id, ...before) => list(calendar(before, event('UID:z', 'SUMMARY:Call', `DTSTART;TZID=${id}:20260715T090000`)), '2026-07-01', '2026-08-01')
  assert.deepEqual(at('America/New_York'), ['2026-07-15T13:00:00.000Z Call'])
  assert.deepEqual(at('/freeassociation.sourceforge.net/America/New_York'), ['2026-07-15T13:00:00.000Z Call'])
  assert.deepEqual(at('"America/New_York"'), ['2026-07-15T13:00:00.000Z Call'])
  const vtimezone = ['BEGIN:VTIMEZONE', 'TZID:Office', 'BEGIN:STANDARD', 'DTSTART:16010101T030000', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0100', 'RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=10', 'END:STANDARD',
    'BEGIN:DAYLIGHT', 'DTSTART:16010101T020000', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0200', 'RRULE:FREQ=YEARLY;INTERVAL=1;BYDAY=-1SU;BYMONTH=3', 'END:DAYLIGHT', 'END:VTIMEZONE']
  assert.deepEqual(at('Office', vtimezone), ['2026-07-15T07:00:00.000Z Call'])
  const winter = calendar(vtimezone, event('UID:w', 'SUMMARY:Call', 'DTSTART;TZID=Office:20260115T090000', 'RRULE:FREQ=MONTHLY;UNTIL=20260215T080000Z'))
  assert.deepEqual(list(winter, '2026-01-01', '2026-12-01'), ['2026-01-15T08:00:00.000Z Call', '2026-02-15T08:00:00.000Z Call'])
  // No zone, or one nobody knows: the household's.
  assert.deepEqual(at('Nowhere'), ['2026-07-15T01:00:00.000Z Call'])
  assert.deepEqual(list(calendar(event('UID:f', 'SUMMARY:Alarm', 'DTSTART:20260715T090000')), '2026-07-01', '2026-08-01'), ['2026-07-15T01:00:00.000Z Alarm'])
})

test('puts a time the clocks skip or repeat where RFC 5545 says', () => {
  const at = local => list(calendar(event('UID:d', 'SUMMARY:x', `DTSTART;TZID=America/New_York:${local}`)), '2026-01-01', '2027-01-01')
  assert.deepEqual(at('20260308T023000'), ['2026-03-08T07:30:00.000Z x'])
  assert.deepEqual(at('20261101T013000'), ['2026-11-01T05:30:00.000Z x'])
})

test('skips what it can’t read and keeps the rest', () => {
  const file = lines('BEGIN:VCALENDAR', 'X-WR-CALNAME:Family', event('UID:bad', 'SUMMARY:Broken', 'DTSTART:yesterday'), event('UID:none', 'SUMMARY:No start'),
    event('UID:rule', 'SUMMARY:Odd rule', 'DTSTART:20261222T010000Z', 'RRULE:FREQ=SOMETIMES'),
    event('UID:ok', 'SUMMARY:   ', 'DTSTART:20261222T020000Z', 'BEGIN:VALARM', 'TRIGGER:-PT10M', 'DTSTART:20200101T000000Z', 'END:VALARM', 'nonsense'),
    event('UID:long', 'SUMMARY:A long', '  title', 'DTSTART:20261222T03', ' 0000Z'))
  const { name, events } = read(file, '2026-12-22', '2026-12-23')
  assert.equal(name, 'Family')
  assert.deepEqual(events.map(item => item.title), ['Odd rule', 'Busy', 'A long title'])
})

test('stops at the most events asked for and says so', () => {
  const file = calendar(event('UID:h', 'SUMMARY:Hourly', 'DTSTART:20200101T000000Z', 'RRULE:FREQ=HOURLY'))
  const { events, truncated } = read(file, '2026-12-22', '2026-12-29', { maxItems: 40 })
  assert.equal(events.length, 40)
  assert.equal(events[0].start, '2026-12-21T16:00:00.000Z')
  assert.equal(truncated, true)
})

test('gives up on a rule that never matches, and keeps the other events', () => {
  const file = calendar(event('UID:never', 'SUMMARY:Never', 'DTSTART:20200101T000000Z', 'RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=30'),
    event('UID:busy', 'SUMMARY:Every second', 'DTSTART:19900101T000000Z', 'RRULE:FREQ=SECONDLY;COUNT=2000000000'),
    event('UID:ok', 'SUMMARY:Fine', 'DTSTART:20261222T020000Z'))
  const started = performance.now()
  assert.deepEqual(list(file, '2026-12-22', '2026-12-23'), ['2026-12-22T02:00:00.000Z Fine'])
  assert.ok(performance.now() - started < 2000)
})

test('refuses something that is not a calendar', () => {
  assert.equal(readCalendarFile('<!doctype html><title>Sign in</title>', { start: '2026-12-22', end: '2026-12-23', zone, maxItems: 10 }), null)
  assert.deepEqual(read('\uFEFF' + calendar(), '2026-12-22', '2026-12-23').events, [])
})

test('reads a large calendar quickly', () => {
  const events = Array.from({ length: 20_000 }, (_, index) => event(`UID:${index}`, `SUMMARY:Event ${index}`, `DTSTART:20${10 + index % 16}0${1 + index % 9}15T010000Z`, `DTEND:20${10 + index % 16}0${1 + index % 9}15T020000Z`, `DESCRIPTION:${'words '.repeat(40)}`))
  const rules = Array.from({ length: 300 }, (_, index) => event(`UID:r${index}`, `SUMMARY:Rule ${index}`, `DTSTART;TZID=Asia/Singapore:20150105T0${index % 10}0000`, 'RRULE:FREQ=DAILY'))
  const file = calendar(events, rules)
  const started = performance.now()
  assert.equal(read(file, '2026-12-22', '2026-12-23').events.length, 300)
  const ms = performance.now() - started
  assert.ok(ms < 4000, `took ${ms} ms`)
})
