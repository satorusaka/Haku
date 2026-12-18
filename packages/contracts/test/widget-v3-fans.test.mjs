import assert from 'node:assert/strict'
import test from 'node:test'
import { validateManifest } from '../src/v3/index.ts'
import fan from '../../../examples/widget-v3/fan.ts'
import climate from '../../../examples/widget-v3/climate.ts'

const find = (node, test, out = []) => {
  if (node && typeof node === 'object') { if (test(node)) out.push(node); for (const value of Object.values(node)) find(value, test, out) }
  return out
}

test('Fan and Climate keep v2 footprints, now in ranges (doc 36), and validate as v3 packages (HAK-311)', () => {
  for (const [widget, footprints] of [[fan, ['1x1', '2x1', '2x2..2x4', '3x1..6x1']], [climate, ['4x2..6x3', '4x4..6x6', '2x1', '2x2']]]) {
    assert.deepEqual(validateManifest(widget), [], widget.key)
    assert.deepEqual(widget.layouts.map(layout => layout.footprint).sort(), [...footprints].sort())
  }
  // The fan's glyph turns while it is on, and its drawer offers speed, oscillation, presets and direction.
  assert.ok(find(fan.layouts, node => node.type === 'icon' && node.spin?.ref === 'fan.isOn').length > 0)
  const rows = find(fan.drawer, node => typeof node.kind === 'string').map(node => node.kind)
  for (const kind of ['toggle', 'level', 'choice']) assert.ok(rows.includes(kind), kind)
})

test('an icon spin is read as a boolean like the rest of a layout (HAK-311)', () => {
  const spun = structuredClone(fan)
  find(spun.layouts, node => node.type === 'icon' && node.spin).forEach(node => { node.spin = { ref: 'fan.speed' } })
  assert.equal(validateManifest(spun)[0]?.code, 'FIELD_TYPE')
})
