import assert from 'node:assert/strict'
import test from 'node:test'
import { ModuleError, startModule } from 'haku-sdk/testing'
import type { ModuleRequest } from 'haku-sdk/testing'

const settings = { address: '192.168.1.20:2283', apiKey: 'made-up-key' }
const permissions = ['album.read', 'asset.read', 'asset.view', 'person.read', 'memory.read', 'tag.read']
const server = 'http://192.168.1.20:2283'

/** A photo as Immich 4 answers it, with only what the module could use. */
const asset = (id: string, change: object = {}) => ({
  id, type: 'IMAGE', visibility: 'timeline', isTrashed: false, isOffline: false, originalFileName: `${id}.jpg`,
  localDateTime: '2024-07-02T10:00:00.000Z', width: 1600, height: 1200,
  exifInfo: { city: 'Kyoto', state: 'Kyoto', country: 'Japan' }, people: [], ...change,
})
const found = (items: object[], nextPage: string | null = null) => ({ assets: { count: items.length, items, nextPage, nextCursor: null } })
const gone = (what: string) => Response.json({ message: `Not found or no ${what}.read access` }, { status: 400 })
const denied = (permission: string) => Response.json({ message: `Missing required permission: ${permission}` }, { status: 403 })

type Answers = Record<string, (request: ModuleRequest, body: any) => unknown>
const library: Answers = {
  'GET /server/version': () => ({ major: 4, minor: 0, patch: 1 }),
  'GET /api-keys/me': () => ({ permissions }),
  'GET /albums': () => [
    { id: 'a-old', albumName: 'Alps', albumThumbnailAssetId: 'p9', assetCount: 78, endDate: '2023-01-01T00:00:00.000Z' },
    { id: 'a-empty', albumName: 'Empty', albumThumbnailAssetId: null, assetCount: 0 },
    { id: 'a-new', albumName: 'Kyoto', albumThumbnailAssetId: 'p1', assetCount: 3, endDate: '2024-07-02T00:00:00.000Z' },
  ],
  'GET /albums/a-new': () => ({ id: 'a-new', albumName: 'Kyoto' }),
  'GET /people': () => ({ people: [{ id: 'mei', name: 'Mei', isHidden: false }, { id: 'nobody', name: null, isHidden: false }], hasNextPage: false }),
  'GET /people/mei': () => ({ id: 'mei', name: 'Mei' }),
  'GET /tags': () => [{ id: 't1', name: 'Travel', value: 'Travel' }, { id: 't2', name: 'Japan', value: 'Travel/Japan' }],
  'GET /tags/t2': () => ({ id: 't2', value: 'Travel/Japan' }),
  'GET /memories': () => [
    { type: 'on_this_day', assets: [asset('m1', { exifInfo: undefined }), asset('m2', { type: 'VIDEO' })] },
    { type: 'birthday', assets: [asset('m3')] },
  ],
  'POST /search/metadata': () => found([asset('p1'), asset('p2')]),
  'POST /search/random': () => [asset('r1'), asset('r2')],
  'GET /assets/p1': () => asset('p1'),
}
/** Immich with this library, changed for a test. An answer that isn't a Response is JSON; an unknown path is 404. */
const start = (change: Answers = {}, given: object = {}) => startAt('2026-12-22T04:00:00Z', 'UTC', change, given)
const startAt = (now: string, timeZone: string, change: Answers, given: object = {}) => startModule({
  settings: { ...settings, ...given }, now, timeZone,
  respond: async request => {
    const { pathname } = request.url
    const answer = { ...library, ...change }[`${request.method} ${pathname.replace(/^\/api/, '')}`]
    if (!answer) return Response.json({ message: `Cannot ${request.method} ${pathname}` }, { status: 404 })
    const value = answer(request, request.body && JSON.parse(request.body))
    return value instanceof Response ? value : Response.json(value)
  },
})
const rejectsKey = (work: Promise<unknown>, reason: string) =>
  assert.rejects(work, (error: unknown) => error instanceof ModuleError && error.keyRejected === reason)
const fails = (work: Promise<unknown>, message: RegExp) =>
  assert.rejects(work, (error: unknown) => error instanceof ModuleError && error.keyRejected === undefined && message.test(error.message))

