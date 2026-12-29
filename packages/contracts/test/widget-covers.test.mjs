import assert from 'node:assert/strict'
import test from 'node:test'
import { validateManifest } from '../src/widgets/index.ts'
import blind from '../../../examples/widgets/blind.ts'
import cover from '../../../examples/widgets/cover.ts'
import garage from '../../../examples/widgets/garage.ts'

const ref = ref => ({ ref })
const find = (node, test, out = []) => {
  if (node && typeof node === 'object') { if (test(node)) out.push(node); for (const value of Object.values(node)) find(value, test, out) }
  return out
}

test('Blind, Cover and Garage door come in their chosen sizes (HAK-814) and validate as packages (HAK-310)', () => {
  for (const [widget, footprints] of [[blind, ['2x2, 2x3, 2x4, 2x5, 2x6']], [cover, ['2x2', '4x1, 5x1']], [garage, ['2x2', '4x1, 5x1']]]) {
    assert.deepEqual(validateManifest(widget), [], widget.key)
    assert.deepEqual(widget.layouts.map(layout => layout.footprint), footprints)
  }
  // Garage door is amber while open, its moving chip carries the position ring, and its state line reads elapsed time.
  assert.ok(garage.layouts.every(layout => layout.attention?.[0]?.equals === 'open'))
  assert.ok(find(garage, node => node.type === 'disc' && node.ring?.ref === 'cover.position').length > 0)
  assert.ok(find(garage, node => node.type === 'value' && node.direction === 'since').length > 0)
  // Cover's Stop buttons are lit filled buttons in the arrow's place.
  assert.ok(find(cover, node => node.type === 'button' && node.action.name === 'stop').every(node => node.look === 'accent' && node.shape))
})

test('attention, ring, button shapes and elapsed values are checked like the rest of a layout (HAK-310)', () => {
  const layout = structuredClone(garage.layouts[0])
  layout.attention = [{ field: ref('cover.nope'), equals: 'open' }]
  const issues = validateManifest({ ...garage, layouts: [layout] })
  assert.equal(issues[0]?.code, 'FIELD_MISSING')
  assert.equal(issues[0]?.path, '/layouts/0/attention/0/field')
  const ring = structuredClone(garage)
  find(ring, node => node.type === 'disc' && node.ring).forEach(node => { node.ring = ref('cover.state') })
  assert.equal(validateManifest(ring)[0]?.code, 'FIELD_TYPE')
  const shaped = structuredClone(cover)
  find(shaped, node => node.type === 'button').forEach(node => { node.shape = 'square' })
  assert.equal(validateManifest(shaped)[0]?.code, 'INVALID_SHAPE')
  const elapsed = structuredClone(garage)
  find(elapsed, node => node.type === 'value' && node.direction === 'since').forEach(node => { node.value = ref('cover.position') })
  assert.equal(validateManifest(elapsed)[0]?.code, 'FIELD_TYPE')
  // Without a direction a duration is a number, and only a duration has one (HAK-707).
  const change = edit => { const copy = structuredClone(garage); find(copy, node => node.direction === 'since').forEach(edit); return validateManifest(copy)[0]?.code }
  assert.equal(change(node => { delete node.direction }), 'FIELD_TYPE')
  assert.equal(change(node => { delete node.direction; node.value = ref('cover.position') }), undefined)
  assert.equal(change(node => { node.format = 'time' }), 'DURATION_FORMAT')
})
