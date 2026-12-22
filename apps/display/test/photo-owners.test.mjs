import assert from 'node:assert/strict'
import { test } from 'node:test'
import { generateGrid, gridRect } from '@haku/contracts'
import { photosOnPage, photosShown } from '../src/photo-owners.ts'

const source = { integrationId: '0197a0a4-6a1c-7000-8000-000000000001', show: 'collections', picks: [{ kind: 'album', id: 'a', label: 'A' }] }
const photos = { source, order: 'shuffle', interval: 300, orientation: 'match' }
const wallpaper = { type: 'photos', ...photos, dim: 10, blur: 20 }
const packages = new Map([['photos', { layouts: [{ footprint: 'page' }], settings: { photos: { kind: 'photos', label: 'Photos', default: null } } }], ['clock', { layouts: [{ footprint: '2x2' }], settings: {} }], ['playing', { layouts: [{ footprint: 'page', background: { type: 'shader', preset: 'meshGradient' } }], settings: {} }]])
const widget = (id, definitionId, settings) => ({ id, definitionId, settings, bindings: {} })
const profile = generateGrid({ widthCssPx: 800, heightCssPx: 480 }, 100)
const place = (instanceId, col, cols, rows) => ({ instanceId, col, row: 0, cols, rows })
const home = { id: 'home', background: wallpaper, widgets: [widget('w1', 'photos', { photos }), widget('w2', 'photos', { photos: null }), widget('w3', 'clock', {}), widget('w4', 'photos', { photos })],
  layouts: { landscape: { placements: [place('w1', 0, 4, 2), place('w2', 4, 2, 2)] } } }
const frame = { id: 'frame', background: null, widgets: [widget('w5', 'photos', { photos })], fullPage: { instanceId: 'w5' }, layouts: { landscape: { placements: [] } } }
const sources = { version: '1', backgrounds: [{ pageId: null, playlistId: 'p0', version: 1, count: 3 }, { pageId: 'home', playlistId: 'p1', version: 2, count: 3 }],
  widgets: [{ widgetId: 'w1', playlistId: 'p1', version: 2, count: 3 }] }
const screen = { width: 800, height: 480 }
const shown = photosShown({ background: wallpaper, pages: [home, frame], packages, sources, orientation: 'landscape', screen, profileOf: () => profile })

test('backgrounds fill the screen and each placed photos widget its tile', () => {
  const { width, height } = gridRect(profile, place('w1', 0, 4, 2))
  assert.deepEqual(shown.map(({ owner, box, blur, list, widgetId }) => [owner, box, blur, list?.playlistId, widgetId]), [
    ['', screen, 20, 'p0', undefined], ['home', screen, 20, 'p1', undefined], ['w1', { width, height }, 0, 'p1', 'w1'], ['w5', screen, 0, undefined, 'w5'],
  ])
})

test('photos play for the page on screen: its background, or the display\'s, and its widgets', () => {
  assert.deepEqual(photosOnPage(home, packages), ['home', 'w1', 'w2', 'w3', 'w4'])
  assert.deepEqual(photosOnPage(frame, packages), ['', 'w5'])
  assert.deepEqual(photosOnPage(undefined, packages), [''], 'the display settings')
})

test('a page whose widget brings its own background rests the photos behind it (HAK-569)', () => {
  const playing = { ...frame, id: 'playing', background: wallpaper, widgets: [widget('w6', 'playing', {})], fullPage: { instanceId: 'w6' } }
  assert.deepEqual(photosOnPage(playing, packages), ['w6'])
})
