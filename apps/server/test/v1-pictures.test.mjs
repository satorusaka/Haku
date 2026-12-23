import assert from 'node:assert/strict'
import test from 'node:test'
import sharp from 'sharp'
import { HttpReadError } from '../src/v1/modules/integrations/bounded-http.ts'
import { v2StandardCapabilities } from '@haku/contracts'
import { createPictureCache, displayReport, pictureVersion, renderPicture, reportedPicture, spacePictureRoute } from '../src/v1/modules/runtime/pictures.ts'

const picture = (width, height) => sharp({ create: { width, height, channels: 3, background: { r: 200, g: 80, b: 40 } } }).png().toBuffer()
const resourceId = '00000000-0000-4000-8000-000000000001'

const media = v2StandardCapabilities['media.playback.v1'].report

test('displays get a versioned server path for media artwork, never the provider reference', () => {
  const report = { state: 'playing', title: 'Song', artwork: '/api/media_player_proxy/media_player.kitchen?cache=1' }
  const shown = displayReport(media, report, resourceId, true)
  assert.equal(shown.artwork, `/api/v1/runtime/pictures/${resourceId}?v=${pictureVersion(report.artwork)}`)
  assert.equal(shown.title, 'Song')
  assert.equal(displayReport(media, report, resourceId, false).artwork, null, 'connections that cannot serve pictures show none')
  assert.equal(displayReport(media, { ...report, artwork: null }, resourceId, true).artwork, null)
  assert.equal(Object.hasOwn(displayReport(media, { state: 'idle' }, resourceId, true), 'artwork'), false)
  assert.notEqual(pictureVersion('a'), pictureVersion('b'))
  const light = { isOn: true }
  assert.equal(displayReport(v2StandardCapabilities['light.power.v1'].report, light, resourceId, true), light)
  assert.equal(displayReport(undefined, light, resourceId, true), light)
})

test('an extension capability’s picture fields are served wherever they are, and only those', () => {
  const picture = { type: 'string', maxLength: 300, format: 'picture', nullable: true }
  const schema = { type: 'object', properties: {
    title: { type: 'string', maxLength: 300 }, still: picture,
    items: { type: 'array', maxItems: 4, items: { type: 'object', properties: { title: { type: 'string', maxLength: 300 }, poster: picture } } },
    faces: { type: 'map', maxEntries: 4, values: picture },
  } }
  const link = name => 'http://media.lan/' + name
  const report = { title: link('title'), still: link('still'), items: [{ title: 'One', poster: link('one') }, { title: 'Two', poster: null }, { title: 'Three', poster: '' }], faces: { sam: link('sam') } }
  const before = structuredClone(report)
  const shown = displayReport(schema, report, resourceId, true, spacePictureRoute('space'))
  const path = name => `/api/v1/spaces/space/pictures/${resourceId}?v=${pictureVersion(link(name))}`
  assert.deepEqual(shown, { title: link('title'), still: path('still'), items: [{ title: 'One', poster: path('one') }, { title: 'Two', poster: null }, { title: 'Three', poster: null }], faces: { sam: path('sam') } })
  assert.deepEqual(report, before, 'the report itself keeps its references')
  assert.equal(reportedPicture(schema, report, pictureVersion(link('one'))), link('one'))
  assert.equal(reportedPicture(schema, report, pictureVersion(link('sam'))), link('sam'))
  assert.equal(reportedPicture(schema, report, pictureVersion(link('title'))), undefined, 'text that isn’t a picture is never fetched')
  assert.equal(reportedPicture(schema, report, pictureVersion(link('gone'))), undefined)
})

test('a picture is re-encoded as WebP of at most 512 px, and anything else is refused', async () => {
  const rendered = await renderPicture(await picture(1200, 800))
  const metadata = await sharp(rendered).metadata()
  assert.deepEqual([metadata.format, metadata.width, metadata.height], ['webp', 512, 341])
  const small = await sharp(await renderPicture(await picture(100, 100))).metadata()
  assert.equal(small.width, 100, 'small pictures are not enlarged')
  assert.equal(await renderPicture(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>x')), undefined)
  assert.equal(await renderPicture(Buffer.from('not an image')), undefined)
  assert.equal(await renderPicture(Buffer.from('<!doctype html><html><body>Sign in</body></html>')), undefined)
})

test('the picture cache shares fetches, keeps recent pictures and forgets them after an hour', async () => {
  let clock = 0
  const cache = createPictureCache(() => clock)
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

  for (let index = 0; index < 260; index++) await cache.get(resourceId, 'ref' + index, fetch, signal)
  assert.equal(cache.size.entries, 256)
  assert.equal(await cache.get(resourceId, 'missing', async () => undefined, signal), undefined)
  assert.equal(await cache.get(resourceId, 'failing', async () => { throw new Error('offline') }, signal), undefined)
  assert.equal(await cache.get(resourceId, 'junk', async () => Buffer.from('junk'), signal), undefined)
})

test('a cover that fails is fetched again when next asked for, and each reason is reported once', async () => {
  const reports = []
  const cache = createPictureCache(() => 0, (id, reason) => reports.push([id, reason]))
  const signal = AbortSignal.timeout(5000)
  const image = await picture(64, 64)
  const early = async () => { throw new HttpReadError('httpStatus', 500) }
  assert.equal(await cache.get(resourceId, 'a', early, signal), undefined)
  assert.equal(await cache.get(resourceId, 'a', early, signal), undefined)
  assert.deepEqual(reports, [[resourceId, 'HTTP 500']], 'a display asking again does not repeat the report')
  assert.equal(await cache.get(resourceId, 'a', async () => Buffer.alloc(0), signal), undefined)
  assert.equal(await cache.get(resourceId, 'a', async () => undefined, signal), undefined)
  assert.equal(await cache.get(resourceId, 'a', async () => { throw new Error('http://ha.local/?token=secret') }, signal), undefined)
  assert.deepEqual(reports.slice(1).map(([, reason]) => reason), ['not a readable image (0 bytes)', 'not available from the connection', 'fetch failed'])
  assert.ok(await cache.get(resourceId, 'a', async () => image, signal))
  assert.equal(await cache.get(resourceId, 'b', early, signal), undefined)
  assert.equal(reports.length, 5, 'a later song that fails is reported')
})
