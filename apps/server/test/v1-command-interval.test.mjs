import assert from 'node:assert/strict'
import { test } from 'node:test'
import { commandIntervalMs, commandSpacingMs, defaultCommandIntervalMs } from '../src/v1/modules/runtime/command-interval.ts'

test('each integration kind and capability has a command interval, with a default for the rest (HAK-349)', () => {
  assert.equal(commandIntervalMs('home-assistant', 'light.control.v1'), 250)
  assert.equal(commandIntervalMs('home-assistant', 'cover.position.v1'), 500)
  assert.equal(commandIntervalMs('home-assistant', 'demo.unknown.v1'), defaultCommandIntervalMs)
  assert.equal(commandIntervalMs('extension', 'light.control.v1'), defaultCommandIntervalMs)
  assert.equal(commandIntervalMs('adapter', 'light.control.v1'), defaultCommandIntervalMs)
  assert.equal(commandIntervalMs(undefined, 'light.control.v1'), defaultCommandIntervalMs)
  assert.equal(commandIntervalMs('toString', 'light.control.v1'), defaultCommandIntervalMs)
  // The route allows half the interval, so a client keeping to it is never turned away.
  assert.equal(commandSpacingMs(250), 125)
})
