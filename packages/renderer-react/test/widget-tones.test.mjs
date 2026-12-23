// Categorical tones: a slot, or a calendar's colour by name (HAK-371), in the current appearance.
import test from 'node:test'
import assert from 'node:assert/strict'
import { calendarColors } from '@haku/contracts/widgets'
import { itemTone } from '../src/widgets/tones.ts'

const env = theme => ({ theme, tinted: false, keyColor: '#123456' })

test('a calendar colour paints as its slot, in light and dark', () => {
  for (const theme of ['light', 'dark']) {
    calendarColors.forEach((color, slot) => assert.equal(itemTone(color, env(theme)), itemTone(slot, env(theme)), `${theme} ${color}`))
  }
  assert.equal(itemTone('blue', env('dark')), '#5ebcfd')
  assert.equal(itemTone('blue', env('light')), '#005e94')
  assert.notEqual(itemTone('blue', env('dark')), itemTone('red', env('dark')))
  // Anything else falls back to the ink; tinted and skeleton tiles keep one paint.
  assert.equal(itemTone('violet', env('dark')), 'var(--hw-color)')
  assert.equal(itemTone(undefined, env('dark')), 'var(--hw-color)')
  assert.equal(itemTone('blue', { ...env('dark'), tinted: true }), '#123456')
  assert.equal(itemTone('blue', { ...env('dark'), skeleton: true }), 'var(--hw-skeleton)')
})

test('a kept paint stays its colour when tinted, but not in a skeleton (HAK-439)', () => {
  const tinted = theme => ({ ...env(theme), tinted: true })
  assert.equal(itemTone('blue', tinted('dark'), true), '#5ebcfd')
  assert.equal(itemTone('blue', tinted('light'), true), '#005e94')
  assert.equal(itemTone(2, tinted('dark'), true), itemTone(2, env('dark')))
  assert.equal(itemTone('blue', tinted('dark'), false), '#123456')
  assert.equal(itemTone('blue', { ...tinted('dark'), skeleton: true }, true), 'var(--hw-skeleton)')
})
