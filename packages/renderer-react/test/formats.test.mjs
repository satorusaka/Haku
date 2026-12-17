import assert from 'node:assert/strict'
import { test } from 'node:test'
import { calendarDays, clockTime, displayFirstWeekday, effectiveLocale, householdFormats, resolvedHourCycle, wallClock } from '../src/display/formats.ts'

// Household formats (ADR-040): the household's clock folds into the language, and its time zone sets the wall clock.

test('householdFormats leaves out what the household leaves to each display', () => {
  assert.deepEqual(householdFormats({ timeZone: 'Asia/Singapore', formats: { locale: null, hourCycle: 'auto', units: 'auto', weekStart: 'auto' } }), { timeZone: 'Asia/Singapore' })
  assert.deepEqual(householdFormats({ timeZone: 'UTC', formats: { locale: 'en-SG', hourCycle: 'h12', units: 'metric', weekStart: 'monday' } }),
    { locale: 'en-SG', hourCycle: 'h12', timeZone: 'UTC', weekStart: 'monday' })
  assert.deepEqual(householdFormats(undefined), {})
})

test('the first day of the week is the household choice, else the language default', () => {
  assert.equal(displayFirstWeekday({ locale: 'en-GB' }), 1)
  assert.equal(displayFirstWeekday({ locale: 'en-US' }), 0)
  assert.equal(displayFirstWeekday({ locale: 'en-SG' }), 0)
  assert.equal(displayFirstWeekday({ locale: 'ar-AE' }), 6)
  assert.equal(displayFirstWeekday({ locale: 'en-US', weekStart: 'monday' }), 1)
  assert.equal(displayFirstWeekday({ locale: 'en-GB', weekStart: 'saturday' }), 6)
})

test('wall-clock times follow the household clock', () => {
  assert.equal(clockTime('19:00', {}), '19:00')
  assert.equal(clockTime('07:30', { locale: 'en-US' }), '7:30 AM')
  assert.equal(clockTime('19:00', { locale: 'en-US', hourCycle: 'h23' }), '19:00')
})

test('the household clock folds into the language', () => {
  assert.equal(effectiveLocale({ locale: 'en-US', hourCycle: 'h23' }), 'en-US-u-hc-h23')
  assert.equal(effectiveLocale({ locale: 'en-GB' }), 'en-GB')
  assert.equal(effectiveLocale({}), undefined)
  assert.equal(resolvedHourCycle('en-GB', 'h12'), 'h12')
})

test('times and days are counted in the household time zone, not the device one', () => {
  const instant = '2026-12-12T12:00:00Z' // 20:00 in Singapore
  assert.deepEqual(wallClock(new Date(instant), 'Asia/Singapore'), { year: 2026, month: 11, day: 12, hour: 20 })
  assert.deepEqual(wallClock(new Date(instant), 'Pacific/Kiritimati'), { year: 2026, month: 11, day: 13, hour: 2 })
  // 02:00 UTC on the 12th is the 12th in Singapore and still the 11th in New York.
  assert.equal(calendarDays(new Date('2026-12-12T02:00:00Z'), new Date('2026-12-12T15:00:00Z'), 'Asia/Singapore'), 0)
  assert.equal(calendarDays(new Date('2026-12-12T02:00:00Z'), new Date('2026-12-12T15:00:00Z'), 'America/New_York'), 1)
})
