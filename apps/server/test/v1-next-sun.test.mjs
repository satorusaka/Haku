import assert from 'node:assert/strict'
import { test } from 'node:test'
import { nextSun } from '../src/v1/modules/displays/solar.ts'

// The host $sun scope (doc 29): the next sunrise and sunset after now, from the household location.
test('next sunrise and sunset come after now, rolling to tomorrow once passed', () => {
  const singapore = [1.2903, 103.852, 'Asia/Singapore']
  const morning = nextSun(...singapore, new Date('2026-12-12T02:09:30Z'))
  assert.match(morning.nextSetting, /^2026-12-12T11:0/)
  assert.match(morning.nextRising, /^2026-12-12T22:5/)
  const evening = nextSun(...singapore, new Date('2026-12-12T12:00:00Z'))
  assert.match(evening.nextSetting, /^2026-12-13T11:0/)
  assert.equal(evening.nextRising, morning.nextRising)
  // HAK-302: today's sunrise and sunset stay today's after they pass, on the household's local date.
  assert.match(morning.rising, /^2026-12-11T22:5/) // 06:5x on 12 December in Singapore
  assert.equal(morning.setting, morning.nextSetting)
  assert.deepEqual([evening.rising, evening.setting], [morning.rising, morning.setting])
  const lateEvening = nextSun(37.77, -122.42, 'America/Los_Angeles', new Date('2026-12-12T07:30:00Z')) // 23:30 on 11 December
  assert.match(lateEvening.rising, /^2026-12-11T15:1/)
  assert.match(lateEvening.setting, /^2026-12-12T00:5/)
})

test('polar night has no next sunrise or sunset', () => {
  assert.deepEqual(nextSun(78.22, 15.65, 'Arctic/Longyearbyen', new Date('2026-12-21T12:00:00Z')), { nextRising: null, nextSetting: null, rising: null, setting: null })
})
