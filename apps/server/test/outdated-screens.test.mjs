import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createOutdatedScreens } from '../src/v1/modules/displays/outdated-screens.ts'

function screens({ connected = true } = {}) {
  const state = { now: 0, connected, reloaded: [] }
  const report = createOutdatedScreens('0.3.0', id => { if (state.connected) state.reloaded.push(id); return state.connected ? 1 : 0 }, () => state.now)
  return { state, report }
}

test('a screen on the version of the server is left alone', () => {
  const { state, report } = screens()
  report('pairing', 'kitchen', '0.3.0')
  assert.deepEqual(state.reloaded, [])
})

test('a screen on another version reloads, and at most once an hour when that brings the same version back', () => {
  const { state, report } = screens()
  report('pairing', 'kitchen', '0.2.0')
  report('pairing', 'kitchen', '0.2.0')
  report('other', 'hall', '0.2.0')
  assert.deepEqual(state.reloaded, ['kitchen', 'hall'])
  state.now = 60 * 60_000
  report('pairing', 'kitchen', '0.2.0')
  assert.deepEqual(state.reloaded, ['kitchen', 'hall', 'kitchen'])
})

test('a screen that got the version of the server and then an earlier one reloads at once', () => {
  const { state, report } = screens()
  for (const version of ['0.2.0', '0.3.0', '0.2.0']) report('pairing', 'kitchen', version)
  assert.equal(state.reloaded.length, 2)
})

test('a screen that was not connected is asked at its next report', () => {
  const { state, report } = screens({ connected: false })
  report('pairing', 'kitchen', '0.2.0')
  state.connected = true
  report('pairing', 'kitchen', '0.2.0')
  assert.deepEqual(state.reloaded, ['kitchen'])
})
