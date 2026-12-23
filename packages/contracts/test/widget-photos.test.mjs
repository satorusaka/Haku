import assert from 'node:assert/strict'
import { test } from 'node:test'
import { v1ConfigurationSchema } from '@haku/contracts'
import { previewData, standardRegistry, validateManifest, validateSettings } from '@haku/contracts/widgets'

// HAK-548: the photos setting, the photo it gives a widget, and the page's own.
const codes = manifest => validateManifest(manifest).map(d => d.code + ' ' + d.path)
const text = value => ({ type: 'text', text: value })
const photos = { kind: 'photos', label: 'Photos', default: null }
const widget = (root, settings = { photos }, layout = {}) => ({
  formatVersion: 1, kind: 'widget', key: 'demo.photo', release: '1.0.0', title: 'Photo', inputs: {}, settings,
  layouts: [{ footprint: '4x4', root, ...layout }],
})
const selection = {
  source: { integrationId: '0197a0a4-6a1c-7000-8000-000000000001', show: 'collections', picks: [{ kind: 'album', id: 'a', label: 'Japan 2026' }] },
  order: 'shuffle', interval: 300, orientation: 'match',
}

test('a widget with a photos setting reads the photo it shows', () => {
  for (const field of ['date', 'place', 'album']) assert.deepEqual(codes(widget(text({ ref: '$photo.' + field }))), [], field)
  assert.deepEqual(codes(widget({ ...text('Here'), when: [{ field: { ref: '$photo.image' }, present: true }, { field: { ref: '$settings.photos' }, present: true }] })), [])
  assert.deepEqual(codes(widget(text({ ref: '$photo.place' }), {})), ['SCOPE_INVALID /layouts/0/root/text'])
  assert.deepEqual(codes(widget(text({ ref: '$photo.camera' }))), ['FIELD_MISSING /layouts/0/root/text'])
})

test('any widget reads what the page background shows', () => {
  assert.deepEqual(codes(widget({ ...text({ ref: '$background.photo.place' }), when: [{ field: { ref: '$background.photo' }, present: true }] }, {})), [])
  // Its picture is already behind the page.
  assert.deepEqual(codes(widget(text({ ref: '$background.photo.image' }), {})), ['FIELD_MISSING /layouts/0/root/text'])
})

test('the photo fills the tile, shaded only where the widget says', () => {
  const artwork = { image: { ref: '$photo.image' }, fill: 'image', scrim: [{ field: { ref: '$photo.place' }, present: true }] }
  assert.deepEqual(codes(widget(text('Here'), undefined, { artwork })), [])
  assert.deepEqual(codes(widget(text('Here'), {}, { artwork: { ...artwork, scrim: [{ field: { ref: '$settings.gone' }, present: true }] } })).length, 2)
  assert.deepEqual(codes(widget(text('Here'), undefined, { artwork: { ...artwork, scrim: [{ field: { ref: '$settings.gone' }, present: true }] } })),
    ['FIELD_MISSING /layouts/0/artwork/scrim/0/field'])
})

test('a package has one photos setting, empty until the Owner chooses', () => {
  assert.deepEqual(codes(widget(text('Here'), { photos, more: photos })), ['PHOTOS_SETTING /settings/more'])
  assert.ok(codes(widget(text('Here'), { photos: { ...photos, default: selection } })).length)
  const manifest = widget(text('Here'))
  assert.deepEqual(validateSettings(manifest, { photos: selection }), [])
  assert.deepEqual(validateSettings(manifest, { photos: null }), [])
  for (const wrong of ['album', { ...selection, interval: 1 }, { ...selection, dim: 20 }]) assert.equal(validateSettings(manifest, { photos: wrong }).length, 1)
})

test('a display document keeps a widget\'s photo selection', () => {
  const setting = v1ConfigurationSchema.shape.pages.element.shape.widgets.element.shape.settings
  assert.deepEqual(setting.parse({ photos: selection, caption: true }), { photos: selection, caption: true })
  assert.equal(setting.safeParse({ photos: { source: selection.source, more: true } }).success, false)
})

test('a preview shows photos as chosen', () => {
  assert.deepEqual(validateSettings(widget(text('Here')), previewData(widget(text('Here')), '4x4', standardRegistry).settings), [])
  assert.ok(previewData(widget(text('Here')), '4x4', standardRegistry).settings.photos)
  assert.equal(previewData(widget(text('Here'), {}), '4x4', standardRegistry).settings.photos, undefined)
})

test('a tap shows the next photo only on a tile that draws one (HAK-566)', () => {
  const artwork = { image: { ref: '$photo.image' }, fill: 'image', tap: 'next' }
  assert.deepEqual(codes(widget(text('Here'), { photos }, { artwork })), [])
  assert.deepEqual(codes(widget(text('Here'), { photos }, { artwork: { ...artwork, fill: 'tint' } })), ['ARTWORK_TAP /layouts/0/artwork/tap'])
  const cover = { ...widget(text('Here'), {}, { artwork: { ...artwork, image: { ref: 'player.artwork' } } }), inputs: { player: { capability: 'media.playback.v1' } } }
  assert.deepEqual(codes(cover), ['ARTWORK_TAP /layouts/0/artwork/tap'])
})