test('connects with a key that has every permission photos need, and lists the library', async () => {
  await using module = await start()
  assert.deepEqual((await module.catalog()).map(({ key, capabilities }) => [key, capabilities]), [['library', ['haku.immich.library.v1']]])
  assert.ok(module.requests.every(({ url }) => url.origin === server))
  assert.equal(module.requests.find(({ url }) => url.pathname === '/api/api-keys/me')!.headers['x-api-key'], 'made-up-key')
})

test('accepts a key with all permissions', async () => {
  await using module = await start({ 'GET /api-keys/me': () => ({ permissions: ['all'] }) })
  await module.catalog()
})

test('names the permissions a key is missing', async () => {
  await using some = await start({ 'GET /api-keys/me': () => ({ permissions: permissions.filter(name => !['album.read', 'asset.view', 'tag.read'].includes(name)) }) })
  await rejectsKey(some.catalog(), 'Turn on album.read, asset.view and tag.read for this key.')
  await using one = await start({ 'GET /api-keys/me': () => ({ permissions: permissions.slice(1) }) })
  await rejectsKey(one.catalog(), 'Turn on album.read for this key.')
})

test('says when Immich doesn’t know the key, or takes a permission away later', async () => {
  await using unknown = await start({ 'GET /api-keys/me': () => Response.json({ message: 'Invalid API key' }, { status: 401 }) })
  await rejectsKey(unknown.catalog(), 'Immich doesn’t know this key.')
  await using later = await start({ 'GET /people': () => denied('person.read') })
  await rejectsKey(later.photos.browse(), 'Turn on person.read for this key.')
})

test('blames the server, not the key, when the address is wrong or Immich is old or busy', async () => {
  await using other = await start({ 'GET /server/version': () => new Response('<html>', { headers: { 'content-type': 'text/html' } }) })
  await fails(other.catalog(), /There’s no Immich server at this address\./)
  await using missing = await start({ 'GET /server/version': () => new Response('', { status: 404 }) })
  await fails(missing.catalog(), /There’s no Immich server at this address\./)
  await using old = await start({ 'GET /server/version': () => ({ major: 2, minor: 7, patch: 5 }) })
  await fails(old.catalog(), /Haku needs Immich 3 or later\. This server has 2\.7\.5\./)
  await using moved = await start({ 'GET /server/version': () => new Response('', { status: 301, headers: { location: 'https://photos.lan/' } }) })
  await fails(moved.catalog(), /This address forwards to another\. Use https:\/\/photos\.lan instead\./)
  await using busy = await start({ 'GET /api-keys/me': () => new Response('', { status: 503 }) })
  await fails(busy.catalog(), /Immich answered 503\./)
})

test('says it is Immich before there is a key, and what is wrong when it isn’t', async () => {
  await using module = await start()
  assert.equal(await module.identify('address'), 'Immich 4.0.1')
  assert.deepEqual(module.requests.map(({ url, headers }) => [url.pathname, headers['x-api-key']]), [['/api/server/version', undefined]])
  await using other = await start({ 'GET /server/version': () => new Response('<html>') })
  await fails(other.identify('address'), /There’s no Immich server at this address\./)
})

test('offers the library, albums newest first, named people and tags', async () => {
  const searches: object[] = []
  await using module = await start({ 'POST /search/metadata': (_, body) => { searches.push(body); return found([asset(body.isFavorite ? 'fav' : 'new')]) } })
  const { collections, photos, next } = await module.photos.browse()
  assert.deepEqual(collections.map(({ group, kind, id, label, count, path }) => [group, kind, id, label, count, path]), [
    ['Library', 'favourites', undefined, 'Favourites', undefined, 'favourites'],
    ['Library', 'on-this-day', undefined, 'On this day', undefined, 'on-this-day'],
    ['Library', 'all', undefined, 'All photos', undefined, 'all'],
    ['Albums', 'album', 'a-new', 'Kyoto', 3, 'album/a-new'],
    ['Albums', 'album', 'a-old', 'Alps', 78, 'album/a-old'],
    ['People', 'person', 'mei', 'Mei', undefined, 'person/mei'],
    ['Tags', 'tag', 't1', 'Travel', undefined, 'tag/t1'],
    ['Tags', 'tag', 't2', 'Travel/Japan', undefined, 'tag/t2'],
  ])
  assert.deepEqual([photos, next], [[], null])
  const covers = collections.map(({ thumbnail }) => thumbnail && typeof thumbnail === 'object' ? thumbnail.url.replace(`${server}/api`, '').split('?')[0] : undefined)
  assert.deepEqual(covers, ['/assets/fav/thumbnail', '/assets/m1/thumbnail', '/assets/new/thumbnail', '/assets/p1/thumbnail', '/assets/p9/thumbnail', '/people/mei/thumbnail', undefined, undefined])
  for (const body of searches) assert.deepEqual([(body as any).type, (body as any).visibility], ['IMAGE', 'timeline'])
  assert.equal(module.requests.find(({ url }) => url.pathname === '/api/memories')!.url.searchParams.get('for'), '2026-12-22')
})

