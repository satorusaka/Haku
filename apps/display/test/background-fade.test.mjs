import assert from 'node:assert/strict'
import { test } from 'node:test'
import { blends, fade } from '../src/background-fade.ts'

test('a page background fades with the swipe, in place', () => {
  assert.equal(fade({ offsetPx: -40, width: 800 }), 0.95)
  assert.equal(fade({ offsetPx: 400, width: 800 }), 0.5)
  assert.equal(fade({ offsetPx: -1600, width: 800 }), 0)
})

test('at rest the current page background is fully shown', () => {
  assert.equal(fade({ offsetPx: 0, width: 800 }), 1)
})

test('only image and shader backgrounds fade; a solid colour slides with its page', () => {
  assert.equal(blends({ type: 'image', imageId: 'x', fit: 'fill', focus: { x: 0.5, y: 0.5 }, dim: 0 }), true)
  assert.equal(blends({ type: 'shader', preset: 'meshGradient', colors: null, speed: 1 }), true)
  assert.equal(blends({ type: 'photos' }), true)
  assert.equal(blends({ type: 'solid', color: '#123456' }), false)
  assert.equal(blends(null), false)
  assert.equal(blends(undefined), false)
})
