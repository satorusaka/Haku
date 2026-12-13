import assert from 'node:assert/strict'
import { test } from 'node:test'
import { defaultDisplaySettings } from '@haku/contracts'
import { displayStyle, isNight, localClock, nextChange, pageBackground, screenBrightness } from '../src/appearance.ts'

const schedule = {
  source: 'location', timeZone: 'Asia/Singapore',
  days: [{ date: '2026-11-30', lightAt: '2026-11-29T22:52:00.000Z', darkAt: '2026-11-30T10:58:00.000Z', allDay: null }],
}
const appearance = defaultDisplaySettings.appearance

test('local clocks follow the household time zone', () => {
  assert.deepEqual(localClock(new Date('2026-11-30T16:30:00Z'), 'Asia/Singapore'), { date: '2026-12-01', minutes: 30 })
  assert.deepEqual(localClock(new Date('2026-11-30T16:30:00Z'), 'Not/AZone'), { date: '2026-11-30', minutes: 990 })
})

test('night runs from the schedule’s dark time to its light time (ADR-027)', () => {
  assert.equal(isNight(schedule, appearance, new Date('2026-11-30T04:00:00Z')), false)
  assert.equal(isNight(schedule, appearance, new Date('2026-11-30T11:00:00Z')), true)
  assert.equal(isNight(schedule, appearance, new Date('2026-11-29T22:00:00Z')), true)
  const polar = { ...schedule, days: [{ date: '2026-11-30', lightAt: null, darkAt: null, allDay: 'dark' }] }
  assert.equal(isNight(polar, appearance, new Date('2026-11-30T04:00:00Z')), true)
})

test('past the schedule, or before the first read, the custom times apply', () => {
  // 2026-12-05 isn't in the schedule: 07:00 to 19:00 Singapore time is day.
  assert.equal(isNight(schedule, appearance, new Date('2026-12-05T04:00:00Z')), false)
  assert.equal(isNight(schedule, appearance, new Date('2026-12-05T12:00:00Z')), true)
  assert.equal(isNight({ ...schedule, days: [] }, { ...appearance, lightAt: '20:00', darkAt: '06:00' }, new Date('2026-12-05T04:00:00Z')), true)
})

test('Automatic turns dark at night; page overrides set surface and rendering only', () => {
  const settings = { ...defaultDisplaySettings, appearance: { ...appearance, mode: 'automatic' } }
  assert.equal(displayStyle(settings, true, undefined).appearance, 'dark')
  assert.equal(displayStyle(settings, false, undefined).appearance, 'light')
  assert.equal(displayStyle(defaultDisplaySettings, false, undefined).appearance, 'dark')
  const page = { appearance: { surface: 'glass' } }
  const style = displayStyle(defaultDisplaySettings, false, page)
  assert.equal(style.surface, 'glass')
  assert.equal(style.rendering, defaultDisplaySettings.rendering)
  assert.equal(style.lowPower, false)
  assert.equal(displayStyle(defaultDisplaySettings, false, page, true).lowPower, true)
})

test('night dimming caps brightness at its level', () => {
  const settings = { ...defaultDisplaySettings, brightness: 80, nightDimming: { enabled: true, level: 40 } }
  assert.deepEqual(screenBrightness(settings, true), { brightness: 40, dimmed: true })
  assert.deepEqual(screenBrightness(settings, false), { brightness: 80, dimmed: false })
  assert.deepEqual(screenBrightness({ ...settings, brightness: 30 }, true), { brightness: 30, dimmed: false })
  assert.deepEqual(screenBrightness({ ...settings, nightDimming: { enabled: false, level: 40 } }, true), { brightness: 80, dimmed: false })
})

test('a page without a background shows the display default', () => {
  const solid = { type: 'solid', color: '#101010' }
  assert.equal(pageBackground({ background: solid }, { background: null }), solid)
  assert.equal(pageBackground({ background: solid }, { background: { type: 'solid', color: '#202020' } }).color, '#202020')
  assert.equal(pageBackground({}, { background: null }), null)
})

test('the next change is the schedule’s next sunrise or sunset, then the next custom time', () => {
  assert.equal(nextChange(schedule, appearance, new Date('2026-11-29T20:00:00Z')).toISOString(), '2026-11-29T22:52:00.000Z')
  assert.equal(nextChange(schedule, appearance, new Date('2026-11-29T22:52:00Z')).toISOString(), '2026-11-30T10:58:00.000Z')
  // Past the schedule: 19:00 Singapore time.
  assert.equal(nextChange(schedule, appearance, new Date('2026-11-30T11:30:00Z')).toISOString(), '2026-11-30T23:00:00.000Z')
  assert.equal(nextChange(schedule, appearance, new Date('2026-12-05T04:00:30Z')).toISOString(), '2026-12-05T11:00:00.000Z')
  const polar = { ...schedule, days: [{ date: '2026-11-30', lightAt: null, darkAt: null, allDay: 'dark' }] }
  assert.equal(nextChange(polar, appearance, new Date('2026-11-30T04:00:00Z')).toISOString(), '2026-11-30T23:00:00.000Z')
})
