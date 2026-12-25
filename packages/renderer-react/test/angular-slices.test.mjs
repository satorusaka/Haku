import test from 'node:test'
import assert from 'node:assert/strict'
import { angularSlices } from '@haku/contracts/widgets'
import { angularSliceList } from '../src/widgets/angular-slices.ts'

const covers = slices => slices.forEach((slice, i) => assert.ok(Math.abs(slice.from - (i ? slices[i - 1].to : 0)) < 1e-9))

test('an angular gradient fills the whole turn without a gap', () => {
  const slices = angularSliceList([[0, 'accent', 0], [1, 'accent']], 360)
  covers(slices)
  assert.equal(slices.length, angularSlices)
  assert.equal(slices.at(-1).to, 360)
  assert.ok(slices[0].mix < 0.01 && slices.at(-1).mix > 0.99)
})

test('a shorter sweep holds its end colours either side', () => {
  const slices = angularSliceList([[0, 'primary'], [1, 'accent']], -270)
  covers(slices)
  const at = degrees => slices.find(slice => degrees >= slice.from && degrees < slice.to)
  assert.equal(at(300).a[1], 'accent')
  assert.equal(at(340).a[1], 'primary')
})

test('a flat stretch takes few slices, and a hard step takes none', () => {
  const slices = angularSliceList([[0, 'primary'], [0.5, 'primary'], [0.5, 'accent'], [1, 'accent']], 360)
  covers(slices)
  assert.equal(slices.length, 4)
})
