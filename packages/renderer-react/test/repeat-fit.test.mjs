import test from 'node:test'
import assert from 'node:assert/strict'
import { repeatFitCount } from '../src/v3/repeat-model.ts'

test('a fitting list keeps as many whole items as the room holds', () => {
  assert.equal(repeatFitCount([40, 40, 40, 40], 130, 4), 3)
  assert.equal(repeatFitCount([40, 40, 40, 40], 200, 4), 4)
})

test('a separator sits between two gaps, never before the first item', () => {
  // 40 + (4 + 1 + 4) + 40 = 89: two rows fit 90, three need 138.
  assert.equal(repeatFitCount([40, 40, 40], 90, 4, 1), 2)
  assert.equal(repeatFitCount([40, 40, 40], 138, 4, 1), 3)
})

test('a room too small for one item still shows one, so it reports overflow', () => {
  assert.equal(repeatFitCount([40], 10, 0), 1)
})

test('under a pixel short is rounding, not a missing row', () => {
  assert.equal(repeatFitCount([40.4, 40.4], 81, 0), 2)
})

test('equal rows each need the largest shown row', () => {
  // Rows of 20 and 30: by their own sizes three fit 80, but as equal shares they need 3 × 30 = 90.
  assert.equal(repeatFitCount([20, 30, 20], 80, 0), 3)
  assert.equal(repeatFitCount([20, 30, 20], 80, 0, undefined, true), 2)
  assert.equal(repeatFitCount([20, 30, 20], 90, 0, undefined, true), 3)
})
