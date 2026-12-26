import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  addDays, calendarColors, checkCalendarRange, emptyCalendarRange, mergeCalendarRanges, nearestCalendarColor, paintCalendarRange, negotiateCalendarRange, rangeCoverage, standardRegistry, validateManifest, civilDateOf, eventDays, laneCount, monthGrid, packLanes, planTimeline, timelineInstant, rowCells, spanRange, startOfWeek,
} from '@haku/contracts/widgets'

const sg = 'Asia/Singapore'
const ny = 'America/New_York'
const allDay = (id, start, end) => ({ id, start, end, allDay: true })
const timed = (id, start, end) => ({ id, start, end, allDay: false })
const lanes = rows => rows.map(row => row.map(({ id, column, span, lane, continuesBefore, continuesAfter }) =>
  `${id}:${column}+${span}@${lane}${continuesBefore ? '<' : ''}${continuesAfter ? '>' : ''}`))

test('civil days never add 24 hours across DST', () => {
  // New York springs forward on 8 Mar 2026 and falls back on 1 Nov 2026.
  assert.equal(addDays('2026-03-07', 1), '2026-03-08')
  assert.equal(civilDateOf('2026-03-09T04:00:00Z', ny), '2026-03-09') // 00:00 EDT
  assert.equal(civilDateOf('2026-03-09T03:59:59Z', ny), '2026-03-08')
  assert.equal(civilDateOf('2026-11-02T05:00:00Z', ny), '2026-11-02') // 00:00 EST
  assert.equal(civilDateOf('2026-11-02T04:59:59Z', ny), '2026-11-01')
  // A timed event ending exactly at local midnight on the short and long days stays on one day.
  assert.deepEqual(eventDays(timed('a', '2026-03-08T05:00:00Z', '2026-03-09T04:00:00Z'), ny), { start: '2026-03-08', end: '2026-03-09' })
  assert.deepEqual(eventDays(timed('b', '2026-11-01T04:00:00Z', '2026-11-02T05:00:00Z'), ny), { start: '2026-11-01', end: '2026-11-02' })
})

test('event days follow doc 14 boundaries', () => {
  // 23:30–00:00 paints only Dec 12.
  assert.deepEqual(eventDays(timed('late', '2026-12-12T23:30:00+08:00', '2026-12-13T00:00:00+08:00'), sg), { start: '2026-12-12', end: '2026-12-13' })
  // All-day Dec 12–15 occupies 12, 13 and 14.
  assert.deepEqual(eventDays(allDay('trip', '2026-12-12', '2026-12-15'), sg), { start: '2026-12-12', end: '2026-12-15' })
  // v2 providers send all-day events as local midnights with an offset.
  assert.deepEqual(eventDays(allDay('xmas', '2026-12-25T00:00:00+08:00', '2026-12-26T00:00:00+08:00'), sg), { start: '2026-12-25', end: '2026-12-26' })
  // Past midnight paints both days; zero length paints its start day.
  assert.deepEqual(eventDays(timed('shift', '2026-12-12T22:00:00+08:00', '2026-12-13T00:30:00+08:00'), sg), { start: '2026-12-12', end: '2026-12-14' })
  assert.deepEqual(eventDays(timed('pin', '2026-12-12T09:00:00+08:00', '2026-12-12T09:00:00+08:00'), sg), { start: '2026-12-12', end: '2026-12-13' })
  // The same instant is a different day in another zone.
  assert.deepEqual(eventDays(timed('call', '2026-12-12T23:00:00Z', '2026-12-12T23:30:00Z'), sg), { start: '2026-12-13', end: '2026-12-14' })
})

test('month grids cover adjacent days and rollover', () => {
  // December 2026, Sunday first: five weeks, Nov 29 to Jan 2; `six` adds Jan 3–9.
  const dec = monthGrid('2026-12-12', 0)
  assert.deepEqual(dec.range, { start: '2026-11-29', end: '2027-01-03' })
  assert.equal(dec.weeks.length, 5)
  assert.equal(monthGrid('2026-12-12', 0, 'six').weeks.length, 6)
  // Monday first starts on Nov 30.
  assert.equal(monthGrid('2026-12-01', 1).weeks[0][0], '2026-11-30')
  // August 2026 starts on a Saturday: Sunday first needs all six rows.
  const aug = monthGrid('2026-08-20', 0, 'fit')
  assert.equal(aug.weeks.length, 6)
  assert.equal(aug.weeks[0][6], '2026-08-01')
  assert.equal(aug.weeks[5][1], '2026-08-31')
  // February 2026 fits exactly in four Sunday-first rows.
  assert.equal(monthGrid('2026-02-10', 0, 'fit').weeks.length, 4)
})

