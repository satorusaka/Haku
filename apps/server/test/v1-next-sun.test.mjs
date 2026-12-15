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
})

test('polar night has no next sunrise or sunset', () => {
  assert.deepEqual(nextSun(78.22, 15.65, 'Arctic/Longyearbyen', new Date('2026-12-21T12:00:00Z')), { nextRising: null, nextSetting: null })
})
