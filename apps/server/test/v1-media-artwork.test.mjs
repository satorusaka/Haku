import assert from 'node:assert/strict'
import test from 'node:test'
import sharp from 'sharp'
import { artworkPath, artworkVersion, createArtworkCache, displayReport, renderArtwork } from '../src/v1/modules/runtime/artwork.ts'

const picture = (width, height) => sharp({ create: { width, height, channels: 3, background: { r: 200, g: 80, b: 40 } } }).png().toBuffer()
const resourceId = '00000000-0000-4000-8000-000000000001'

test('displays get a versioned server path for media artwork, never the provider reference', () => {
  const report = { state: 'playing', title: 'Song', artwork: '/api/media_player_proxy/media_player.kitchen?cache=1' }
  const shown = displayReport('media.playback.v1', report, resourceId, true)
  assert.equal(shown.artwork, `/api/v1/runtime/media-artwork/${resourceId}?v=${artworkVersion(report.artwork)}`)
  assert.equal(shown.artwork, artworkPath(resourceId, report.artwork))
  assert.equal(shown.title, 'Song')
  assert.equal(displayReport('media.playback.v1', report, resourceId, false).artwork, null, 'connections that cannot serve artwork show none')
  assert.equal(displayReport('media.playback.v1', { ...report, artwork: null }, resourceId, true).artwork, null)
  assert.notEqual(artworkVersion('a'), artworkVersion('b'))
  const light = { isOn: true }
  assert.equal(displayReport('light.power.v1', light, resourceId, true), light)
})

test('artwork is re-encoded as WebP of at most 512 px, and anything else is refused', async () => {
  const rendered = await renderArtwork(await picture(1200, 800))
  const metadata = await sharp(rendered).metadata()
  assert.deepEqual([metadata.format, metadata.width, metadata.height], ['webp', 512, 341])
  const small = await sharp(await renderArtwork(await picture(100, 100))).metadata()
  assert.equal(small.width, 100, 'small pictures are not enlarged')
  assert.equal(await renderArtwork(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>x')), undefined)
  assert.equal(await renderArtwork(Buffer.from('not an image')), undefined)
})

test('the artwork cache shares fetches, keeps recent pictures and forgets them after an hour', async () => {
  let clock = 0
  const cache = createArtworkCache(() => clock)
  const image = await picture(64, 64)
  let fetches = 0
  const fetch = async () => { fetches++; return image }
  const signal = AbortSignal.timeout(5000)
  const [first, second] = await Promise.all([cache.get(resourceId, 'a', fetch, signal), cache.get(resourceId, 'a', fetch, signal)])
  assert.equal(fetches, 1)
  assert.equal(first, second)
  assert.equal(await cache.get(resourceId, 'a', fetch, signal), first)
  assert.equal(fetches, 1)
  clock += 60 * 60 * 1000
  await cache.get(resourceId, 'a', fetch, signal)
  assert.equal(fetches, 2)

  for (let index = 0; index < 70; index++) await cache.get(resourceId, 'ref' + index, fetch, signal)
  assert.equal(cache.size.entries, 64)
  assert.equal(await cache.get(resourceId, 'missing', async () => undefined, signal), undefined)
  assert.equal(await cache.get(resourceId, 'failing', async () => { throw new Error('offline') }, signal), undefined)
  assert.equal(await cache.get(resourceId, 'junk', async () => Buffer.from('junk'), signal), undefined)
})