test('span ranges from today', () => {
  const today = '2026-12-12'
  assert.deepEqual(spanRange('upcoming', today, 0), { start: '2026-12-12', end: '2027-01-12' })
  assert.deepEqual(spanRange('days3', today, 0), { start: '2026-12-12', end: '2026-12-15' })
  assert.deepEqual(spanRange('week', today, 0), { start: '2026-12-06', end: '2026-12-13' })
  assert.deepEqual(spanRange('week', today, 1), { start: '2026-12-07', end: '2026-12-14' })
  assert.deepEqual(spanRange('month', today, 0), { start: '2026-11-29', end: '2027-01-10' })
  assert.deepEqual(spanRange('month', today, 0, -1), { start: '2026-11-01', end: '2026-12-13' })
  assert.deepEqual(spanRange('twoMonths', today, 0), { start: '2026-11-29', end: '2027-02-07' })
  assert.equal(startOfWeek('2026-12-13', 1), '2026-12-07')
})

test('lanes follow doc 14: Dec 8–12, Dec 9–11 and Dec 11–14 across the Sunday edge', () => {
  const grid = monthGrid('2026-12-01', 0)
  const events = [
    allDay('B', '2026-12-09', '2026-12-11'),
    allDay('A', '2026-12-08', '2026-12-12'),
    allDay('C', '2026-12-11', '2026-12-14'),
  ]
  const packed = packLanes(grid.weeks, events, sg)
  // Week of Dec 6: A in lane 0, B in lane 1, C reuses lane 1 on Dec 11 and continues.
  assert.deepEqual(lanes(packed)[1], ['A:2+4@0', 'B:3+2@1', 'C:5+2@1>'])
  // Week of Dec 13: the continuation keeps lane 1 although lane 0 is free.
  assert.deepEqual(lanes(packed)[2], ['C:0+1@1<'])
  assert.equal(laneCount(packed[1]), 2)
})

test('continuations go first and take the lowest lane when their old lane is busy', () => {
  const weeks = [['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12'],
    ['2026-12-13', '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19']]
  const events = [
    allDay('long', '2026-12-06', '2026-12-16'),
    allDay('mid', '2026-12-10', '2026-12-15'),
    timed('short', '2026-12-13T09:00:00+08:00', '2026-12-13T10:00:00+08:00'),
    allDay('long', '2026-12-06', '2026-12-16'), // duplicate ID counts once
  ]
  assert.deepEqual(lanes(packLanes(weeks, events, sg)), [
    ['long:0+7@0>', 'mid:4+3@1>'],
    ['long:0+3@0<', 'mid:0+2@1<', 'short:0+1@2'],
  ])
})

test('equal starts order by longer duration then ID', () => {
  const week = [['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12']]
  const events = [allDay('b', '2026-12-07', '2026-12-08'), allDay('a', '2026-12-07', '2026-12-08'), allDay('z', '2026-12-07', '2026-12-10')]
  assert.deepEqual(lanes(packLanes(week, events, sg)), [['z:1+3@0', 'a:1+1@1', 'b:1+1@2']])
})

test('cells count unique hidden events and never call uncovered days empty', () => {
  const week = ['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12']
  const events = [
    allDay('a', '2026-12-08', '2026-12-10'), allDay('b', '2026-12-08', '2026-12-09'),
    allDay('c', '2026-12-08', '2026-12-11'), allDay('d', '2026-12-09', '2026-12-10'),
  ]
  const [segments] = packLanes([week], events, sg)
  // Three slots fit: every lane shows.
  assert.deepEqual(rowCells(week, segments, 3).map(({ lanes, hidden }) => [lanes, hidden]),
    [[3, 0], [3, 0], [3, 0], [3, 0], [3, 0], [3, 0], [3, 0]])
  // Two slots: the 8th and 9th overflow, keep lane 0 and say "+2"; the 10th fits.
  const cells = rowCells(week, segments, 2, { start: '2026-12-06', end: '2026-12-11' })
  assert.deepEqual(cells.map(({ count, lanes, hidden }) => [count, lanes, hidden]),
    [[0, 2, 0], [0, 2, 0], [3, 1, 2], [3, 1, 2], [1, 2, 0], [0, 2, 0], [0, 2, 0]])
  assert.deepEqual(cells.map(cell => cell.unknown), [false, false, false, false, false, true, true])
})

