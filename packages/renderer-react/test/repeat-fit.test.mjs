import test from 'node:test'
import assert from 'node:assert/strict'
import { repeatFitCount } from '../src/widgets/repeat-model.ts'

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

test('a repeat sorts by a field before its limit, and counts and sums the whole list (HAK-490)', async () => {
  const { repeatedItems } = await import('../src/widgets/repeat-model.ts')
  const { environment } = await import('../src/widgets/model.ts')
  const env = environment('4x2', { timeZone: 'UTC', locale: 'en-GB', hourCycle: 'h23', now: 0 })
  const entries = [{ value: 82 }, { value: 12 }, {}, { value: 41 }]
  const scope = { levels: { entries }, $settings: { order: 'ascending' } }
  const node = order => ({ type: 'repeat', source: { ref: 'levels.entries' }, limit: 2, sort: { by: 'value', order }, sum: 'value',
    count: [{ field: { ref: '$item.value' }, below: 50 }], item: { type: 'rule', axis: 'horizontal' } })
  const lowest = repeatedItems(node({ ref: '$settings.order' }), scope, env)
  assert.deepEqual(lowest.items, [{ value: 12 }, { value: 41 }])
  assert.deepEqual([lowest.list.count, lowest.list.total, lowest.list.mean], [2, 135, 45])
  assert.deepEqual(repeatedItems(node('descending'), scope, env).items, [{ value: 82 }, { value: 41 }])
  // Any other order keeps the list's; items without a number go last when sorting.
  assert.deepEqual(repeatedItems(node({ ref: '$settings.none' }), scope, env).items, [{ value: 82 }, { value: 12 }])
  assert.deepEqual(repeatedItems({ ...node('ascending'), limit: 4 }, scope, env).items.at(-1), {})
})
