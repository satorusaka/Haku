// Pieces of the production v3 runtime client that the contracts own (HAK-322): `$sun` from the household's sun
// table, and the exact civil dates a calendar range input asks a provider for.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { calendarRequestRange, sunAt } from '../src/v3/index.ts'

const builtins = JSON.parse(readFileSync(new URL('../../../apps/server/src/v1/modules/widgets/v3-builtins.json', import.meta.url), 'utf8'))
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
  // An input without a range request, or an unknown input, asks for nothing.
  assert.equal(calendarRequestRange(builtin('haku.readout'), 'sensor', {}, today, 1), undefined)
})