const base = {
  zone: sg, range: { start: '2026-11-29', end: '2027-01-10' }, coverage: [{ start: '2026-11-29', end: '2027-01-10' }],
  truncated: false, maxItems: 10, asOf: '2026-12-12T02:09:30Z', calendars: [{ name: 'Home' }, { name: 'Holidays', holiday: true }],
}
const codes = raw => checkCalendarRange(raw).issues.map(issue => issue.code)

test('range reports normalise order, duplicates and coverage', () => {
  const { report, issues } = checkCalendarRange({ ...base,
    coverage: [{ start: '2026-12-20', end: '2027-01-10' }, { start: '2026-11-29', end: '2026-12-21' }],
    events: [
      timed('b', '2026-12-12T09:00:00+08:00', '2026-12-12T10:00:00+08:00'),
      { ...allDay('x', '2026-12-25', '2026-12-26'), calendarIndex: 1 },
      timed('a', '2026-12-12T09:00:00+08:00', '2026-12-12T09:30:00+08:00'),
      allDay('h', '2026-12-12', '2026-12-13'),
      timed('b', '2026-12-12T09:00:00+08:00', '2026-12-12T10:00:00+08:00'),
    ].map(event => ({ title: event.id, calendarIndex: 0, ...event })) })
  assert.deepEqual(issues, [])
  // All-day first on its day, then start, then the shorter end, then ID. The exact duplicate collapses.
  assert.deepEqual(report.events.map(event => event.id), ['h', 'a', 'b', 'x'])
  assert.deepEqual(report.coverage, [{ start: '2026-11-29', end: '2027-01-10' }])
})

test('range reports reject anything that needs guessing', () => {
  const event = (fields) => ({ ...base, events: [{ id: 'a', title: 'A', calendarIndex: 0, ...fields }] })
  assert.deepEqual(codes(event({ start: '2026-12-12T09:00:00+08:00', end: '2026-12-12T08:00:00+08:00', allDay: false })), ['CALENDAR_REVERSED'])
  assert.deepEqual(codes(event({ start: '2026-12-12T00:00:00+08:00', end: '2026-12-13T00:00:00+08:00', allDay: true })), ['CALENDAR_ALL_DAY'])
  assert.deepEqual(codes(event({ start: '2026-12-12', end: '2026-12-12', allDay: true })), ['CALENDAR_REVERSED'])
  assert.deepEqual(codes(event({ start: '2026-12-12T09:00:00', end: '2026-12-12T10:00:00', allDay: false })), ['CALENDAR_INSTANT'])
  assert.deepEqual(codes(event({ start: '2027-02-01', end: '2027-02-02', allDay: true })), ['CALENDAR_OUT_OF_RANGE'])
  assert.deepEqual(codes(event({ start: '2026-12-12', end: '2026-12-13', allDay: true, calendarIndex: 5 })), ['CALENDAR_EVENT'])
  assert.deepEqual(codes({ ...base, events: [
    { id: 'a', title: 'A', start: '2026-12-12', end: '2026-12-13', allDay: true, calendarIndex: 0 },
    { id: 'a', title: 'A', start: '2026-12-14', end: '2026-12-15', allDay: true, calendarIndex: 0 },
  ] }), ['CALENDAR_DUPLICATE'])
  assert.deepEqual(codes({ ...base, maxItems: 1, events: [
    { id: 'a', title: 'A', start: '2026-12-12', end: '2026-12-13', allDay: true, calendarIndex: 0 },
    { id: 'b', title: 'B', start: '2026-12-14', end: '2026-12-15', allDay: true, calendarIndex: 0 },
  ] }), ['CALENDAR_CAP'])
  assert.deepEqual(codes({ ...base, range: { start: '2026-12-10', end: '2026-12-01' }, events: [] }), ['CALENDAR_RANGE'])
  assert.deepEqual(codes({ ...base, coverage: [{ start: '2026-11-01', end: '2026-12-01' }], events: [] }), ['CALENDAR_COVERAGE'])
  assert.deepEqual(codes({ ...base, zone: 'Mars/Olympus', events: [] }), ['CALENDAR_ZONE'])
  // An event carried in from before the range is kept.
  assert.deepEqual(codes(event({ start: '2026-11-20', end: '2026-12-02', allDay: true })), [])
})

