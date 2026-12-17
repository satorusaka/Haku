import assert from 'node:assert/strict'
import { test } from 'node:test'
import { v2CapabilityRegistry, v2StandardCapabilities } from '@haku/contracts'
import { argumentsValidator, confirmationFor } from '../src/v1/modules/displays/control-contract.ts'

const counter = {
  name: 'example.counter.v1',
  report: { type: 'object', properties: { count: { type: 'integer' } } },
  actions: {
    reset: { args: { type: 'object', properties: {} } },
    add: { args: { type: 'object', required: ['amount'], properties: { amount: { type: 'integer', minimum: 1, maximum: 10 } } } },
  },
}
const registry = { ...v2StandardCapabilities, ...v2CapabilityRegistry([counter]) }

test('command arguments are checked against the action schema', () => {
  const setPower = argumentsValidator('light.power.v1', 'setPower')
  assert.ok(setPower.safeParse({ isOn: true }).success)
  assert.equal(setPower.safeParse({ isOn: 'yes' }).success, false)
  assert.equal(setPower.safeParse({ isOn: true, level: 4 }).success, false)
  assert.equal(argumentsValidator('light.power.v1', 'toggle'), undefined)
  assert.equal(argumentsValidator('sensor.number.v1', 'setPower'), undefined)
  const add = argumentsValidator('example.counter.v1', 'add', registry)
  assert.ok(add.safeParse({ amount: 3 }).success)
  assert.equal(add.safeParse({ amount: 30 }).success, false)
})

test('power confirms against the reported state; other actions settle on the provider answer', () => {
  const confirm = confirmationFor('light.power.v1', 'setPower')
  assert.equal(confirm({ isOn: true }, { isOn: true, level: 20 }), true)
  assert.equal(confirm({ isOn: true }, { isOn: false }), false)
  assert.equal(confirm({ isOn: true }, null), false)
  assert.equal(confirmationFor('example.counter.v1', 'reset'), undefined)
})

test('a light level confirms within a percent, and level 0 confirms as off (HAK-99)', () => {
  const confirm = confirmationFor('light.power.v1', 'setLevel')
  assert.equal(confirm({ level: 40 }, { isOn: true, level: 40 }), true)
  assert.equal(confirm({ level: 40 }, { isOn: true, level: 41 }), true)
  assert.equal(confirm({ level: 40 }, { isOn: true, level: 64 }), false)
  assert.equal(confirm({ level: 40 }, { isOn: false }), false)
  assert.equal(confirm({ level: 0 }, { isOn: false }), true)
  assert.equal(confirm({ level: 0 }, { isOn: true, level: 3 }), false)
  const setLevel = argumentsValidator('light.power.v1', 'setLevel')
  assert.ok(setLevel.safeParse({ level: 100 }).success)
  assert.equal(setLevel.safeParse({ level: 101 }).success, false)
  assert.equal(setLevel.safeParse({ level: 12.5 }).success, false)
})

test('a seek confirms when the position, counted on from when it was measured while playing, is within 2 s (HAK-161)', () => {
  const supports = { play: true, pause: true, next: true, previous: true, setVolume: true, seek: true }
  const confirm = confirmationFor('media.playback.v1', 'seek')
  const now = Date.now()
  const measured = new Date(now - 10_000).toISOString()
  // Paused: the position as reported.
  assert.equal(confirm({ position: 90 }, { state: 'paused', position: 89, positionAt: measured, supports }), true)
  assert.equal(confirm({ position: 90 }, { state: 'paused', position: 80, positionAt: measured, supports }), false)
  // Playing: 81 s measured 10 s ago is about 91 s now.
  assert.equal(confirm({ position: 90 }, { state: 'playing', position: 81, positionAt: measured, supports }), true)
  assert.equal(confirm({ position: 90 }, { state: 'playing', position: 60, positionAt: measured, supports }), false)
  assert.equal(confirm({ position: 90 }, { state: 'playing', position: 90, supports }), false, 'a playing position needs the time it was measured')
  assert.equal(confirm({ position: 90 }, { state: 'idle', supports }), false)
  assert.ok(argumentsValidator('media.playback.v1', 'seek').safeParse({ position: 12.5 }).success)
  assert.equal(argumentsValidator('media.playback.v1', 'seek').safeParse({ position: -1 }).success, false)
})

test('media play, pause and volume confirm against the report; skipping tracks settles on the provider answer', () => {
  const supports = { play: true, pause: true, next: true, previous: true, setVolume: true }
  assert.equal(confirmationFor('media.playback.v1', 'play')({}, { state: 'playing', supports }), true)
  assert.equal(confirmationFor('media.playback.v1', 'play')({}, { state: 'paused', supports }), false)
  assert.equal(confirmationFor('media.playback.v1', 'pause')({}, { state: 'paused', supports }), true)
  assert.equal(confirmationFor('media.playback.v1', 'pause')({}, { state: 'idle', supports }), false)
  assert.equal(confirmationFor('media.playback.v1', 'setVolume')({ volume: 40 }, { state: 'idle', volume: 40, supports }), true)
  assert.equal(confirmationFor('media.playback.v1', 'setVolume')({ volume: 40 }, { state: 'idle', supports }), false)
  assert.equal(confirmationFor('media.playback.v1', 'setPower')({ isOn: false }, { state: 'idle', isOn: false, supports }), true)
  assert.equal(confirmationFor('media.playback.v1', 'setShuffle')({ shuffle: true }, { state: 'idle', shuffle: true, supports }), true)
  assert.equal(confirmationFor('media.playback.v1', 'setShuffle')({ shuffle: true }, { state: 'idle', shuffle: false, supports }), false)
  assert.equal(confirmationFor('media.playback.v1', 'setRepeat')({ repeat: 'one' }, { state: 'idle', repeat: 'one', supports }), true)
  assert.equal(confirmationFor('media.playback.v1', 'setRepeat')({ repeat: 'one' }, { state: 'idle', repeat: 'all', supports }), false)
  assert.equal(confirmationFor('media.playback.v1', 'setSource')({ source: 'TV' }, { state: 'idle', source: 'TV', supports }), true)
  assert.equal(confirmationFor('media.playback.v1', 'setSource')({ source: 'TV' }, { state: 'idle', source: 'HDMI 1', supports }), false)
  assert.equal(argumentsValidator('media.playback.v1', 'setRepeat').safeParse({ repeat: 'twice' }).success, false)
  assert.equal(confirmationFor('media.playback.v1', 'setPower')({ isOn: false }, { state: 'idle', isOn: true, supports }), false)
  assert.equal(confirmationFor('media.playback.v1', 'next'), undefined)
  assert.equal(confirmationFor('media.playback.v1', 'previous'), undefined)
  assert.ok(argumentsValidator('media.playback.v1', 'setVolume').safeParse({ volume: 100 }).success)
  assert.equal(argumentsValidator('media.playback.v1', 'setVolume').safeParse({ volume: 101 }).success, false)
  assert.ok(argumentsValidator('media.playback.v1', 'next').safeParse({}).success)
  assert.equal(argumentsValidator('calendar.events.v1', 'refresh'), undefined)
})