test('gives long lists a page at a time', async () => {
  const albums = Array.from({ length: 450 }, (_, index) => ({ id: `a${index}`, albumName: `Album ${index}`, albumThumbnailAssetId: null, assetCount: 1 }))
  await using module = await start({
    'GET /albums': () => albums,
    'GET /people': ({ url }) => Number(url.searchParams.get('page')) === 1
      ? { people: Array.from({ length: 100 }, (_, index) => ({ id: `p${index}`, name: `Person ${index}` })), hasNextPage: true }
      : { people: [{ id: 'last', name: 'Last' }], hasNextPage: false },
  })
  const labels: string[] = []
  let cursor: string | null = null
  do {
    const page: Awaited<ReturnType<typeof module.photos.browse>> = await module.photos.browse(null, cursor)
    labels.push(...page.collections.map(({ label }) => label))
    cursor = page.next
  } while (cursor)
  assert.equal(labels.length, 3 + 450 + 101 + 2)
  assert.equal(new Set(labels).size, labels.length)
})

test('leaves shared albums out when they are off', async () => {
  // Studio asks for it on the Settings tab only, so a new connection hasn't chosen yet.
  for (const [sharedAlbums, isOwned] of [[undefined, null], [true, null], [false, 'true']] as const) {
    await using module = await start({}, sharedAlbums === undefined ? {} : { sharedAlbums })
    await module.photos.browse()
    assert.equal(module.requests.find(({ url }) => url.pathname === '/api/albums')!.url.searchParams.get('isOwned'), isOwned)
  }
})

test('looks inside a collection, a page at a time', async () => {
  await using module = await start({ 'POST /search/metadata': (_, body) => body.page === 1 ? found([asset('p1')], '2') : found([asset('p2')]) })
  const first = await module.photos.browse('album/a-new')
  assert.deepEqual(first.photos.map(({ id, width, height, takenAt }) => [id, width, height, takenAt]), [['p1', 1600, 1200, '2024-07-02T10:00:00.000']])
  assert.match((first.photos[0]!.image as { url: string }).url, /\/api\/assets\/p1\/thumbnail\?size=thumbnail$/)
  const second = await module.photos.browse('album/a-new', first.next)
  assert.deepEqual([second.photos[0]!.id, second.next], ['p2', null])
  const bodies = module.requests.filter(({ method }) => method === 'POST').map(({ body }) => JSON.parse(body!))
  assert.deepEqual(bodies.map(({ albumIds, page }) => [albumIds, page]), [[['a-new'], 1], [['a-new'], 2]])
  assert.deepEqual((await module.photos.browse('on-this-day')).photos.map(({ id }) => id), ['m1'])
})

test('resolves albums with their name, people, place and local time', async () => {
  await using module = await start({ 'POST /search/metadata': () => found([asset('p1', { people: [{ name: 'Mei', isHidden: false }, { name: '', isHidden: false }, { name: 'Secret', isHidden: true }] })]) })
  const { photos, missing } = await module.photos.resolve([{ kind: 'album', id: 'a-new' }])
  assert.deepEqual(missing, [])
  const { image, ...photo } = photos[0]!
  assert.deepEqual(photo, { id: 'p1', width: 1600, height: 1200, takenAt: '2024-07-02T10:00:00.000', place: 'Kyoto', album: 'Kyoto', people: ['Mei'] })
  assert.equal((image as { url: string }).url, `${server}/api/assets/p1/thumbnail?size=preview`)
})