test('coverage says when counts are exact', () => {
  const { report } = checkCalendarRange({ ...base, coverage: [{ start: '2026-11-29', end: '2026-12-20' }], events: [] })
  const month = { start: '2026-11-29', end: '2027-01-10' }
  assert.deepEqual(rangeCoverage(report, month), { state: 'partial', exact: false, unknown: [{ start: '2026-12-20', end: '2027-01-10' }] })
  assert.deepEqual(rangeCoverage(report, { start: '2026-12-12', end: '2026-12-15' }), { state: 'complete', exact: true, unknown: [] })
  assert.equal(rangeCoverage({ ...report, truncated: true }, { start: '2026-12-12', end: '2026-12-15' }).exact, false)
  assert.equal(rangeCoverage(report, { start: '2027-01-01', end: '2027-01-05' }).state, 'none')
  // A seven-day report cannot answer for a month.
  const { report: week } = checkCalendarRange({ ...base, range: { start: '2026-12-12', end: '2026-12-19' }, coverage: [{ start: '2026-12-12', end: '2026-12-19' }], events: [] })
  assert.equal(rangeCoverage(week, month).state, 'partial')
})

test('range requests negotiate explicitly', () => {
  assert.deepEqual(negotiateCalendarRange({ span: 'month', maxItems: 60 }, { spans: ['upcoming', 'month'], maxItems: 80 }), { profile: { span: 'month', maxItems: 60 } })
  assert.equal(negotiateCalendarRange({ span: 'month', maxItems: 60 }, { spans: ['upcoming'], maxItems: 80 }).issue.code, 'CALENDAR_SPAN')
  assert.equal(negotiateCalendarRange({ span: 'month', maxItems: 60 }, { spans: ['month'], maxItems: 40 }).issue.code, 'CALENDAR_CAP')
})

test('calendar range inputs must declare their dates', () => {
  const manifest = range => ({ formatVersion: 1, kind: 'widget', key: 'demo.month', release: '1.0.0', title: 'Month', settings: {},
    inputs: { cal: { capability: 'calendar.range.v1', ...(range ? { range } : {}) } },
    layouts: [{ footprint: '2x2', root: { type: 'text', text: 'x' } }] })
  assert.ok(standardRegistry['calendar.range.v1'])
  assert.deepEqual(validateManifest(manifest({ span: 'month', maxItems: 60 })).filter(d => d.severity === 'error'), [])
  assert.deepEqual(validateManifest(manifest()).map(d => d.code), ['CALENDAR_REQUEST'])
  const wrong = { ...manifest(), inputs: { t: { capability: 'sensor.number.v1', range: { span: 'week', maxItems: 5 } } } }
  assert.ok(validateManifest(wrong).some(d => d.code === 'CALENDAR_REQUEST'))
})

test('several calendars combine into one input (HAK-353)', () => {
  const manifest = (input, extra = {}) => ({ formatVersion: 1, kind: 'widget', key: 'demo.month', release: '1.0.0', title: 'Month', settings: {},
    inputs: { cal: { capability: 'calendar.range.v1', range: { span: 'month', maxItems: 60 }, ...input } },
    layouts: [{ footprint: '4x4', root: { type: 'dateGrid', source: { ref: 'cal.events' } } }], ...extra })
  const errors = raw => validateManifest(raw).filter(d => d.severity === 'error').map(d => d.code)
  assert.deepEqual(errors(manifest({ optional: true, multiple: { max: 8 } })), [])
  // Without max there is no limit (P-HAK-17).
  assert.deepEqual(errors(manifest({ optional: true, multiple: {} })), [])
  assert.deepEqual(errors(manifest({ optional: true, multiple: { max: 20 } })), [])
  assert.ok(errors(manifest({ multiple: { max: 1 } })).length > 0)
  assert.ok(errors(manifest({ multiple: { max: 1 } })).length > 0)
  assert.ok(errors(manifest({ multiple: { max: 2, mode: 'combine' } })).length > 0)
  // Only calendar ranges combine; any other capability is a list, whose controls act on one entry each (HAK-482).
  const light = { formatVersion: 1, kind: 'widget', key: 'demo.light', release: '1.0.0', title: 'Light', settings: {},
    inputs: { light: { capability: 'light.power.v1', multiple: { max: 2 } } },
    layouts: [{ footprint: '2x2', root: { type: 'toggle', value: { ref: 'light.isOn' }, action: { input: 'light', name: 'setPower' }, arg: 'isOn', label: 'Power' } }] }
  assert.deepEqual(errors(light), ['ENTRY_CONTROL'])
})

