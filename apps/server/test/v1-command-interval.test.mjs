import assert from 'node:assert/strict'
import { test } from 'node:test'
import { commandIntervalMs, commandSpacingMs, defaultCommandIntervalMs } from '../src/v1/modules/runtime/command-interval.ts'

test('a capability has the same command interval whichever connection it comes from, with a default for the rest (HAK-349)', () => {
  assert.equal(commandIntervalMs('light.control.v1'), 250)
  assert.equal(commandIntervalMs('cover.position.v1'), 500)
  assert.equal(commandIntervalMs('demo.unknown.v1'), defaultCommandIntervalMs)
  assert.equal(commandIntervalMs('toString'), defaultCommandIntervalMs)
  // The route allows half the interval, so a client keeping to it is never turned away.
  assert.equal(commandSpacingMs(250), 125)
})
