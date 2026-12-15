import assert from 'node:assert/strict'
import { test } from 'node:test'
import { validateManifest } from '@haku/contracts/v3'
import nowPlaying from '../../../examples/widget-v3/now-playing.ts'

const codes = manifest => validateManifest(manifest).map(d => d.code + ' ' + d.path)
const cover = (root, presents = [{ event: 'media.playing', input: 'player' }], footprint = 'page') => ({
  formatVersion: 3, kind: 'widget', key: 'demo.cover', release: '1.0.0', title: 'Cover', settings: {},
  inputs: { player: { capability: 'media.playback.v1' }, light: { capability: 'light.power.v1' } }, presents,
  layouts: [{ footprint, root }],
})
const words = { type: 'text', text: { ref: '$event.source' } }

test('Now playing is a page widget and the media.playing cover', () => {
  assert.deepEqual(validateManifest(nowPlaying), [])
  assert.deepEqual(nowPlaying.presents, [{ event: 'media.playing', input: 'player' }])
})

test('a cover presents known event kinds once, filling an input of the event’s capability', () => {
  assert.deepEqual(codes(cover(words)), [])
  assert.deepEqual(codes(cover(words, [{ event: 'doorbell.rang', input: 'player' }])), ['EVENT_UNKNOWN /presents/0/event'])
  assert.deepEqual(codes(cover(words, [{ event: 'media.playing', input: 'light' }])), ['EVENT_INPUT /presents/0/input'])
  assert.deepEqual(codes(cover(words, [{ event: 'media.playing', input: 'speaker' }])), ['UNKNOWN_INPUT /presents/0/input'])
  assert.deepEqual(codes(cover(words, [{ event: 'media.playing', input: 'player' }, { event: 'media.playing', input: 'player' }])),
    ['EVENT_DUPLICATE /presents/1/event'])
  assert.deepEqual(codes(cover({ type: 'text', text: 'Tile' }, undefined, '4x2')), ['COVER_PAGE_ONLY /presents'])
})

test('$event and the host-owned nodes belong to covers only', () => {
  const hosted = { type: 'column', children: [{ type: 'countdown' }, { type: 'coverAction', command: 'dismiss', label: 'Dismiss' }] }
  assert.deepEqual(codes(cover(hosted)), [])
  const { presents: _unused, ...page } = cover(hosted)
  assert.deepEqual(codes(page), ['COVER_ONLY /layouts/0/root/children/0', 'COVER_ONLY /layouts/0/root/children/1'])
  assert.deepEqual(codes({ ...page, layouts: [{ footprint: 'page', root: words }] }), ['SCOPE_INVALID /layouts/0/root/text'])
  assert.deepEqual(codes(cover({ type: 'text', text: { ref: '$event.payload' } })), ['FIELD_MISSING /layouts/0/root/text'])
})
