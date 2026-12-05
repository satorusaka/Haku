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

test('only image and shader backgrounds blend; a solid colour slides with its page', async () => {
  const { blends } = await import('../src/parallax.ts')
  assert.equal(blends({ type: 'image', imageId: 'x', fit: 'fill', focus: { x: 0.5, y: 0.5 }, dim: 0 }), true)
  assert.equal(blends({ type: 'shader', preset: 'meshGradient', colors: null, speed: 1 }), true)
  assert.equal(blends({ type: 'solid', color: '#123456' }), false)
  assert.equal(blends(null), false)
  assert.equal(blends(undefined), false)
})
