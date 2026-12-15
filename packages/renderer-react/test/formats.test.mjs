import assert from 'node:assert/strict'
import { test } from 'node:test'
import { evaluate } from '../src/v2/expressions.ts'
import { calendarDays, clockTime, displayFirstWeekday, effectiveLocale, householdFormats, resolvedHourCycle, wallClock } from '../src/v2/formats.ts'

// Household formats (ADR-040): the household's clock folds into the language, and its time zone sets the wall clock.
const instant = '2026-12-12T12:00:00Z' // 20:00 in Singapore, 07:00 in New York
const scope = (formats, now = new Date('2026-12-12T02:00:00Z')) => {
  const locale = effectiveLocale(formats)
  return { inputs: {}, settings: {}, now, locale, hourCycle: resolvedHourCycle(locale, formats.hourCycle), timeZone: formats.timeZone }
}
const format = (style, formats, value = instant) => evaluate({ op: 'format', value, style }, scope(formats))

test('the household clock overrides the language', () => {
  assert.equal(effectiveLocale({ locale: 'en-US', hourCycle: 'h23' }), 'en-US-u-hc-h23')
  assert.equal(effectiveLocale({ locale: 'en-GB' }), 'en-GB')
  assert.equal(effectiveLocale({}), undefined)
  const sg = { locale: 'en-GB', timeZone: 'Asia/Singapore' }
  assert.equal(format('hourOfDay', sg), '20:00')
  assert.equal(format('hourOfDay', { ...sg, hourCycle: 'h12' }), '8 pm')
  assert.equal(format('hourOfDay', { locale: 'en-US', hourCycle: 'h23', timeZone: 'Asia/Singapore' }), '20:00')
  assert.equal(format('hour', { locale: 'en-US', timeZone: 'Asia/Singapore' }), '08')
  assert.equal(format('time', { locale: 'en-US', hourCycle: 'h23', timeZone: 'America/New_York' }), '07:00')
})

test('times and days are counted in the household time zone, not the device one', () => {
  assert.deepEqual(wallClock(new Date(instant), 'Asia/Singapore'), { year: 2026, month: 11, day: 12, hour: 20 })
  assert.deepEqual(wallClock(new Date(instant), 'Pacific/Kiritimati'), { year: 2026, month: 11, day: 13, hour: 2 })
  // 02:00 UTC on the 12th is the 12th in Singapore and still the 11th in New York.
  assert.equal(calendarDays(new Date('2026-12-12T02:00:00Z'), new Date('2026-12-12T15:00:00Z'), 'Asia/Singapore'), 0)
  assert.equal(calendarDays(new Date('2026-12-12T02:00:00Z'), new Date('2026-12-12T15:00:00Z'), 'America/New_York'), 1)
  assert.equal(format('day', { locale: 'en-GB', timeZone: 'Asia/Singapore' }, '2026-12-12T15:00:00Z'), 'Today')
  assert.equal(format('day', { locale: 'en-GB', timeZone: 'Asia/Singapore' }, '2026-12-12T17:00:00Z'), 'Tomorrow')
  assert.equal(format('weekday', { locale: 'en-GB', timeZone: 'Asia/Singapore' }, '2026-12-12T17:00:00Z'), 'Sun')
})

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

test('minutes round up by default and down for transit boards', () => {
  const now = new Date('2026-12-14T06:00:00Z')
  const minutes = (seconds, round) => evaluate({ op: 'format', value: new Date(now.getTime() + seconds * 1000).toISOString(), style: 'minutes', ...(round ? { round } : {}) },
    scope({ locale: 'en-SG', hourCycle: 'auto', timeZone: 'Asia/Singapore' }, now))
  assert.equal(minutes(229), '4')
  assert.equal(minutes(229, 'down'), '3')
  assert.equal(minutes(59, 'down'), '0')
  assert.equal(minutes(-30, 'down'), '0')
  assert.equal(evaluate({ op: 'format', value: new Date(now.getTime() + 229000).toISOString(), style: 'minutes', round: 'down', pad: 2 },
    scope({ locale: 'en-SG', hourCycle: 'auto', timeZone: 'Asia/Singapore' }, now)), '\u20073')
})
