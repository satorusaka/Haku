import assert from 'node:assert/strict'
import test from 'node:test'
import { listPages, pageLabel, pageStarts } from '../src/widgets/page-model.ts'

test('pages hold whole rows, at least one, and the pager takes room only when needed (HAK-616)', () => {
  const six = Array(6).fill(44)
  assert.deepEqual(pageStarts(six, 200), [0, 4])
  assert.deepEqual(listPages(six, 264, 34), [0])
  assert.deepEqual(listPages(six, 263, 34), [0, 5])
  assert.deepEqual(listPages(six, 200, 34), [0, 3])
  assert.deepEqual(pageStarts([40, 80, 40, 40], 100), [0, 1, 2])
  assert.deepEqual(pageStarts([120, 120], 100), [0, 1])
  assert.deepEqual(pageStarts([], 100), [0])
})

test('the count names the rows shown (HAK-616)', () => {
  assert.equal(pageLabel(1, 4, 6, false, 'en-GB'), '1–4 of 6')
  assert.equal(pageLabel(5, 5, 5, false, 'en-GB'), '5 of 5')
  assert.equal(pageLabel(1, 4, 40, true, 'en-GB'), '1–4 of 40+')
  assert.equal(pageLabel(1, 4, 6, false, 'ja-JP'), '6件中 1–4')
})
