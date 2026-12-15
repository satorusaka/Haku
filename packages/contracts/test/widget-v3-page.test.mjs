import assert from 'node:assert/strict'
import { test } from 'node:test'
import { v3PageZoom, validateManifest } from '@haku/contracts/v3'
import watchFace from '../../../examples/widget-v3/watch-face.ts'
import typographyClock from '../../../examples/widget-v3/typography-clock.ts'

const codes = manifest => validateManifest(manifest).map(d => d.code + ' ' + d.path)
const text = { type: 'text', text: 'Face' }
const face = (root, slots = { top: { accepts: ['text'] } }, layouts) => ({
  formatVersion: 3, kind: 'widget', key: 'demo.face', release: '1.0.0', title: 'Face', inputs: {}, settings: {}, slots,
  layouts: layouts ?? [{ footprint: 'page', root }],
})
const placed = { type: 'column', children: [{ type: 'slot', slot: 'top' }, text] }

test('the watch face publishes as a page in both orientations with two slots', () => {
  assert.deepEqual(validateManifest(watchFace), [])
  const pages = watchFace.layouts.filter(layout => layout.footprint === 'page')
  assert.deepEqual(pages.map(layout => layout.orientation), ['landscape', 'portrait'])
  assert.deepEqual(Object.keys(watchFace.slots), ['top', 'bottom'])
})

test('the Typography clock draws hours and minutes from the host clock on both page orientations', () => {
  assert.deepEqual(validateManifest(typographyClock), [])
  assert.deepEqual(typographyClock.layouts.map(layout => layout.footprint + '/' + layout.orientation), ['page/landscape', 'page/portrait'])
  assert.deepEqual(Object.keys(typographyClock.slots), ['top', 'bottom'])
  const marks = JSON.stringify(typographyClock.layouts.map(layout => layout.root))
  // Hours in the face's own ink, minutes in the key colour; Flex Heavy at a condensed width (round 1, option B).
  assert.match(marks, /"text":\{"ref":"\$clock.hours"\},"size":\d+,"paint":"ink"/)
  assert.match(marks, /"text":\{"ref":"\$clock.minutes"\},"size":\d+,"paint":"accent"/)
  assert.equal((marks.match(/"weight":860,"width":40/g) ?? []).length, 4)
})

test('page layouts take an orientation, once each', () => {
  assert.deepEqual(codes(face(placed)), [])
  const both = face(undefined, undefined, [{ footprint: 'page', orientation: 'landscape', root: placed }, { footprint: 'page', orientation: 'portrait', root: placed }])
  assert.deepEqual(codes(both), [])
  const twice = face(undefined, undefined, [{ footprint: 'page', root: placed }, { footprint: 'page', orientation: 'portrait', root: placed }])
  assert.deepEqual(codes(twice), ['DUPLICATE_FOOTPRINT /layouts/1/footprint'])
  const { slots: _unused, ...bare } = face(placed)
  const tile = { ...bare, layouts: [{ footprint: '4x2', orientation: 'portrait', root: text }] }
  assert.deepEqual(codes(tile), ['ORIENTATION_PAGE_ONLY /layouts/0/orientation'])
  assert.ok(codes({ ...tile, layouts: [{ footprint: 'pages', root: text }] }).length)
})

test('slots are declared, placed once in every page layout, and only on pages', () => {
  assert.deepEqual(codes(face({ type: 'slot', slot: 'bottom' })), ['SLOT_UNPLACED /layouts/0/root', 'SLOT_UNKNOWN /layouts/0/root/slot'])
  assert.deepEqual(codes(face(text)), ['SLOT_UNPLACED /layouts/0/root'])
  assert.deepEqual(codes(face({ type: 'column', children: [{ type: 'slot', slot: 'top' }, { type: 'slot', slot: 'top' }] })),
    ['SLOT_DUPLICATE /layouts/0/root/children/1'])
  // A slot in each fit alternative still counts once.
  assert.deepEqual(codes(face({ type: 'alternatives', children: [placed, { type: 'row', children: [{ type: 'slot', slot: 'top' }, text] }] })), [])
  const onTile = face(undefined, { top: { accepts: ['text'] } }, [{ footprint: '4x2', root: { type: 'slot', slot: 'top' } }])
  assert.deepEqual(codes(onTile), ['SLOT_PAGE_ONLY /layouts/0/root', 'SLOT_PAGE_ONLY /slots'])
  assert.ok(codes(face(placed, { top: { accepts: ['value'] } })).length)
  assert.ok(codes(face(placed, { top: { accepts: ['text', 'text'] } })).length)
})

test('a slot style reads $complication, and nothing else does', () => {
  const style = { type: 'row', children: [{ type: 'icon', name: { ref: '$complication.icon' } }, { type: 'text', text: { ref: '$complication.text' } },
    { type: 'text', text: { ref: '$complication.label' }, when: [{ field: { ref: '$complication.unavailable' }, equals: false }] }] }
  assert.deepEqual(codes(face({ type: 'column', children: [{ type: 'slot', slot: 'top', style }] })), [])
  assert.deepEqual(codes(face({ type: 'column', children: [{ type: 'slot', slot: 'top' }, { type: 'text', text: { ref: '$complication.text' } }] })),
    ['SCOPE_INVALID /layouts/0/root/children/1/text'])
  assert.deepEqual(codes(face({ type: 'slot', slot: 'top', style: { type: 'text', text: { ref: '$complication.inputs' } } })),
    ['FIELD_MISSING /layouts/0/root/style/text'])
  const control = { type: 'toggle', value: { ref: 'x.isOn' }, action: { input: 'x', name: 'setPower' }, arg: 'isOn', label: 'Power' }
  const withInput = { ...face({ type: 'slot', slot: 'top', style: control }), inputs: { x: { capability: 'light.power.v1' } } }
  assert.deepEqual(codes(withInput), ['NESTED_CONTROL /layouts/0/root/style'])
  assert.deepEqual(codes(face({ type: 'column', children: [{ type: 'slot', slot: 'top' }, { type: 'icon', name: { ref: '$complication.icon' } }] })),
    ['SCOPE_INVALID /layouts/0/root/children/1/name'])
})

test('a page scales its type to the display so the reference page would fit', () => {
  assert.equal(v3PageZoom(1180, 820), 100)
  assert.equal(v3PageZoom(820, 1180), 100)
  assert.equal(v3PageZoom(1180, 820, 75), 75)
  // The Pi's 860 × 480 panel is height-bound; a portrait 4:3 tablet is width-bound.
  assert.equal(v3PageZoom(860, 480), 58.54)
  assert.equal(v3PageZoom(768, 1024), 86.78)
  assert.equal(v3PageZoom(2360, 1640), 200)
})
