// Pieces of the production runtime client that the contracts own (HAK-322): `$sun` from the household's sun
// table, and the exact civil dates a calendar range input asks a provider for.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { calendarRequestRange, sunAt } from '../src/widgets/index.ts'

const builtins = JSON.parse(readFileSync(new URL('../../../apps/server/src/v1/modules/widgets/builtins.json', import.meta.url), 'utf8'))
const builtin = key => builtins.find(item => item.key === key)

test('$sun takes today\'s sunrise and sunset and the next of each from the table', () => {
  const days = [
    { date: '2026-12-17', rising: '2026-12-16T23:02:00.000Z', setting: '2026-12-17T11:05:00.000Z' },
    { date: '2026-12-18', rising: '2026-12-17T23:02:30.000Z', setting: '2026-12-18T11:05:30.000Z' },
  ]
  const zone = 'Asia/Singapore'
  // 10 am local: today's sunrise has passed, so the next is tomorrow's; sunset is still ahead.
  assert.deepEqual(sunAt(days, Date.parse('2026-12-17T02:00:00Z'), zone), {
    rising: '2026-12-16T23:02:00.000Z', setting: '2026-12-17T11:05:00.000Z',
    nextRising: '2026-12-17T23:02:30.000Z', nextSetting: '2026-12-17T11:05:00.000Z',
  })
  // After the table runs out the next values are unknown, never guessed.
  assert.deepEqual(sunAt(days, Date.parse('2026-12-19T02:00:00Z'), zone), { rising: null, setting: null, nextRising: null, nextSetting: null })
  // Polar night: no sunrise or sunset that day.
  assert.equal(sunAt([{ date: '2026-12-17', rising: null, setting: null }], Date.parse('2026-12-17T02:00:00Z'), zone).rising, null)
})

test('a calendar range input asks for its span, widened to the month a setting shows', () => {
  const today = '2026-12-17'
  // Up Next: 31 days from today.
  assert.deepEqual(calendarRequestRange(builtin('haku.up-next'), 'schedule', {}, today, 1), { start: '2026-12-17', end: '2027-01-17' })
  // Week, Monday first.
  assert.deepEqual(calendarRequestRange(builtin('haku.week'), 'calendar', {}, today, 1), { start: '2026-12-14', end: '2026-12-21' })
  // Month: six weeks around this month by default; "Next month" moves the grid, so the request follows it.
  const month = builtin('haku.month')
  assert.deepEqual(calendarRequestRange(month, 'calendar', {}, today, 1), { start: '2026-11-30', end: '2027-01-11' })
  assert.deepEqual(calendarRequestRange(month, 'calendar', { month: 1 }, today, 1), { start: '2026-11-30', end: '2027-02-08' })
  // A list's days window widens a shorter span (HAK-354); Up Next's month ahead already covers 1, 3 or 7 days.
  assert.deepEqual(calendarRequestRange(builtin('haku.up-next'), 'schedule', { days: 7 }, today, 1), { start: '2026-12-17', end: '2027-01-17' })
  const days3 = { ...builtin('haku.up-next'), inputs: { schedule: { capability: 'calendar.range.v1', range: { span: 'days3', maxItems: 40 } } } }
  assert.deepEqual(calendarRequestRange(days3, 'schedule', {}, today, 1), { start: '2026-12-17', end: '2026-12-20' })
  assert.deepEqual(calendarRequestRange(days3, 'schedule', { days: 7 }, today, 1), { start: '2026-12-17', end: '2026-12-24' })
  // An input without a range request, or an unknown input, asks for nothing.
  assert.equal(calendarRequestRange(builtin('haku.readout'), 'sensor', {}, today, 1), undefined)
})

test('built-ins keep what their v2 versions offered: Name, Days, Clock, level meter, body cap and full previews (HAK-354)', () => {
  const named = ['haku.up-next', 'haku.up-next-month', 'haku.month', 'haku.two-months', 'haku.week', 'haku.three-days',
    'haku.stacked', 'haku.words', 'haku.day-dial', 'haku.big-date', 'haku.date-page', 'haku.this-week', 'haku.serif-date', 'haku.year',
    'haku.dress-clock', 'haku.rail-clock', 'haku.drift-clock', 'haku.duet-clock', 'haku.ceramic-clock', 'haku.sweep-clock', 'haku.photos',
    'haku.weather-1', 'haku.weather-2', 'haku.weather-3', 'haku.now-playing', 'haku.agenda', 'haku.day-timeline', 'haku.programme', 'haku.light']
  for (const key of named) {
    const { settings, title } = builtin(key)
    assert.deepEqual(settings.label, { kind: 'text', label: 'Name', default: title }, key)
  }
  // Every built-in widget has a Name.
  assert.deepEqual(builtins.filter(item => item.kind === 'widget' && item.settings.label?.kind !== 'text').map(item => item.key), [])
  for (const key of ['haku.stacked', 'haku.words', 'haku.day-dial'])
    assert.deepEqual(builtin(key).settings.hourCycle, { kind: 'hourCycle', label: 'Clock', default: 'auto' }, key)
  assert.deepEqual(builtin('haku.light').settings.showLevelMeter, { kind: 'toggle', label: 'Show level meter', default: true })
  for (const layout of builtin('haku.light').layouts.filter(layout => ['1x2, 1x3, 1x4', '2x2', '3x1, 4x1, 5x1, 6x1', '3x2, 4x2, 5x2, 6x2'].includes(layout.footprint)))
    assert.deepEqual(layout.root.meter, { ref: '$settings.showLevelMeter' }, layout.footprint)
  assert.equal(builtin('haku.text').settings.body.maxLength, 512)
  const days = builtin('haku.up-next').settings.days
  assert.equal(days.default, 0)
  assert.deepEqual(days.options.map(option => option.value), [1, 3, 7, 0])
  assert.deepEqual(builtin('haku.up-next').layouts.filter(layout => layout.root.days).map(layout => layout.footprint), ['3x4..6x9, 4x10..6x10'])
  const player = builtin('haku.media').preview.reports.player
  assert.equal(player.volume, 35)
  assert.equal(player.supports.setVolume && player.supports.setPower && player.supports.source, true)
})
