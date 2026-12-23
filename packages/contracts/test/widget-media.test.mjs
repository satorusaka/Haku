import assert from 'node:assert/strict'
import test from 'node:test'
import { validateManifest, widgetFootprintCovers } from '../src/widgets/index.ts'
import media from '../../../examples/widgets/media.ts'

const find = (node, test, out = []) => {
  if (node && typeof node === 'object') { if (test(node)) out.push(node); for (const value of Object.values(node)) find(value, test, out) }
  return out
}
const layout = footprint => media.layouts.find(item=>widgetFootprintCovers(item.footprint,footprint))

test('Media keeps every v2 footprint, adds 3x3 and 3x6, covers ranges around them (doc 36), and validates as a package (HAK-312)', () => {
  assert.deepEqual(validateManifest(media), [])
  assert.deepEqual(media.layouts.map(item => item.footprint).sort(), ['2x2', '3x3', '3x5..3x8', '4x1..8x1', '4x2..8x2', '4x4..5x5', '4x6..5x8', '6x3..8x3', '6x4', '7x4..8x4'])
  // Titles slide when they overflow; the heading joins title and artist on one line.
  assert.ok(find(media.layouts, node => node.type === 'text' && node.overflow === 'marquee').length > 0)
  assert.ok(find(media.layouts, node => node.type === 'text' && Array.isArray(node.text?.parts)).length > 0)
  // The artwork tints every size while playing; 4×4 draws it full bleed.
  for (const item of media.layouts) assert.ok(item.artwork, item.footprint)
  assert.equal(layout('4x4').artwork.fill, 'image')
  // Seeking is on the bar where it shows times; 2×2 and 4×2 only show where the track is.
  for (const footprint of ['3x3', '3x6', '4x4', '6x3', '4x6']) assert.equal(find(layout(footprint), node => node.type === 'progress' && node.seek).length, 1, footprint)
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

test('an image draws only a field its capability marks as a picture', () => {
  const wrong = structuredClone(media)
  const pictures = find(wrong.layouts, node => node.type === 'image')
  assert.ok(pictures.length)
  pictures[0].source = { ref: pictures[0].source.ref.replace('artwork', 'title') }
  assert.deepEqual([...new Set(validateManifest(wrong).map(item => item.code))], ['PICTURE_FIELD'])
})

test('an image aspect is a ratio value: a number or "w:h", 1:10 to 10:1 (HAK-356)', () => {
  // Every cover that sizes itself from its stack is square.
  const covers = find(media.layouts, node => node.type === 'image' && node.aspect !== undefined)
  assert.ok(covers.length >= 4)
  for (const node of covers) assert.equal(node.aspect, 1)
  for (const aspect of [16 / 9, '16:9', '4:3', '1.5:1', 0.1]) {
    const copy = structuredClone(media)
    find(copy.layouts, node => node.type === 'image' && node.aspect !== undefined).forEach(node => { node.aspect = aspect })
    assert.deepEqual(validateManifest(copy), [], String(aspect))
  }
  for (const aspect of ['square', '16/9', '0:1', 0, -1, 11, '1:20']) {
    const copy = structuredClone(media)
    find(copy.layouts, node => node.type === 'image' && node.aspect !== undefined).forEach(node => { node.aspect = aspect })
    assert.ok(validateManifest(copy).length > 0, String(aspect))
  }
})