test('combined calendars keep each calendar\'s place, share coverage and cap events', () => {
  const range = { start: '2026-11-29', end: '2027-01-10' }
  const report = (events, extra = {}) => checkCalendarRange({ ...base, range, coverage: [range], maxItems: 60,
    calendars: [{ name: 'Provider name' }], events: events.map(event => ({ calendarIndex: 0, title: event.id, ...event })), ...extra }).report
  const family = report([allDay('trip', '2026-12-20', '2026-12-23'), timed('shared', '2026-12-12T09:00:00+08:00', '2026-12-12T10:00:00+08:00')])
  const work = report([timed('standup', '2026-12-12T08:00:00+08:00', '2026-12-12T08:15:00+08:00'),
    timed('shared', '2026-12-12T09:00:00+08:00', '2026-12-12T10:00:00+08:00'),
    { ...timed('trip', '2026-12-14T09:00:00+08:00', '2026-12-14T10:00:00+08:00'), title: 'Review' }], { asOf: '2026-12-12T01:00:00Z' })
  const holidays = report([allDay('xmas', '2026-12-25', '2026-12-26')], { calendars: [{ name: 'Holidays', holiday: true }], truncated: true })
  const query = { range, maxItems: 60, zone: base.zone }
  const merged = mergeCalendarRanges([{ name: 'Family', report: family }, { name: 'Work', report: work }, { name: 'Holidays', report: holidays }], query)
  assert.deepEqual(checkCalendarRange(merged).issues, [])
  // Without colours of their own, calendars take the palette in order.
  assert.deepEqual(merged.calendars, [{ name: 'Family', color: 'amber' }, { name: 'Work', color: 'blue' }, { name: 'Holidays', holiday: true, color: 'red' }])
  // Sorted by start; the shared event shows once, as the first calendar's; a clashing ID is renamed.
  assert.deepEqual(merged.events.map(event => [event.id, event.calendarIndex]),
    [['standup', 1], ['shared', 0], ['1.trip', 1], ['trip', 0], ['xmas', 2]])
  assert.equal(merged.truncated, true)
  assert.equal(merged.asOf, '2026-12-12T01:00:00Z')
  // A calendar that didn't answer keeps its colour and leaves the days unknown, not empty.
  const missing = mergeCalendarRanges([{ name: 'Family', report: family }, { name: 'Work' }], query)
  assert.deepEqual(missing.calendars.map(calendar => calendar.name), ['Family', 'Work'])
  assert.deepEqual(missing.coverage, [])
  assert.equal(mergeCalendarRanges([{ name: 'Work' }], query), undefined)
  // One calendar passes through; past maxItems the earliest stay and the report says it was cut.
  assert.deepEqual(mergeCalendarRanges([{ name: 'Family', report: family }], query), family)
  const capped = mergeCalendarRanges([{ name: 'Family', report: family }, { name: 'Work', report: work }], { ...query, maxItems: 2 })
  assert.deepEqual(capped.events.map(event => event.id), ['standup', 'shared'])
  assert.equal(capped.truncated, true)
  // The household's holidays calendar (P-HAK-17) is a holiday calendar whatever its provider says, alone or merged.
  assert.deepEqual(mergeCalendarRanges([{ name: 'Family', report: family }, { name: 'Public', report: work, holiday: true }], query).calendars
    .map(calendar => Boolean(calendar.holiday)), [false, true])
  assert.equal(mergeCalendarRanges([{ name: 'Public', report: work, holiday: true }], query).calendars.every(calendar => calendar.holiday), true)
  // No limit on calendars: a tenth calendar keeps its place.
  const ten = mergeCalendarRanges(Array.from({ length: 10 }, (_, i) => ({ name: 'C' + i, report: i === 9 ? holidays : family })), query)
  assert.equal(ten.calendars.length, 10)
  assert.ok(ten.events.some(event => event.id === 'xmas' && event.calendarIndex === 9))
  // Partial coverage intersects.
  const early = report([], { coverage: [{ start: '2026-11-29', end: '2026-12-20' }] })
  assert.deepEqual(mergeCalendarRanges([{ name: 'A', report: family }, { name: 'B', report: early }], query).coverage, [{ start: '2026-11-29', end: '2026-12-20' }])
})

