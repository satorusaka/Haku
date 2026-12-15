import assert from 'node:assert/strict'
import { test } from 'node:test'
import { v1IconDrawingsSchema, v1RuntimeSnapshotSchema } from '@haku/contracts'
import { iconDrawings, usedIconNames } from '../src/v1/modules/runtime/icons.ts'

test('runtime icons find every Material Symbols name in a view, wherever it sits', () => {
  const names = usedIconNames({
    settings: { icon: 'mode_fan', label: 'Living room' },
    nodes: [{ type: 'icon', name: 'lightbulb' }, { type: 'text', text: 'home' }],
    report: { options: [{ id: 'eco', icon: 'eco' }, { icon: 'not-a-name' }, { icon: 'no_such_symbol_here' }] },
    count: 3,
  })
  assert.deepEqual([...names].sort(), ['eco', 'home', 'lightbulb', 'mode_fan'])
})

test('runtime icons send real drawings, sorted and capped, that the wire schema accepts', () => {
  const drawings = iconDrawings(['mode_fan', 'eco', 'no_such_symbol_here', 'lightbulb'], 2)
  assert.deepEqual(Object.keys(drawings), ['eco', 'lightbulb'])
  for (const drawing of Object.values(drawings)) {
    assert.ok(drawing.regular.length > 0 && drawing.fill.length > 0)
    assert.match(drawing.regular[0], /^M/)
  }
  assert.equal(v1IconDrawingsSchema.safeParse(drawings).success, true)
})

test('the icon drawings schema refuses names that are not Material Symbols and oversized sets', () => {
  const drawing = { regular: ['M0 0h1v1z'], fill: ['M0 0h1v1z'] }
  assert.equal(v1IconDrawingsSchema.safeParse({ 'mode-fan': drawing }).success, false)
  assert.equal(v1IconDrawingsSchema.safeParse({ mode_fan: { regular: [], fill: ['M0 0'] } }).success, false)
  assert.equal(v1IconDrawingsSchema.safeParse({ mode_fan: { ...drawing, extra: true } }).success, false)
  const many = Object.fromEntries(Array.from({ length: 401 }, (_, index) => [`icon_${index}`, drawing]))
  assert.equal(v1IconDrawingsSchema.safeParse(many).success, false)
  assert.ok(v1RuntimeSnapshotSchema.shape.icons)
})
