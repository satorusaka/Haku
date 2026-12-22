// Photo sources (HAK-542): a module offers photos to browse, search and resolve, and Haku fetches each one itself.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { v2StandardCapabilities } from '@haku/contracts'
import { runtimeDeclarationSchema } from '@haku/extension-host/registry'
import { connectRuntimeModule } from '../src/v1/modules/integrations/runtime/session.ts'

const key = 'made-up-key-4f1c9a'
const declare = (change = {}) => runtimeDeclarationSchema.parse({
  network: [{ host: 'photos.example.com', purpose: 'Photos' }], settings: [{ key: 'key', secret: true, sendTo: ['photos.example.com'] }], apiKey: 'key',
  photos: { picks: ['album', 'photo'], search: true }, ...change,
})
const photo = `(ctx, id) => ({ id, width: 4000, height: 3000, image: { url: 'https://photos.example.com/' + id, headers: { 'x-api-key': ctx.secret('key') } } })`

async function connect(t, handlers, { runtime = declare(), respond } = {}) {
  let ready
  const baseline = new Promise(resolve => { ready = resolve })
  const session = await connectRuntimeModule({
    integrationId: randomUUID(), generation: randomUUID(), endpoint: 'haku-runtime://photos', capabilities: v2StandardCapabilities, context: { settings: { key } },
  }, async update => { if (update.type === 'baseline.end') setImmediate(ready) }, {
    runtimeModules: new Map([['photos', { name: 'photos', code: `const photo = ${photo}; globalThis.__module = { catalog: () => [], refresh: () => [], ${handlers} }`, runtime, trustedCertificates: {} }]]),
    runtimeTesting: { refreshMs: 60_000, resolve: async () => ['8.8.8.8'], respond },
  })
  t.after(() => session.close())
  await Promise.race([baseline, session.closed.then(outcome => { throw new Error(`${outcome}: ${session.problem()}`) })])
  return session
}
const live = () => new AbortController().signal

test('browses a level of the source, dropping what Studio couldn’t show', { timeout: 20_000 }, async t => {
  const session = await connect(t, `browse: (ctx, { path, cursor }) => ({
    collections: [{ kind: 'album', id: 'a1', label: 'Holidays', count: 12, path: 'album/a1', group: 'Albums' }, { kind: 'person', id: 'p1', label: 'Not declared' }, { kind: 'album', id: 'a2' }],
    photos: [{ ...photo(ctx, 'one'), label: String(path) }], next: cursor === null ? 'more' : null,
  })`)
  const page = await session.photos.browse('album/a1', null)
  assert.deepEqual(page.collections, [{ kind: 'album', id: 'a1', label: 'Holidays', count: 12, path: 'album/a1', group: 'Albums' }])
  assert.equal(page.photos[0].label, 'album/a1')
  assert.equal(page.next, 'more')
  assert.equal((await session.photos.browse(null, 'more')).next, null)
  assert.match((await session.status()).logs.at(-1).message, /browse: .*person/)
})

test('resolves a large album in pages, once per photo', { timeout: 20_000 }, async t => {
  const session = await connect(t, `resolve: (ctx, { picks, cursor }) => {
    const start = Number(cursor ?? 0)
    return { photos: Array.from({ length: 500 }, (_, index) => photo(ctx, 'p' + (start + index))).concat(photo(ctx, 'p0')), next: start < 1000 ? String(start + 500) : null, missing: [{ kind: 'album', id: 'gone' }] }
  }`)
  const { photos, missing, truncated } = await session.photos.resolve([{ kind: 'album', id: 'a1' }, { kind: 'album', id: 'gone' }])
  assert.equal(photos.length, 1500)
  assert.equal(new Set(photos.map(item => item.id)).size, 1500)
  assert.deepEqual(missing, [{ kind: 'album', id: 'gone' }])
  assert.equal(truncated, false)
})

