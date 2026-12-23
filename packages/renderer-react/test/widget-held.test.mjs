import test from 'node:test'
import assert from 'node:assert/strict'
import { nextHeld, overlayHeld } from '../src/widgets/held.ts'

test('a held optimistic value is read across the tile until its control lets go (HAK-376)', () => {
  const chip = {}, drawer = {}
  let held = nextHeld(new Map(), chip, 'zone.mode', 'cool')
  assert.equal(nextHeld(held, chip, 'zone.mode', 'cool'), held, 'the same hold changes nothing')
  const scope = { zone: { mode: 'fan_only', isOn: true }, $settings: {} }
  const shown = overlayHeld(scope, held, ['zone'])
  assert.equal(shown.zone.mode, 'cool')
  assert.equal(scope.zone.mode, 'fan_only', 'the report itself is untouched')
  // Another control letting go of the same field leaves the chip's hold in place; the latest holder wins.
  assert.equal(nextHeld(held, drawer, 'zone.mode', undefined), held)
  held = nextHeld(held, drawer, 'zone.mode', 'dry')
  assert.equal(overlayHeld(scope, held, ['zone']).zone.mode, 'dry')
  assert.equal(nextHeld(held, drawer, 'zone.mode', undefined).size, 0)
  // Only the widget's own inputs, and only reports there are, are overlaid.
  const other = nextHeld(new Map(), chip, '$item.isOn', true)
  assert.deepEqual(overlayHeld(scope, other, ['zone']), scope)
  assert.equal(overlayHeld({ zone: undefined }, held, ['zone']).zone, undefined)
})