test('an unbound optional calendar is known and empty', () => {
  const range = { start: '2026-11-29', end: '2027-01-10' }
  const { report, issues } = checkCalendarRange(emptyCalendarRange(range, base.zone, 60, '2026-12-12T02:00:00Z'))
  assert.deepEqual(issues, [])
  assert.deepEqual(rangeCoverage(report, range), { state: 'complete', exact: true, unknown: [] })
})

test('date grids and day columns read a calendar range of the right span', () => {
  const chip = { type: 'text', text: { ref: '$item.title' } }
  const manifest = (span, root, settings = {}) => ({ formatVersion: 1, kind: 'widget', key: 'demo.month', release: '1.0.0', title: 'Month', settings,
    inputs: { cal: { capability: 'calendar.range.v1', range: { span, maxItems: 60 } }, temp: { capability: 'sensor.number.v1' } },
    layouts: [{ footprint: '4x4', root }] })
  const errors = raw => validateManifest(raw).filter(d => d.severity === 'error').map(d => d.code)
  const grid = { type: 'dateGrid', source: { ref: 'cal.events' }, chip, slots: 2 }
  assert.deepEqual(errors(manifest('month', grid)), [])
  assert.deepEqual(errors(manifest('week', grid)), ['CALENDAR_SPAN'])
  assert.deepEqual(errors(manifest('month', { ...grid, source: { ref: 'temp.value' } })), ['CALENDAR_SOURCE'])
  assert.deepEqual(errors(manifest('month', { ...grid, chip: { type: 'text', text: { ref: '$item.nope' } } })), ['FIELD_MISSING'])
  // A choice setting picks the month.
  const month = { kind: 'choice', label: 'Show', default: 0, options: [{ value: -1, label: 'Previous' }, { value: 0, label: 'This' }, { value: 1, label: 'Next' }] }
  assert.deepEqual(errors(manifest('month', { ...grid, month: { ref: '$settings.month' } }, { month })), [])
  assert.deepEqual(errors(manifest('month', grid, { month: { ...month, default: 2 } })), ['INVALID_SETTING'])
  const columns = { type: 'dayColumns', source: { ref: 'cal.events' }, days: 3, item: chip }
  assert.deepEqual(errors(manifest('days3', columns)), [])
  assert.ok(errors(manifest('days3', { type: 'dayColumns', source: { ref: 'cal.events' }, days: 3 })).length > 0)
})

test('text takes a primary, secondary or tertiary level', () => {
  const manifest = level => ({ formatVersion: 1, kind: 'widget', key: 'demo.level', release: '1.0.0', title: 'Level', settings: {}, inputs: {},
    layouts: [{ footprint: '2x2', root: { type: 'text', text: 'No more events', role: 'label', level } }] })
  const errors = raw => validateManifest(raw).filter(d => d.severity === 'error').map(d => d.code)
  for (const level of ['primary', 'secondary', 'tertiary']) assert.deepEqual(errors(manifest(level)), [])
  assert.ok(errors(manifest('quaternary')).length > 0)
})

test('each calendar keeps its own colour, and its events carry it (HAK-371)', () => {
  const range = { start: '2026-12-01', end: '2026-12-31' }
  const one = (id, calendars = [{ name: 'Provider name' }]) => checkCalendarRange({ ...base, range, coverage: [range], maxItems: 60, calendars,
    events: [{ ...allDay(id, '2026-12-12', '2026-12-13'), title: id, calendarIndex: 0 }] }).report
  // A checked report without a colour gets the palette's next; one the provider sent stays.
  assert.deepEqual(one('a').calendars, [{ name: 'Provider name', color: 'amber' }])
  assert.equal(one('a').events[0].color, 'amber')
  assert.equal(one('a', [{ name: 'Teal', color: 'teal' }]).events[0].color, 'teal')
  assert.deepEqual(checkCalendarRange({ ...base, range, coverage: [range], maxItems: 60, calendars: [{ name: 'X', color: '#ff0000' }], events: [] }).issues
    .map(issue => [issue.code, issue.path]), [['CALENDAR_COLOR', '/calendars/0/color']])
  // Merged, each calendar takes the resource's colour whatever its place, and so do its events.
  const query = { range, maxItems: 60, zone: base.zone }
  const merged = mergeCalendarRanges([{ name: 'Work', color: 'green', report: one('w') }, { name: 'Family', color: 'pink', report: one('f') },
    { name: 'School', report: one('s') }], query)
  assert.deepEqual(checkCalendarRange(merged).issues, [])
  assert.deepEqual(merged.calendars.map(calendar => calendar.color), ['green', 'pink', 'red'])
  assert.deepEqual(merged.events.map(event => [event.id, event.calendarIndex, event.color]), [['w', 0, 'green'], ['f', 1, 'pink'], ['s', 2, 'red']])
  // The same calendar in another widget, at another place, keeps its colour.
  const alone = mergeCalendarRanges([{ name: 'Family', color: 'pink', report: one('f') }], query)
  assert.deepEqual([alone.calendars[0].color, alone.events[0].color], ['pink', 'pink'])
  const swapped = mergeCalendarRanges([{ name: 'Family', color: 'pink', report: one('f') }, { name: 'Work', color: 'green', report: one('w') }], query)
  assert.deepEqual(swapped.events.map(event => [event.id, event.color]), [['f', 'pink'], ['w', 'green']])
  // Checking again keeps the colours.
  assert.deepEqual(checkCalendarRange(swapped).report.events.map(event => event.color), ['pink', 'green'])
  assert.deepEqual(paintCalendarRange(swapped, [undefined, 'blue']).events.map(event => event.color), ['pink', 'blue'])
})

