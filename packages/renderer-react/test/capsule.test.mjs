import assert from 'node:assert/strict'
import { test } from 'node:test'
import { capsuleClip, capsulePath, capsuleRim } from '../src/v2/capsule.ts'

const numbers = path => path.match(/-?\d+(\.\d+)?/g).map(Number)

test('a continuous capsule spans its box and keeps circular ends of half its height (ADR-032)', () => {
  const path = capsulePath(250, 72)
  const values = numbers(path.replace(/A [\d.]+ [\d.]+ 0 0 [01]/g, 'A'))
  const xs = values.filter((_, index) => index % 2 === 0), ys = values.filter((_, index) => index % 2 === 1)
  assert.equal(Math.min(...xs), 0)
  assert.equal(Math.max(...xs), 250)
  assert.equal(Math.min(...ys), 0)
  assert.equal(Math.max(...ys), 72)
  assert.match(path, /A 36 36 0 0 1 250 36/)
  // The straight edge starts bending λ·R = 0.4154 × 36 ≈ 15 px past the circle's tangent point.
  assert.match(path, /^M 50.95 0 L 199.05 0 /)
})

test('a tall capsule is the same curve on its side, and a square is a circle', () => {
  assert.match(capsulePath(72, 250), /^M 0 50.95 L 0 199.05 /)
  assert.match(capsulePath(72, 72), /^M 36 0 L 36 0 /)
})

test('the clip is the continuous outline and the rim is a ring inset by its width', () => {
  assert.match(capsuleClip(250, 72), /^path\("M 50.95 0 L 199.05 0 /)
  const rim = capsuleRim(250, 72, 1.5)
  assert.match(rim, /^path\(evenodd, "M 50.95 0 .* M 50.33 1.5 /)
})
