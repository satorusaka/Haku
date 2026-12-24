import assert from 'node:assert/strict'
import test from 'node:test'
import { heldRows } from '../src/widgets/held-rows.ts'

const row = (id, down = false, ms = 1) => ({ id, down, ms })
const pins = { pinned: ({ down }) => down, key: ({ id }) => id }

test('a moving list keeps its moving rows, and its pinned rows say what is newest', () => {
  const held = [row('plex', true, 1), row('nas'), row('blog')]
  const { rows, now } = heldRows(held, [row('plex', true, 2), row('blog'), row('nas')], pins)
  assert.equal(now, false)
  assert.deepEqual(rows.map(({ id, ms }) => [id, ms]), [['plex', 2], ['nas', 1], ['blog', 1]])
})

test('a row that becomes pinned, stops being, or takes another\'s place does not wait', () => {
  const calm = [row('nas'), row('plex')], plex = [row('plex', true), row('nas')], nas = [row('nas', true), row('plex')]
  assert.equal(heldRows(calm, plex, pins).now, true)
  assert.equal(heldRows(plex, calm, pins).now, true)
  assert.equal(heldRows(plex, nas, pins).now, true)
})

test('without a key only the number of pinned rows tells, and a list without pins always waits', () => {
  const { pinned } = pins
  assert.equal(heldRows([row('a', true)], [row('b', true)], { pinned }).now, false)
  assert.equal(heldRows([row('a', true)], [row('a', true), row('b', true)], { pinned }).now, true)
  assert.equal(heldRows([row('a')], [row('b'), row('a')], { pinned: () => false }).now, false)
})
