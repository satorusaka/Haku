import assert from 'node:assert/strict'
import { test } from 'node:test'
import { validateManifest } from '@haku/contracts/widgets'
import nowPlaying from '../../../examples/widgets/now-playing.ts'

const codes = manifest => validateManifest(manifest).map(d => d.code + ' ' + d.path)
const cover = (root, presents = [{ event: 'media.playing', input: 'player' }], footprint = 'page') => ({
  formatVersion: 1, kind: 'widget', key: 'demo.cover', release: '1.0.0', title: 'Cover', settings: {},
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

test('reactions: the integration caps displays, Spaces filter, and alarms reach everywhere (HAK-264)', async () => {
  const { effectiveReaction, reactionChangeIssue } = await import('@haku/contracts/widgets')
  const base = { kind: 'media.playing', sameSpace: true, hasCover: true, pageShowsResource: true }
  assert.equal(effectiveReaction(base), 'cover')
  assert.equal(effectiveReaction({ ...base, sameSpace: false }), 'off')
  assert.equal(effectiveReaction({ ...base, integration: 'off', display: 'cover' }), 'off', 'a display can’t turn a kind back up')
  assert.equal(effectiveReaction({ ...base, integration: 'rotate' }), 'rotate')
  assert.equal(effectiveReaction({ ...base, hasCover: false }), 'rotate', 'no cover widget: rotate to the page that shows it')
  assert.equal(effectiveReaction({ ...base, hasCover: false, pageShowsResource: false }), 'cover', 'else the plain cover')
  assert.equal(effectiveReaction({ ...base, display: 'rotate', pageShowsResource: false }), 'off')
  const smoke = { ...base, kind: 'safety.smoke', sameSpace: false, hasCover: false, pageShowsResource: false }
  assert.equal(effectiveReaction(smoke), 'cover')
  assert.equal(reactionChangeIssue('safety.smoke', 'off', 'editor').code, 'OWNER_ONLY')
  assert.equal(reactionChangeIssue('safety.smoke', 'rotate', 'owner').code, 'CRITICAL_COVER_ONLY')
  assert.equal(reactionChangeIssue('safety.smoke', 'off', 'owner'), undefined)
  assert.equal(reactionChangeIssue('media.playing', 'off', 'editor'), undefined)
})

test('opensCover names a host event kind and an input of its capability (HAK-417)', async () => {
  const media = (await import('../../../examples/widgets/media.ts')).default
  assert.deepEqual(validateManifest(media), [])
  const tile = modifier => ({ ...cover({ type: 'text', text: 'Art', modifiers: [modifier] }, undefined, '2x2'), presents: undefined })
  const { presents: _unused, ...plain } = tile({ op: 'opensCover', event: 'media.playing', input: 'player' })
  assert.deepEqual(codes(plain), [])
  const at = '/layouts/0/root/modifiers/0'
  const without = modifier => { const { presents: _p, ...rest } = tile(modifier); return codes(rest) }
  assert.deepEqual(without({ op: 'opensCover', event: 'doorbell.rang', input: 'player' }), ['EVENT_UNKNOWN ' + at + '/event'])
  assert.deepEqual(without({ op: 'opensCover', event: 'media.playing', input: 'speaker' }), ['UNKNOWN_INPUT ' + at + '/input'])
  assert.deepEqual(without({ op: 'opensCover', event: 'media.playing', input: 'light' }), ['EVENT_INPUT ' + at + '/input'])
})

test('publishing adds the built-in Now playing cover unless the display has its own (HAK-417)', async () => {
  const { withBuiltInCovers, withoutBuiltInCovers, isBuiltInCover } = await import('@haku/contracts')
  const base = { pages: [{ id: 'home', cover: undefined }], profiles: { landscape: {} } }
  const added = withBuiltInCovers(base, key => key === 'haku.now-playing' ? 'def-1' : undefined)
  const page = added.pages.at(-1)
  assert.equal(page.cover, 'media.playing')
  assert.ok(isBuiltInCover(page))
  assert.equal(page.widgets[0].definitionId, 'def-1')
  assert.equal(page.fullPage.instanceId, page.widgets[0].id)
  assert.deepEqual(Object.keys(page.layouts), ['landscape'])
  assert.deepEqual(withoutBuiltInCovers(added), base)
  assert.equal(withBuiltInCovers(base, () => undefined), base, 'not installed: nothing added')
  const own = { ...base, pages: [...base.pages, { id: 'mine', cover: 'media.playing' }] }
  assert.equal(withBuiltInCovers(own, () => 'def-1'), own, 'the display’s own cover wins')
})
