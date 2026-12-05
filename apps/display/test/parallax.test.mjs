import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parallax } from '../src/parallax.ts'

test('a page background moves a quarter as far as its page, and fades as its page leaves', () => {
  assert.deepEqual(parallax({ offsetPx: -40, width: 800, lowPower: false }), { x: -10, opacity: 0.95 })
  assert.deepEqual(parallax({ offsetPx: 40, width: 800, lowPower: false }), { x: 10, opacity: 0.95 })
})

test('never moves more than 24 px', () => {
  assert.deepEqual(parallax({ offsetPx: -400, width: 800, lowPower: false }), { x: -24, opacity: 0.5 })
  assert.deepEqual(parallax({ offsetPx: 1600, width: 800, lowPower: false }), { x: 24, opacity: 0 })
})

test('at rest it sits where it always did', () => {
  assert.deepEqual(parallax({ offsetPx: 0, width: 800, lowPower: false }), { x: 0, opacity: 1 })
})

test('no parallax in Low power', () => {
  assert.equal(parallax({ offsetPx: -400, width: 800, lowPower: true }), null)
})