test('asks for each kind of pick its own way', async () => {
  const searches: Record<string, unknown>[] = []
  await using module = await start({ 'POST /search/metadata': (_, body) => { searches.push(body); return found([asset(`s${searches.length}`)]) } })
  const { photos } = await module.photos.resolve([{ kind: 'favourites' }, { kind: 'person', id: 'mei' }, { kind: 'tag', id: 't2' }, { kind: 'on-this-day' }, { kind: 'all' }])
  assert.deepEqual(photos.map(({ id }) => id), ['s1', 's2', 's3', 'm1', 'r1', 'r2'])
  assert.deepEqual(searches.map(({ isFavorite, personIds, tagIds }) => ({ isFavorite, personIds, tagIds })), [
    { isFavorite: true, personIds: undefined, tagIds: undefined }, { isFavorite: undefined, personIds: ['mei'], tagIds: undefined }, { isFavorite: undefined, personIds: undefined, tagIds: ['t2'] },
  ])
  assert.ok(searches.every(({ type, visibility }) => type === 'IMAGE' && visibility === 'timeline'))
})

test('reads a large album in full and stays inside Haku’s limits', async () => {
  const people = ['Amelie', 'Benedikt', 'Charlotte', 'Dorothea', 'Emanuel', 'Friederike'].map(name => ({ name: `${name} van der Westhuizen`, isHidden: false }))
  const size = 200
  await using module = await start({
    'POST /search/metadata': (_, body) => found(Array.from({ length: size }, (_, index) => asset(`00000000-0000-4000-8000-${String(body.page * 1000 + index).padStart(12, '0')}`, { people })), body.page < 6 ? String(body.page + 1) : null),
  })
  assert.equal((await module.photos.resolve([{ kind: 'album', id: 'a-new' }])).photos.length, 6 * size)
})

test('takes a random few hundred from the whole library', async () => {
  let batch = 0
  await using module = await start({ 'POST /search/random': (_, body) => { batch++; return Array.from({ length: body.size }, (_, index) => asset(`${batch}-${index}`)) } })
  assert.equal((await module.photos.resolve([{ kind: 'all' }])).photos.length, 600)
})

test('says which picks are gone, and keeps the rest', async () => {
  await using module = await start({
    'GET /albums/gone': () => gone('album'), 'GET /people/gone': () => gone('person'), 'GET /tags/gone': () => gone('tag'), 'GET /assets/gone': () => gone('asset'),
    'GET /assets/trashed': () => asset('trashed', { isTrashed: true }), 'GET /assets/archived': () => asset('archived', { visibility: 'archive' }),
  })
  const picks = [{ kind: 'album', id: 'gone' }, { kind: 'person', id: 'gone' }, { kind: 'tag', id: 'gone' }]
  const collections = await module.photos.resolve([...picks, { kind: 'favourites' }])
  assert.deepEqual([collections.missing, collections.photos.map(({ id }) => id)], [picks, ['p1', 'p2']])
  const chosen = ['p1', 'gone', 'trashed', 'archived'].map(id => ({ kind: 'photo', id }))
  const { photos, missing } = await module.photos.resolve(chosen)
  assert.deepEqual([photos.map(({ id }) => id), missing], [['p1'], chosen.slice(1)])
})

test('never drops an album because Immich is busy', async () => {
  for (const change of [{ 'GET /albums/a-new': () => new Response('', { status: 502 }) }, { 'POST /search/metadata': () => new Response('', { status: 500 }) }] as Answers[]) {
    await using module = await start(change)
    await fails(module.photos.resolve([{ kind: 'album', id: 'a-new' }]), /Immich answered 50\d\./)
  }
})

test('leaves out videos, hidden photos and photos Immich hasn’t measured yet', async () => {
  await using module = await start({ 'POST /search/metadata': () => found([
    asset('video', { type: 'VIDEO' }), asset('locked', { visibility: 'locked' }), asset('offline', { isOffline: true }), asset('new', { width: null, height: null }), asset('fine'),
  ]) })
  assert.deepEqual((await module.photos.resolve([{ kind: 'favourites' }])).photos.map(({ id }) => id), ['fine'])
})

test('searches photos by what is in them', async () => {
  let asked: any
  await using module = await start({ 'POST /search/smart': (_, body) => { asked = body; return found([asset('beach')], '2') } })
  const page = await module.photos.search('beach at sunset')
  assert.deepEqual([page.photos.map(({ id }) => id), page.next], [['beach'], '2'])
  assert.deepEqual([asked.query, asked.type, asked.visibility, asked.page], ['beach at sunset', 'IMAGE', 'timeline', 1])
  await using off = await start({ 'POST /search/smart': () => Response.json({ message: 'Smart search is not enabled' }, { status: 400 }) })
  await fails(off.photos.search('beach'), /Turn on Smart Search in Immich to search photos\./)
})

