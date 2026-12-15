import assert from 'node:assert/strict'
import test from 'node:test'
import { firstWeekday, v1HouseholdFormatsSchema } from '../src/index.ts'

test('week start defaults to automatic and accepts Monday, Sunday and Saturday only', () => {
  assert.equal(v1HouseholdFormatsSchema.parse({}).weekStart, 'auto')
  assert.equal(v1HouseholdFormatsSchema.parse({ weekStart: 'saturday' }).weekStart, 'saturday')
  assert.equal(v1HouseholdFormatsSchema.safeParse({ weekStart: 'friday' }).success, false)
})

test('an automatic week start follows the region of the language', () => {
  assert.equal(firstWeekday('auto', 'en-GB'), 1)
  assert.equal(firstWeekday('auto', 'de-DE'), 1)
  assert.equal(firstWeekday('auto', 'en-US'), 0)
  assert.equal(firstWeekday('auto', 'en'), 0)
  assert.equal(firstWeekday('auto', 'ja-JP'), 0)
  assert.equal(firstWeekday('auto', 'ar-AE'), 6)
  assert.equal(firstWeekday('auto', undefined), 1)
  assert.equal(firstWeekday('auto', 'not a tag!'), 1)
})

test('a chosen week start wins over the language', () => {
  assert.equal(firstWeekday('monday', 'en-US'), 1)
  assert.equal(firstWeekday('sunday', 'en-GB'), 0)
  assert.equal(firstWeekday('saturday', 'en-GB'), 6)
})
