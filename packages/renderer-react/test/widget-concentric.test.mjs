import test from 'node:test'
import assert from 'node:assert/strict'
import { concentricCorners, cornerPath } from '../src/widgets/concentric.ts'

const tile = { left: 0, top: 0, width: 160, height: 160 }
const round = [28, 28, 28, 28]

test('a concentric corner is its container corner minus its distance to that edge, floored (HAK-284)', () => {
  // At the 14 inset all round: 28 − 14.
  assert.deepEqual(concentricCorners({ left: 14, top: 14, width: 132, height: 132 }, tile, round, 7), [14, 14, 14, 14])
  // Bled to the bottom: the tile corner there; far from the top: the floor.
  assert.deepEqual(concentricCorners({ left: 0, top: 120, width: 160, height: 40 }, tile, round, 7), [7, 7, 28, 28])
  // An inset child takes one even radius on every corner, also those far from the edge (HAK-355): a 4×1 cover.
  const strip = { left: 0, top: 0, width: 300, height: 64 }
  assert.deepEqual(concentricCorners({ left: 10, top: 10, width: 44, height: 44 }, strip, round, 7), [18, 18, 18, 18])
  // A child of a well resolves against the well's corners.
  assert.deepEqual(concentricCorners({ left: 24, top: 24, width: 40, height: 26 }, { left: 14, top: 14, width: 132, height: 66 }, [14, 14, 7, 7], 4), [4, 4, 4, 4])
  // Corners never overlap along a short side, as in CSS.
  const tiny = concentricCorners({ left: 0, top: 0, width: 160, height: 20 }, tile, round, 7)
  assert.ok(tiny[0] + tiny[3] <= 20.001 && tiny[0] === tiny[1])
})

test('the tile clip path follows round or squircle corners', () => {
  const box = { left: 0, top: 0, width: 100, height: 60 }
  assert.match(cornerPath(box, [16, 16, 16, 16], false), /^M 16 0 L 84 0 A 16 16 0 0 1 100 16 /)
  const squircle = cornerPath(box, [16, 16, 16, 16], true)
  assert.equal(squircle.match(/ L /g).length, 4 * 12 + 4)
  assert.match(squircle, / Z$/)
})