test("a provider's own colour maps to the nearest calendar colour", () => {
  assert.deepEqual(calendarColors, ['amber', 'blue', 'red', 'green', 'purple', 'teal', 'pink', 'grey'])
  // Google Calendar's calendar colours.
  assert.equal(nearestCalendarColor('#039be5'), 'blue') // Peacock
  assert.equal(nearestCalendarColor('#3f51b5'), 'blue') // Blueberry
  assert.equal(nearestCalendarColor('#d50000'), 'red') // Tomato
  assert.equal(nearestCalendarColor('#f6bf26'), 'amber') // Banana
  assert.equal(nearestCalendarColor('#0b8043'), 'green') // Basil
  assert.equal(nearestCalendarColor('#8e24aa'), 'purple') // Grape
  assert.equal(nearestCalendarColor('#e67c73'), 'red') // Flamingo
  assert.equal(nearestCalendarColor('#616161'), 'grey') // Graphite
  assert.equal(nearestCalendarColor('#00ACC1'), 'teal')
  assert.equal(nearestCalendarColor('#d81b60'), 'pink')
  for (const bad of ['blue', '#fff', '#12345g', null, 42]) assert.equal(nearestCalendarColor(bad), undefined, String(bad))
})

test('a day timeline covers its hours, lays overlaps side by side and clips to the day (HAK-693)', () => {
  const at = (time, day = '12') => `2026-12-${day}T${time}:00+08:00`
  const plan = (events, now = '10:09', hours = [8, 21], ...rest) => planTimeline(events, Date.parse(at(now)), sg, { hours }, ...rest)
  const lane = ({ blocks }) => blocks.map(block => `${block.id}:${block.start}-${block.end}@${block.lane}/${block.lanes}`)
  // The hours alone, then wider for what isn't over: an early finished event doesn't pull the start up, a late one the end.
  assert.deepEqual(plan([]), { from: 480, to: 1260, now: 609, blocks: [] })
  assert.deepEqual(plan([timed('run', at('06:00'), at('07:00')), timed('late', at('21:30'), at('22:15'))]),
    { from: 480, to: 1380, now: 609, blocks: [{ id: 'late', start: 1290, end: 1335, lane: 0, lanes: 1, past: false, now: false }] })
  assert.equal(plan([timed('run', at('06:00'), at('07:00'))], '05:30').from, 240)
  // Now, past and other days.
  const day = plan([timed('done', at('08:00'), at('09:00')), timed('on', at('09:30'), at('10:30')), timed('tomorrow', at('09:00', '13'), at('10:00', '13'))])
  assert.deepEqual(day.blocks.map(({ id, past, now }) => [id, past, now]), [['done', true, false], ['on', false, true]])
  // A group shares its lanes, a freed lane is used again, and a later event has the whole width.
  assert.deepEqual(lane(plan([timed('a', at('15:00'), at('17:00')), timed('b', at('15:30'), at('16:00')), timed('c', at('16:00'), at('18:00')), timed('d', at('18:00'), at('19:00'))])),
    ['a:900-1020@0/2', 'b:930-960@1/2', 'c:960-1080@1/2', 'd:1080-1140@0/1'])
  // Short events that would touch as drawn get lanes of their own.
  const short = [timed('x', at('12:00'), at('12:05')), timed('y', at('12:10'), at('12:15'))]
  assert.deepEqual(lane(plan(short)), ['x:720-725@0/1', 'y:730-735@0/1'])
  assert.deepEqual(lane(plan(short, '10:09', [8, 21], 30)), ['x:720-725@0/2', 'y:730-735@1/2'])
  // Events over midnight are clipped to today.
  assert.deepEqual(lane(plan([timed('night', at('22:00', '11'), at('11:00')), timed('party', at('22:00'), at('02:00', '13'))])), ['night:0-660@0/1', 'party:1320-1440@0/1'])
  // The wall clock places events on a day the clocks change.
  assert.deepEqual(planTimeline([timed('noon', '2026-03-08T12:00:00-04:00', '2026-03-08T13:00:00-04:00')], Date.parse('2026-03-08T14:00:00Z'), ny).blocks[0].start, 720)
  // A stretch around now moves with it, also over midnight, and keeps only what falls in it (HAK-708).
  const night = planTimeline([timed('film', at('23:00'), at('01:00', '13')), timed('over', at('20:00'), at('21:00')), timed('far', at('08:00', '13'), at('09:00', '13'))],
    Date.parse(at('23:30')), sg, { before: 60, after: 120 })
  assert.deepEqual(night, { from: 1350, to: 1530, now: 1410, blocks: [{ id: 'film', start: 1380, end: 1500, lane: 0, lanes: 1, past: false, now: true }] })
  assert.equal(new Date(timelineInstant(1440, Date.parse(at('23:30')), sg)).toISOString(), '2026-12-12T16:00:00.000Z')
  // A label reads its own hour on a day the clocks change: 8 AM is 12:00 UTC once summer time has begun.
  assert.equal(new Date(timelineInstant(480, Date.parse('2026-03-08T05:30:00Z'), ny)).toISOString(), '2026-03-08T12:00:00.000Z')
})

