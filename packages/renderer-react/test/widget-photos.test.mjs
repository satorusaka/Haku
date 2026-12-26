// HAK-548: the photo a widget shows and what it can read of it.
import test from 'node:test'
import assert from 'node:assert/strict'
import { register } from 'node:module'
register('./tsx-hooks.mjs', import.meta.url)
const { createElement } = await import('react')
const { renderToStaticMarkup } = await import('react-dom/server')
const { WidgetPage, WidgetPreview, Widget } = await import('../src/widgets/index.tsx')

const ref = name => ({ ref: name })
const present = name => ({ field: ref(name), present: true })
const manifest = layouts => ({
  formatVersion: 1, kind: 'widget', key: 'demo.photo', release: '1.0.0', title: 'Photo', inputs: {},
  settings: { photos: { kind: 'photos', label: 'Photos', default: null } }, layouts,
})
const caption = { type: 'column', children: ['place', 'date'].map(field => ({ type: 'text', text: ref('$photo.' + field) })) }
const tile = manifest([{ footprint: '4x4', artwork: { image: ref('$photo.image'), fill: 'image', scrim: [present('$photo.place')] }, root: caption }])
const wall = { type: 'column', children: [{ type: 'text', text: ref('$background.photo.place') }] }
const page = manifest([{ footprint: 'page', artwork: { image: ref('$photo.image'), fill: 'image', scrim: [{ any: [present('$photo.image'), present('$background.photo')] }] }, root: wall }])
const photo = { src: '/api/v1/runtime/photos/1/renditions/640', focus: { x: 0.25, y: 0.5 }, takenAt: '2026-04-08T23:30:00', place: 'Hokkaido' }
const env = { locale: 'en-GB', timeZone: 'America/New_York', theme: 'light', now: 0 }
const draw = (widget, footprint, props) => renderToStaticMarkup(createElement(Widget, { manifest: widget, footprint, resources: {}, env, ...props }))

test('a tile shows its photo around its focus, with the date where it was taken', () => {
  const html = draw(tile, '4x4', { photo })
  assert.match(html, /<img[^>]+src="\/api\/v1\/runtime\/photos\/1\/renditions\/640"[^>]+object-position:25% 50%/)
  assert.match(html, /Hokkaido/)
  assert.match(html, /8 April 2026/)
  assert.match(html, /data-paint="artwork"/)
})

test('the shade along the bottom shows only for a caption', () => {
  assert.match(draw(tile, '4x4', { photo }), /data-scrim="bottom"/)
  assert.match(draw(tile, '4x4', { photo: { src: photo.src } }), /data-scrim="none"/)
  assert.doesNotMatch(draw(tile, '4x4', {}), /hw-artwork/)
})

test('a page\'s own photo is drawn behind it by the host, or it shades the wallpaper photo', () => {
  assert.doesNotMatch(draw(page, 'page', { photo }), /<img/)
  assert.match(draw(page, 'page', { photo }), /data-scrim="bottom"/)
  assert.match(renderToStaticMarkup(createElement(WidgetPage, { manifest: page, footprint: 'page', resources: {}, env, photo })), /data-widget-background="photo"[^>]*><img[^>]+renditions\/640/)
  const behind = draw(page, 'page', { backgroundPhoto: photo })
  assert.doesNotMatch(behind, /<img/)
  assert.match(behind, /data-scrim="bottom"/)
  assert.match(behind, /data-theme="dark"/)
  assert.match(behind, /Hokkaido/)
  assert.doesNotMatch(draw(page, 'page', {}), /hw-artwork/)
})

test('Haku\'s Photos tile draws the widget\'s label over the photo when asked, with or without the date and place (HAK-727)', async () => {
  const { default: photos } = await import('../../../examples/widgets/photos.ts')
  const show = (settings, shown = photo) => draw(photos, '2x2', { photo: shown, settings: { label: 'On this day', photos: { source: 'x' }, ...settings } })
  const plain = show({}), labelled = show({ showLabel: true }), both = show({ showLabel: true, caption: true })
  const text = html => html.replace(/<[^>]+>/g, ' ')
  assert.doesNotMatch(text(plain), /On this day/)
  assert.match(plain, /data-scrim="none"/)
  assert.match(text(labelled), /On this day/)
  assert.doesNotMatch(text(labelled), /Hokkaido|2026/)
  assert.match(labelled, /data-scrim="bottom"/)
  assert.match(text(both), /On this day[^]*Hokkaido[^]*8 April 2026/)
  assert.equal(text(both).match(/Hokkaido/g).length, 1)
  assert.doesNotMatch(text(show({ caption: true })), /On this day/)
  assert.match(show({ showLabel: true }, { src: photo.src }), /data-scrim="bottom"/, 'a photo with no date or place')
  assert.match(show({ caption: true }, { src: photo.src }), /data-scrim="none"/)
  assert.doesNotMatch(text(draw(photos, '2x2', { settings: { label: 'On this day', showLabel: true } })), /On this day/, 'nothing chosen')
})

test('a preview shows a sample photo', () => {
  assert.match(renderToStaticMarkup(createElement(WidgetPreview, { manifest: tile, footprint: '4x4' })), /<img[^>]+src="data:image\/svg/)
})

test('a photo the tile may tap through has a button for the next one, while there is one (HAK-566)', () => {
  const tapped = manifest([{ ...tile.layouts[0], artwork: { ...tile.layouts[0].artwork, tap: 'next' } }])
  const nextPhoto = () => {}, active = { ...env, active: true }
  const button = /<button[^>]+aria-label="Next photo"/
  assert.match(draw(tapped, '4x4', { photo, nextPhoto, env: active }), button)
  assert.doesNotMatch(draw(tapped, '4x4', { photo, env: active }), button, 'one photo')
  assert.doesNotMatch(draw(tapped, '4x4', { nextPhoto, env: active }), button, 'nothing to show')
  assert.doesNotMatch(draw(tapped, '4x4', { photo, nextPhoto, env: active, variant: 'ambient' }), button, 'resting')
  assert.doesNotMatch(draw(tapped, '4x4', { photo, nextPhoto, env: { ...env, active: false } }), button, 'Studio')
  assert.doesNotMatch(draw(tile, '4x4', { photo, nextPhoto, env: active }), button, 'not asked for')
})

test('a photo someone tapped for fades in quickly (HAK-566)', () => {
  assert.match(draw(tile, '4x4', { photo: { ...photo, quick: true } }), /<img[^>]+data-quick/)
  assert.doesNotMatch(draw(tile, '4x4', { photo }), /data-quick/)
})