test('stops at 5,000 photos, and at a page that repeats', { timeout: 20_000 }, async t => {
  const session = await connect(t, `resolve: (ctx, { picks, cursor }) => {
    if (picks[0].id === 'loop') return { photos: [photo(ctx, 'a')], next: 'same' }
    const start = Number(cursor ?? 0)
    return { photos: Array.from({ length: 500 }, (_, index) => photo(ctx, 'p' + (start + index))), next: String(start + 500) }
  }`)
  const large = await session.photos.resolve([{ kind: 'album', id: 'all' }])
  assert.deepEqual([large.photos.length, large.truncated], [5000, true])
  await assert.rejects(session.photos.resolve([{ kind: 'album', id: 'loop' }]), /same page twice/)
})

test('a failing page fails the whole resolve, so a playlist is never cut short', { timeout: 20_000 }, async t => {
  const session = await connect(t, `resolve: (ctx, { cursor }) => { if (cursor) throw new Error('The server is busy.'); return { photos: [photo(ctx, 'a')], next: '2' } }`)
  await assert.rejects(session.photos.resolve([{ kind: 'album', id: 'a1' }]), /The server is busy\./)
})

test('fetches a photo over the response limit, with the key, from a reference kept across a restart', { timeout: 30_000 }, async t => {
  const large = Buffer.alloc(6 * 1024 * 1024, 7)
  const sent = []
  const respond = async request => {
    sent.push(request.headers['x-api-key'])
    return request.url.endsWith('/huge') ? { status: 200, headers: { 'content-type': 'image/jpeg' }, body: Buffer.alloc(26 * 1024 * 1024) }
      : { status: 200, headers: { 'content-type': request.url.endsWith('/text') ? 'text/plain' : 'image/jpeg' }, body: large }
  }
  const handlers = `resolve: ctx => ({ photos: ['big', 'huge', 'text'].map(id => photo(ctx, id)) })`
  const first = await connect(t, handlers, { respond })
  const { photos } = await first.photos.resolve([{ kind: 'photo', id: 'big' }])
  assert.ok(!JSON.stringify(photos).includes(key))
  first.close()
  const second = await connect(t, handlers, { respond })
  assert.equal((await second.photos.fetch(photos[0].image, live())).length, large.length)
  assert.deepEqual(sent, [key])
  assert.equal(await second.photos.fetch(photos[1].image, live()), undefined, 'over 25 MB')
  assert.equal(await second.photos.fetch(photos[2].image, live()), undefined, 'not an image')
})

test('a grid of thumbnails waits its turn instead of being refused', { timeout: 20_000 }, async t => {
  let open = 0
  let most = 0
  const respond = async () => {
    most = Math.max(most, ++open)
    await new Promise(resolve => setTimeout(resolve, 10))
    open--
    return { status: 200, headers: { 'content-type': 'image/webp' }, body: Buffer.from('x') }
  }
  const session = await connect(t, `resolve: ctx => ({ photos: Array.from({ length: 24 }, (_, index) => photo(ctx, 'p' + index)) })`, { respond })
  const { photos } = await session.photos.resolve([{ kind: 'album', id: 'a1' }])
  const images = await Promise.all(photos.map(item => session.photos.fetch(item.image, live())))
  assert.ok(images.every(Boolean))
  assert.ok(most <= 4, `${most} at once`)
})

test('search needs to be declared, and a module without photos has none', { timeout: 20_000 }, async t => {
  const session = await connect(t, `search: (ctx, { query }) => ({ photos: [{ ...photo(ctx, 'a'), label: query }] })`)
  assert.equal((await session.photos.search('beach', null)).photos[0].label, 'beach')
  const quiet = await connect(t, `search: () => ({ photos: [] })`, { runtime: declare({ photos: { picks: ['album'] } }) })
  await assert.rejects(quiet.photos.search('beach', null), /search/)
  assert.equal((await connect(t, '', { runtime: declare({ photos: undefined }) })).photos, undefined)
})
