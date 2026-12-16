import assert from 'node:assert/strict'
import test from 'node:test'
import { validateManifest } from '../src/v3/index.ts'
import media from '../../../examples/widget-v3/media.ts'

const find = (node, test, out = []) => {
  if (node && typeof node === 'object') { if (test(node)) out.push(node); for (const value of Object.values(node)) find(value, test, out) }
  return out
}
const layout = footprint => media.layouts.find(item => item.footprint === footprint)

test('Media keeps every v2 footprint and validates as a v3 package (HAK-312)', () => {
  assert.deepEqual(validateManifest(media), [])
  assert.deepEqual(media.layouts.map(item => item.footprint).sort(), ['2x2', '4x1', '4x2', '4x4', '4x6', '6x3'])
  // Titles slide when they overflow; the heading joins title and artist on one line.
  assert.ok(find(media.layouts, node => node.type === 'text' && node.overflow === 'marquee').length > 0)
  assert.ok(find(media.layouts, node => node.type === 'text' && Array.isArray(node.text?.parts)).length > 0)
  // The artwork tints every size while playing; 4×4 draws it full bleed.
  for (const item of media.layouts) assert.ok(item.artwork, item.footprint)
  assert.equal(layout('4x4').artwork.fill, 'image')
  // Seeking is on the bar where it shows times; 2×2 and 4×2 only show where the track is.
  for (const footprint of ['4x4', '6x3', '4x6']) assert.equal(find(layout(footprint), node => node.type === 'progress' && node.seek).length, 1, footprint)
  for (const footprint of ['2x2', '4x2']) assert.equal(find(layout(footprint), node => node.type === 'progress' && node.seek).length, 0, footprint)
  // Volume is a groove with speaker ends; the glyph buttons reach past their drawn size.
  assert.ok(find(layout('6x3'), node => node.type === 'range' && node.track === 'groove' && node.ends).length === 1)
  assert.ok(find(media.layouts, node => node.type === 'button' && node.outset).length > 0)
})

test('a progress seek is checked like any action, and a join needs at least two parts (HAK-312)', () => {
  const wrongArg = structuredClone(media)
  find(wrongArg.layouts, node => node.type === 'progress' && node.seek).forEach(node => { node.seek.arg = 'volume' })
  assert.ok(validateManifest(wrongArg).length > 0)
  const lone = structuredClone(media)
  find(lone.layouts, node => node.type === 'text' && Array.isArray(node.text?.parts)).forEach(node => { node.text.parts = node.text.parts.slice(0, 1) })
  assert.ok(validateManifest(lone).length > 0)
})
