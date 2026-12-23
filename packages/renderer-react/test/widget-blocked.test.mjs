import test from 'node:test'
import assert from 'node:assert/strict'
import { blockedReason } from '../src/widgets/blocked.ts'

const light = { id: 'b1', label: 'Desk lamp', capability: 'light.v1', report: { on: true }, actions: ['setOn'], availability: 'ready', complete: true }

test('a dimmed control says why it cannot act', () => {
  assert.equal(blockedReason(undefined, 'setOn'), 'Not connected yet')
  assert.equal(blockedReason({ ...light, availability: 'unavailable' }, 'setOn'), 'Desk lamp is offline')
  assert.equal(blockedReason({ ...light, availability: 'stale' }, 'setOn'), "Desk lamp isn't responding")
  assert.equal(blockedReason({ ...light, actions: [] }, 'setOn'), 'View only · ask the Owner to allow this')
  assert.equal(blockedReason(light, 'setOn'), "Desk lamp hasn't reported its state yet")
})

test('a loading input explains nothing: its skeleton already does', () => {
  assert.equal(blockedReason({ ...light, availability: 'loading' }, 'setOn'), undefined)
})