test('a timeline takes any list with a start and an end, and a marked row a list that marks (HAK-705, HAK-708)', () => {
  const ref = ref => ({ ref })
  const manifest = root => ({
    formatVersion: 1, kind: 'widget', key: 'test.day', release: '1.0.0', title: 'Day', settings: {},
    inputs: { calendar: { capability: 'calendar.range.v1', optional: true, range: { span: 'upcoming', maxItems: 40 } } },
    layouts: [{ footprint: '4x4', root }],
  })
  const codes = root => validateManifest(manifest(root), standardRegistry).filter(item => item.severity !== 'warning').map(item => item.code)
  const item = { type: 'text', text: ref('$item.title') }, source = ref('calendar.events')
  const line = { type: 'timeline', source, start: ref('$item.start'), end: ref('$item.end'), item }
  const mark = { type: 'value', value: ref('$list.time'), format: 'hour' }
  assert.deepEqual(codes({ ...line, brief: item, mark, now: { type: 'text', text: ref('$clock.shortTime') }, hours: [7, 22] }), [])
  assert.deepEqual(codes({ ...line, around: { before: 60, after: 360 }, every: 30, mark }), [])
  assert.notDeepEqual(codes({ ...line, hours: [22, 7] }), [])
  assert.notDeepEqual(codes({ ...line, hours: [7, 22], around: { before: 60, after: 360 } }), [])
  assert.deepEqual(codes({ ...line, every: 15 }), ['TIMELINE_MARKS'])
  assert.deepEqual(codes({ ...line, end: ref('$item.allDay') }), ['FIELD_TYPE'])
  assert.deepEqual(codes({ ...line, item: { type: 'text', text: ref('$item.nothing') } }), ['FIELD_MISSING'])
  assert.notDeepEqual(codes({ ...line, item: mark }), [])
  const chips = { type: 'repeat', source, limit: 3, item, filter: [{ field: ref('$item.allDay'), equals: true }], remainder: { type: 'text', text: ref('$list.text') } }
  assert.deepEqual(codes(chips), [])
  const row = { ...item, when: [{ field: ref('$list.marked'), equals: true }] }, list = { type: 'fitList', source, limit: 4, row }
  assert.deepEqual(codes({ ...list, mark: [{ field: ref('$item.start'), after: ref('$clock.now') }] }), [])
  assert.notDeepEqual(codes({ ...list, sortBy: ref('$item.start') }), [])
})
