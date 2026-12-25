import assert from 'node:assert/strict'
import test from 'node:test'
import { listPages, pageLabel, pageOf, pageStarts, passedPages, slideFrames } from '../src/widgets/page-model.ts'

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

test('a sliding list shows every page it passes, solid as it crosses the view (HAK-674)', () => {
  const starts = [0, 4, 8]
  assert.deepEqual([0, 3, 4, 9].map(row => pageOf(starts, row)), [0, 0, 1, 2])
  assert.deepEqual([passedPages(0, 1), passedPages(0.4, 2), passedPages(1.6, 1)], [[0, 1], [0, 2], [1, 2]])
  assert.deepEqual(slideFrames(0, 0, 1), [{ offset: 0, shift: 0, opacity: 1 }, { offset: 1, shift: -1, opacity: 0 }])
  assert.deepEqual(slideFrames(1, 0, 2), [{ offset: 0, shift: 1, opacity: 0 }, { offset: 0.5, shift: 0, opacity: 1 }, { offset: 1, shift: -1, opacity: 0 }])
  // Interrupted a quarter of the way: it starts where it was, as clear as it was.
  assert.deepEqual(slideFrames(1, 0.25, 0)[0], { offset: 0, shift: 0.75, opacity: 0.25 })
})