const counted: Answers = {
  'GET /assets/statistics': () => ({ images: 48213, videos: 3127, total: 51340 }),
  'GET /server/storage': () => ({ diskAvailableRaw: 1_402_000_000_000, diskUsagePercentage: 64.2 }),
  'GET /users/me': () => ({ name: 'Mei' }),
  'POST /search/statistics': (_, body) => ({ total: Number(body.takenAfter.slice(5, 7)) }),
}
const report = async (module: Awaited<ReturnType<typeof start>>) => (await module.refresh(['library']))[0]!.value as any

test('counts the library, and the photos of the last twelve months', async () => {
  await using module = await start(counted)
  await module.catalog()
  const { early, late, ...rest } = await report(module)
  // Two of the three albums hold photos, and one of the two people has a name.
  assert.deepEqual(rest, { needs: null, owner: 'Mei', photos: 48213, videos: 3127, albums: 2, people: 1, month: 12, year: 78, free: 1.4, freeUnit: 'TB', usedShare: 64.2 })
  assert.equal([...early, ...late].map(({ label }) => label).join(''), 'JFMAMJJASOND')
  assert.deepEqual([early[0], late[5]], [{ label: 'J', count: 1, share: 1 / 12 }, { label: 'D', count: 12, share: 1 }])
  const statistics = module.requests.find(({ url }) => url.pathname === '/api/assets/statistics')!.url.searchParams
  assert.deepEqual([statistics.get('visibility'), statistics.get('isTrashed')], ['timeline', 'false'])
})

test('starts the year and its months where the household is', async () => {
  const asked: { takenAfter: string; takenBefore: string; type: string }[] = []
  await using module = await startAt('2026-12-31T17:00:00Z', 'Asia/Singapore', { ...counted, 'POST /search/statistics': (_, body) => { asked.push(body); return { total: 10 } } })
  await module.catalog()
  const { month, year, early, late } = await report(module)
  assert.deepEqual([month, year], [10, 10])
  assert.equal([...early, ...late].map(({ label }) => label).join(''), 'FMAMJJASONDJ')
  asked.sort((a, b) => a.takenAfter.localeCompare(b.takenAfter))
  assert.deepEqual([asked.length, asked[0]!.takenAfter, asked[11]!.takenAfter, asked[11]!.takenBefore],
    [12, '2026-01-31T16:00:00.000Z', '2026-12-31T16:00:00.000Z', '2027-01-31T16:00:00.000Z'])
  assert.ok(asked.every(({ type }) => type === 'IMAGE'))
})

test('says which permission the counts need, and keeps the connection working', async () => {
  await using module = await start({
    'GET /assets/statistics': () => denied('asset.statistics'), 'GET /server/storage': () => denied('server.storage'), 'GET /users/me': () => denied('user.read'),
  })
  await module.catalog()
  assert.deepEqual(await report(module), {
    needs: 'asset.statistics', photos: null, videos: null, albums: null, people: null, month: null, year: null, early: [], late: [], owner: null, free: null, freeUnit: null, usedShare: null,
  })
  assert.ok((await module.photos.browse()).collections.length > 0)
})

test('leaves out only the storage and name a key can’t see, and shows smaller disks in GB', async () => {
  await using some = await start({ ...counted, 'GET /server/storage': () => denied('server.storage'), 'GET /users/me': () => denied('user.read') })
  await some.catalog()
  const { needs, photos, free, freeUnit, owner } = await report(some)
  assert.deepEqual([needs, photos, free, freeUnit, owner], [null, 48213, null, null, null])
  await using disk = await start({ ...counted, 'GET /server/storage': () => ({ diskAvailableRaw: 59_747_602_432, diskUsagePercentage: 5.22 }) })
  await disk.catalog()
  const small = await report(disk)
  assert.deepEqual([small.free, small.freeUnit], [60, 'GB'])
})

test('an empty library has bars of nothing', async () => {
  await using module = await start({ ...counted, 'POST /search/statistics': () => ({ total: 0 }) })
  await module.catalog()
  const { early, late, month } = await report(module)
  assert.ok([...early, ...late].every(({ share }) => share === 0))
  assert.equal(month, 0)
})
