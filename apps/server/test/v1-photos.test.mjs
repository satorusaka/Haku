// A Photos background through the whole server path (HAK-543): pick from a connection, keep its photo list, show it.
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { test } from 'node:test'
import { photoPageSchema, photoPlaylistSchema, photoPreviewSchema, v1RuntimeSettingsSchema } from '@haku/contracts'
import { sha256 } from '@haku/extension-host/release'
import pg from 'pg'
import sharp from 'sharp'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database } from '../src/v1/database.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { HttpReadError } from '../src/v1/modules/integrations/bounded-http.ts'
import { readSettingsVersions } from '../src/v1/modules/displays/settings.ts'
import { createIntegrationLifecycle } from '../src/v1/modules/integrations/lifecycle.ts'
import { seedBuiltins } from '../src/v1/modules/widgets/builtins.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'
import { githubExtensions } from '../test-support/fake-github-extensions.mjs'
import { pairDisplay } from '../test-support/pairing.mjs'

const origin = 'https://haku.test'
const database = process.env.HAKU_V1_TEST_DATABASE_URL
const password = 'test-only-photos-password'
const key = 'made-up-key-4f1c9a'
const repository = 'example-public/photos'
const jsonBytes = value => Buffer.from(JSON.stringify(value))
const fromFile = bytes => ({ type: 'file', size: bytes.length, encoding: 'base64', content: bytes.toString('base64') })

// The photos the service holds are the module's to fetch, so a test can change them.
const code = `
const image = (ctx, path) => ({ url: 'https://photos.example.com/' + path, headers: { 'x-api-key': ctx.secret('key') } })
const list = async (ctx, path) => (await ctx.fetch('https://photos.example.com/' + path)).json()
const photo = (ctx, { id, ...rest }) => ({ id, width: 1600, height: 1200, ...rest, image: image(ctx, 'full/' + id) })
globalThis.__module = {
  catalog: () => [], refresh: () => [],
  browse: ctx => ({ collections: [{ kind: 'album', id: 'a1', label: 'Holidays', count: 3, path: 'album/a1', thumbnail: image(ctx, 'small/a1') }], photos: [{ id: 'p1', image: image(ctx, 'small/p1'), takenAt: '2025-07-01T10:00:00' }] }),
  search: (ctx, { query }) => ({ photos: [{ id: 'p2', label: query, image: image(ctx, 'small/p2') }] }),
  resolve: async (ctx, { picks, today }) => {
    const albums = await list(ctx, 'albums?today=' + today)
    if (albums.busy) throw new Error('The service is busy.')
    return {
      photos: picks.flatMap(pick => pick.kind === 'photo' ? [photo(ctx, { id: pick.id })] : (albums[pick.id] ?? []).map(item => photo(ctx, item))),
      missing: picks.filter(pick => pick.kind === 'album' && !albums[pick.id]),
    }
  },
}`

function githubFixture() {
  const files = new Map([[`/repos/${repository}`, { id: 404, full_name: repository, private: false, default_branch: 'main' }], [`/repos/${repository}/releases?per_page=30`, []]])
  for (const [version, picks] of [['1.0.0', ['album', 'favourites', 'photo']], ['1.1.0', ['album', 'photo']], ['1.2.0', ['favourites', 'photo']]]) {
    const moduleBytes = Buffer.from(code + `\n// ${version}`)
    const sha = randomBytes(20).toString('hex')
    const manifest = {
      formatVersion: 1, id: 'example.photos', title: 'Example Photos', repository, version, compatibility: { serverMajor: 1 }, widgets: [], capabilities: [],
      connection: { settings: [{ key: 'key', label: 'Key', secret: true }] },
      runtime: { module: { path: 'runtime/module.js', sha256: sha256(moduleBytes) }, refreshSeconds: 60, actions: false,
        network: [{ host: 'photos.example.com', purpose: 'Photos' }], sendTo: { key: ['photos.example.com'] }, photos: { picks, search: true } },
    }
    files.set(`/repos/${repository}/contents/runtime/module.js?ref=${sha}`, fromFile(moduleBytes))
    files.set(`/repos/${repository}/contents/haku-extension.json?ref=${sha}`, fromFile(jsonBytes(manifest)))
    files.set(`/repos/${repository}/git/ref/tags/v${version}`, { ref: `refs/tags/v${version}`, object: { type: 'commit', sha } })
  }
  return async path => {
    if (!files.has(path)) throw new HttpReadError('httpStatus', 404)
    return files.get(path)
  }
}

test('a Photos background lists its photos, shows them only on its own display and follows its collections', { skip: !database, timeout: 90_000 }, async t => {
  const suffix = randomBytes(8).toString('hex')
  const name = 'haku_photos_' + suffix
  const rolePassword = randomBytes(24).toString('hex')
  const directory = await mkdtemp(join(tmpdir(), 'haku-photos-'))
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  let pool, app, lifecycle
  t.after(async () => {
    await lifecycle?.close()
    await app?.close()
    await pool?.end()
    await rm(directory, { recursive: true, force: true })
    try { await dropTestDatabase(admin, name, name) } finally { await admin.end() }
  })
  await admin.query('CREATE DATABASE ' + name)
  await admin.query(`CREATE ROLE ${name} LOGIN PASSWORD '${rolePassword}'`)
  const url = new URL(database)
  url.pathname = '/' + name
  const migration = await acquireV1Database(url.href, 'migrate', () => {})
  try { await migrateV1Schema(migration.client, await readV1Migrations(), name) }
  finally { await migration.close() }
  url.username = name
  url.password = rolePassword
  pool = new pg.Pool({ connectionString: url.href })

  const day = number => `2025-07-0${number}T10:00:00Z`
  let albums = { a1: [{ id: 'p1', takenAt: day(1), album: 'Holidays', focus: { x: 0.2, y: 0.4 } }, { id: 'p3', takenAt: day(3) }, { id: 'p2', takenAt: day(2) }], b1: [{ id: 'q1', width: 1200, height: 1600 }] }
  const picture = await sharp({ create: { width: 1600, height: 1200, channels: 3, background: '#3366aa' } }).jpeg().toBuffer()
  const fetched = []
  let askedFor
  const respond = async request => {
    const { pathname: path, searchParams } = new URL(request.url)
    if (path === '/albums') askedFor = searchParams.get('today')
    if (path === '/albums') {
      await new Promise(resolve => setTimeout(resolve, 20))
      return { status: 200, headers: { 'content-type': 'application/json' }, body: jsonBytes(albums) }
    }
    assert.equal(request.headers['x-api-key'], key)
    fetched.push(path)
    return { status: 200, headers: { 'content-type': 'image/jpeg' }, body: picture }
  }
  lifecycle = createIntegrationLifecycle(pool, randomBytes(32), { runtimeTesting: { resolve: async () => ['8.8.8.8'], respond } })
  const setupCode = opaqueToken()
  app = createV1App(() => true, false, {
    pool, origin, cursorKey: randomBytes(32), integrations: lifecycle, photos: { directory, checkMs: 50 },
    setup: { digest: digestToken(setupCode), expiresAt: Date.now() + 600_000 }, extensions: githubExtensions(githubFixture()),
  })
  await lifecycle.start()
  let ownerCookie
  async function call(method, path, payload, status = 200, cookie = ownerCookie) {
    const response = await app.inject({ method, url: (path.startsWith('/api') ? '' : '/api/v1') + path, payload, headers: { origin, 'x-haku-widget-format': '1', ...(cookie ? { cookie } : {}) } })
    assert.equal(response.statusCode, status, method + ' ' + path + ' ' + response.body.slice(0, 500))
    return response
  }
  const body = async (...args) => (await call(...args)).json()
  const cookieOf = response => response.headers['set-cookie'].split(';')[0]
  async function until(poll) {
    for (let tick = 0; tick < 400; tick++) {
      const result = await poll()
      if (result) return result
      await sleep(25)
    }
    assert.fail('The expected state was not reached.')
  }
  ownerCookie = cookieOf(await call('POST', '/auth/bootstrap', { code: setupCode, username: 'Owner', password }, 201))
  const spaceId = (await body('GET', '/spaces')).items[0].id
  const invite = await body('POST', '/invitations', { spaceIds: [spaceId] }, 201)
  const editor = cookieOf(await call('POST', '/auth/invitations/redeem', { code: invite.code, username: 'Editor', password }, 201, ''))

  await call('POST', '/extensions/sources', { url: 'https://github.com/' + repository }, 201)
  const { version, manifestDigest, githubId, commit } = await body('GET', `/extensions/catalog/release?repository=${repository}&version=1.0.0`)
  const { extension } = await body('POST', '/extensions/installed', { repository, version, manifestDigest, githubId, commit, allowRuntime: true }, 201)
  const connection = await body('POST', '/integrations', { name: 'Our photos', kind: 'extension', endpoint: 'haku-runtime://example.photos', extensionId: extension.id, settings: { key } }, 201)

  // An Editor finds the source and looks through it. Thumbnails are Haku's own paths.
  await call('GET', '/photo-sources', undefined, 401, '')
  const [source] = await until(async () => { const { items } = await body('GET', '/photo-sources', undefined, 200, editor); return items[0]?.ready && items })
  assert.deepEqual(source, { integrationId: connection.id, name: 'Our photos', title: 'Example Photos', icon: null, ready: true, picks: ['album', 'favourites', 'photo'], search: true })
  // The Add widgets picker groups the Photos widget under the extension, for an Editor too.
  await call('GET', '/widget-integrations', undefined, 401, '')
  assert.deepEqual((await body('GET', '/widget-integrations', undefined, 200, editor)).items,
    [{ id: extension.id, title: 'Example Photos', icon: null, iconUrl: null, photos: true, capabilities: [], connections: [connection.id] }])
  const sourcePath = '/photo-sources/' + connection.id
  const page = photoPageSchema.parse(await body('GET', sourcePath + '/browse', undefined, 200, editor))
  assert.deepEqual([page.collections[0].label, page.collections[0].count, page.photos[0].id, page.photos[0].takenAt, page.next], ['Holidays', 3, 'p1', '2025-07-01T10:00:00', null])
  assert.ok(!JSON.stringify(page).includes('photos.example.com'))
  const thumbnail = await call('GET', page.photos[0].thumbnail, undefined, 200, editor)
  assert.equal(thumbnail.headers['content-type'], 'image/webp')
  assert.ok((await sharp(thumbnail.rawPayload).metadata()).width <= 480)
  await call('GET', page.photos[0].thumbnail, undefined, 401, '')
  await call('GET', sourcePath + '/thumbnails/' + 'A'.repeat(43), undefined, 404, editor)
  assert.equal((await body('GET', sourcePath + '/search?query=beach', undefined, 200, editor)).photos[0].label, 'beach')
  await call('GET', `/photo-sources/${randomUUID()}/browse`, undefined, 404, editor)

  // Studio shows a few of the photos a selection would play before it is saved, one of each shape, and what is gone.
  const album = (id, label) => ({ kind: 'album', id, label })
  const preview = async (picks, status = 200, cookie = editor) => body('POST', sourcePath + '/preview', { picks }, status, cookie)
  const looked = photoPreviewSchema.parse(await preview([album('a1', 'Holidays'), album('b1', 'Portraits'), album('gone', 'Venice')]))
  assert.deepEqual(looked.photos.map(({ width, height, focus }) => [width, height, focus]), [[1600, 1200, { x: 0.2, y: 0.4 }], [1200, 1600, undefined]])
  assert.deepEqual(looked.missing, [{ kind: 'album', id: 'gone' }])
  assert.deepEqual([looked.photos[0].album, looked.photos[0].takenAt], ['Holidays', day(1)], 'for a widget’s caption')
  assert.ok(!JSON.stringify(looked).includes('photos.example.com'))
  const large = await call('GET', looked.photos[0].image, undefined, 200, editor)
  assert.deepEqual([large.headers['content-type'], (await sharp(large.rawPayload).metadata()).width], ['image/webp', 1280])
  await call('GET', looked.photos[0].image, undefined, 401, '')
  // Blurred, for a filter to go over.
  assert.ok((await sharp((await call('GET', looked.photos[0].image + '?blur=100', undefined, 200, editor)).rawPayload).metadata()).width < 1280)
  await call('GET', looked.photos[0].image + '?blur=7', undefined, 400, editor)
  assert.deepEqual(looked.chosen, [])
  // Chosen photos come back by their ids too, so the picker can show the ones picked before.
  const single = photoPreviewSchema.parse(await preview([{ kind: 'photo', id: 'p1' }, { kind: 'photo', id: 'p2' }]))
  assert.deepEqual([single.photos.length, single.chosen.map(({ id }) => id)], [1, ['p1', 'p2']])
  assert.equal((await call('GET', single.chosen[1].thumbnail, undefined, 200, editor)).headers['content-type'], 'image/webp')
  // A page with many Photos widgets asks for them all at once, more than a module may have in flight.
  await Promise.all(Array.from({ length: 8 }, (_, index) => preview([album('a1', 'Holidays'), album('b' + index, 'Another')])))
  await preview([album('a1', 'Holidays')], 401, '')
  await preview([], 400)
  await preview([{ kind: 'person', id: 'x', label: 'X' }], 422)
  fetched.length = 0

  // The display-wide background: saving it is enough for the photos to be listed.
  const makeDisplay = async label => {
    const display = await body('POST', `/spaces/${spaceId}/displays`, { screen: { widthCssPx: 800, heightCssPx: 480 }, name: label }, 201)
    return { ...display, path: '/displays/' + display.id, cookie: cookieOf(await pairDisplay(app, { origin, ownerCookie, displayId: display.id })) }
  }
  const kitchen = await makeDisplay('Kitchen')
  const hall = await makeDisplay('Hall')
  const holidays = { type: 'photos', source: { integrationId: connection.id, show: 'collections', picks: [{ kind: 'album', id: 'a1', label: 'Holidays' }] }, order: 'newest' }
  async function setBackground(display, background, status = 200) {
    const { version: expectedVersion, settings } = await body('GET', display.path + '/settings', undefined, 200, editor)
    return body('PUT', display.path + '/settings', { expectedVersion, settings: { ...settings, background } }, status, editor)
  }
  const missing = await setBackground(kitchen, { ...holidays, source: { ...holidays.source, integrationId: randomUUID() } }, 422)
  assert.deepEqual(missing.issues.map(issue => [issue.path, issue.code]), [['/settings/background/source', 'PHOTO_SOURCE_MISSING']])
  assert.equal((await setBackground(kitchen, { ...holidays, source: { ...holidays.source, picks: [{ kind: 'person', id: 'x', label: 'X' }] } }, 422)).issues[0].code, 'PHOTO_PICK_UNKNOWN')
  // The far side of the date line, so the household's date is rarely the server's.
  await call('PUT', '/household/time-zone', { timeZone: 'Pacific/Kiritimati' })
  await setBackground(kitchen, { ...holidays, filter: { preset: 'dither', amount: 20, colors: 'key' } })
  assert.equal((await body('GET', kitchen.path + '/settings', undefined, 200, editor)).settings.background.filter.preset, 'dither')
  const runtime = async display => v1RuntimeSettingsSchema.parse(await body('GET', '/runtime/settings', undefined, 200, display.cookie))
  const listed = (display, count) => until(async () => { const { photos } = await runtime(display); return photos?.backgrounds[0]?.count === count && photos })
  const first = await listed(kitchen, 3)
  assert.equal(askedFor, new Date(Date.now() + 14 * 3_600_000).toISOString().slice(0, 10))
  assert.equal(first.backgrounds[0].pageId, null)
  const list = async (display, playlistId, order) =>
    photoPlaylistSchema.parse(await body('GET', `/runtime/photo-playlists/${playlistId}?order=${order}`, undefined, 200, display.cookie)).photos
  const { playlistId } = first.backgrounds[0]
  const newest = await list(kitchen, playlistId, 'newest')
  assert.deepEqual(newest.map(photo => photo.takenAt), [day(3), day(2), day(1)])
  assert.deepEqual((await list(kitchen, playlistId, 'oldest')).map(photo => photo.takenAt), [day(1), day(2), day(3)])
  assert.deepEqual([newest[2].album, newest[2].focus], ['Holidays', { x: 0.2, y: 0.4 }])
  assert.ok(!JSON.stringify(newest).includes('example.com'))

  // The photo itself, at the size the screen needs, fetched from the service once.
  const rendition = `/runtime/photos/${newest[0].id}/renditions/640?height=384`
  const shown = await call('GET', rendition, undefined, 200, kitchen.cookie)
  assert.match(shown.headers['cache-control'], /immutable/)
  assert.equal((await sharp(shown.rawPayload).metadata()).width, 640)
  await call('GET', rendition, undefined, 200, kitchen.cookie)
  assert.ok((await sharp((await call('GET', rendition + '&blur=100', undefined, 200, kitchen.cookie)).rawPayload).metadata()).width < 640)
  assert.equal(fetched.filter(path => path === '/full/p3').length, 1)
  // Another display can load neither the list nor its photos, and an Editor's session isn't a display.
  await call('GET', rendition, undefined, 404, hall.cookie)
  await call('GET', `/runtime/photo-playlists/${playlistId}`, undefined, 404, hall.cookie)
  await call('GET', rendition, undefined, 401, editor)

  // Two displays on the same selection share one list, whatever the label or order, each with its own shuffle.
  await setBackground(hall, { ...holidays, order: 'shuffle', source: { ...holidays.source, picks: [{ kind: 'album', id: 'a1', label: 'Trips' }] } })
  assert.equal((await listed(hall, 3)).backgrounds[0].playlistId, playlistId)
  await call('GET', rendition, undefined, 200, hall.cookie)
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM haku_v1.photo_playlists')).rows[0].n, 1)

  // A new photo in the album arrives with the hourly check. Nothing is asked before then.
  const due = () => pool.query("UPDATE haku_v1.photo_playlists SET next_check_at = statement_timestamp() WHERE next_check_at < 'infinity'")
  albums = { a1: [...albums.a1, { id: 'p4', takenAt: day(4) }] }
  await sleep(200)
  assert.equal((await runtime(kitchen)).photos.backgrounds[0].count, 3)
  await due()
  const second = await listed(kitchen, 4)
  assert.notEqual(second.version, first.version)
  assert.equal((await readSettingsVersions(pool, kitchen.id)).photosVersion, second.version, 'its stream says so')
  // An unchanged album doesn't bother the display, and a busy service keeps the photos it had.
  await due()
  await until(async () => (await pool.query("SELECT next_check_at > statement_timestamp() + interval '50 minutes' AS ok FROM haku_v1.photo_playlists")).rows[0].ok)
  assert.equal((await runtime(kitchen)).photos.version, second.version)
  albums = { busy: true }
  await due()
  await until(async () => (await pool.query('SELECT problem FROM haku_v1.photo_playlists')).rows[0].problem === 'The service is busy.')
  assert.equal((await runtime(kitchen)).photos.backgrounds[0].count, 4)
  albums = { a1: [{ id: 'p1' }] }

  // A page's own background joins once it is published. Chosen photos are listed once and never checked again.
  const draft = await body('GET', hall.path + '/draft', undefined, 200, editor)
  const chosen = { type: 'photos', source: { integrationId: connection.id, show: 'photos', picks: [{ kind: 'photo', id: 'p9' }, { kind: 'photo', id: 'p1' }] } }
  draft.configuration.pages[0].background = { ...chosen, source: { ...chosen.source, integrationId: randomUUID() } }
  await call('PUT', hall.path + '/draft', { expectedVersion: 0, configuration: draft.configuration }, 200, editor)
  const refused = await body('POST', hall.path + '/publications', { expectedVersion: 1, expectedRevisionId: null }, 422, editor)
  assert.deepEqual(refused.issues.map(issue => [issue.path, issue.code]), [['/configuration/pages/0/background/source', 'PHOTO_SOURCE_MISSING']])
  draft.configuration.pages[0].background = chosen
  await call('PUT', hall.path + '/draft', { expectedVersion: 1, configuration: draft.configuration }, 200, editor)
  assert.equal((await runtime(hall)).photos.backgrounds.length, 1)
  await call('POST', hall.path + '/publications', { expectedVersion: 2, expectedRevisionId: null }, 201, editor)
  const both = await until(async () => { const { photos } = await runtime(hall); const own = photos.backgrounds.find(item => item.pageId); return own?.count === 2 && { photos, own } })
  assert.equal(both.own.pageId, draft.configuration.pages[0].id)
  assert.equal((await pool.query("SELECT next_check_at = 'infinity' AS never FROM haku_v1.photo_playlists WHERE id = $1", [both.own.playlistId])).rows[0].never, true)

  // Photos widgets on the page join it, each with its own shuffle, sharing the list of anything that shows the same (HAK-548).
  await seedBuiltins(pool)
  const { rows: [{ id: definitionId }] } = await pool.query("SELECT id FROM haku_v1.widget_definitions WHERE key = 'haku.photos'")
  const { type: _, ...selection } = holidays
  const shows = { ...selection, interval: 300, order: 'shuffle', orientation: 'match' }
  const widgets = [shows, { ...shows, order: 'newest' }, null].map(photos => ({ id: randomUUID(), definitionId, settings: { photos, caption: true }, bindings: {} }))
  const [mine, again] = widgets
  draft.configuration.pages[0].widgets = widgets
  draft.configuration.pages[0].layouts.landscape.placements = widgets.map((widget, index) => ({ instanceId: widget.id, col: index * 2, row: 0, cols: 2, rows: 2 }))
  mine.settings.photos = { ...shows, source: { ...shows.source, picks: [{ kind: 'person', id: 'x', label: 'X' }] } }
  await call('PUT', hall.path + '/draft', { expectedVersion: 2, configuration: draft.configuration }, 200, editor)
  const { rows: [{ active: expectedRevisionId }] } = await pool.query('SELECT active_revision_id AS active FROM haku_v1.displays WHERE id = $1', [hall.id])
  const unknown = await body('POST', hall.path + '/publications', { expectedVersion: 3, expectedRevisionId }, 422, editor)
  assert.deepEqual(unknown.issues.map(issue => [issue.path, issue.code]), [['/configuration/pages/0/widgets/0/settings/photos/source/picks', 'PHOTO_PICK_UNKNOWN']])
  mine.settings.photos = shows
  await call('PUT', hall.path + '/draft', { expectedVersion: 3, configuration: draft.configuration }, 200, editor)
  await call('POST', hall.path + '/publications', { expectedVersion: 4, expectedRevisionId }, 201, editor)
  const tiled = (await runtime(hall)).photos
  assert.notEqual(tiled.version, both.photos.version)
  assert.equal(tiled.backgrounds.length, 2)
  assert.deepEqual(tiled.widgets.map(item => item.widgetId).sort(), [mine.id, again.id].sort())
  assert.ok(tiled.widgets.every(item => item.playlistId === playlistId && item.count > 0), 'the album the display shows too')
  const order = async widget => (await body('GET', `/runtime/photo-playlists/${playlistId}?order=shuffle${widget ? '&widget=' + widget : ''}`, undefined, 200, hall.cookie)).photos.map(item => item.id)
  await pool.query(`INSERT INTO haku_v1.photo_playlist_photos (playlist_id, photo_id, details) SELECT $1, id, '{}' FROM haku_v1.photos ON CONFLICT DO NOTHING`, [playlistId])
  const orders = await Promise.all([undefined, mine.id, again.id, ...Array.from({ length: 8 }, () => randomUUID())].map(order))
  assert.ok(new Set(orders.map(String)).size > 1, 'each its own order')
  assert.deepEqual(await order(mine.id), orders[1], 'that holds still')
  draft.configuration.pages[0].widgets = []
  draft.configuration.pages[0].layouts.landscape.placements = []
  await call('PUT', hall.path + '/draft', { expectedVersion: 4, configuration: draft.configuration }, 200, editor)
  const { rows: [{ active }] } = await pool.query('SELECT active_revision_id AS active FROM haku_v1.displays WHERE id = $1', [hall.id])
  await call('POST', hall.path + '/publications', { expectedVersion: 5, expectedRevisionId: active }, 201, editor)
  assert.deepEqual((await runtime(hall)).photos.widgets, [])

  // The connection can't be removed while displays show its photos, and an update can't drop what they show.
  assert.equal((await body('GET', `/integrations/${connection.id}/replacement`)).photoDisplays, 2)
  const inUse = await body('DELETE', '/integrations/' + connection.id, undefined, 409)
  assert.deepEqual(inUse.affectedDisplayIds, [kitchen.id, hall.id].sort())
  const extensionPath = '/extensions/installed/' + extension.id
  async function update(to, from, status = 200) {
    const staged = await body('GET', `${extensionPath}/release?version=${to}`)
    return body('PUT', extensionPath + '/release', { version: to, manifestDigest: staged.manifestDigest, githubId: staged.githubId, commit: staged.commit, allowRuntime: true, expectedVersion: from }, status)
  }
  const blocked = await update('1.2.0', '1.0.0', 409)
  assert.deepEqual([blocked.code, blocked.affectedDisplayIds], ['EXTENSION_UPDATE_BLOCKED', [kitchen.id, hall.id].sort()])
  // The Owner may go ahead once Studio has said whose photos stop (HAK-659).
  const { displays: losing } = await body('GET', extensionPath + '/update-impact?version=1.2.0')
  assert.deepEqual(losing.map(({ id, widgets, photos }) => [id, widgets, photos]).sort(), [kitchen, hall].map(({ id }) => [id, [], true]).sort())
  await update('1.1.0', '1.0.0')
  // The new release may name its images differently, so every list is asked for again, chosen photos too.
  await until(async () => (await pool.query("SELECT bool_and(resolved_from LIKE '%1.1.0') AS ok FROM haku_v1.photo_playlists")).rows[0].ok)

  // A background nobody shows any more takes its list and photos with it.
  await setBackground(kitchen, null)
  await setBackground(hall, { type: 'solid', color: '#101216' })
  assert.equal((await runtime(kitchen)).photos, undefined)
  assert.deepEqual((await pool.query('SELECT id FROM haku_v1.photo_playlists')).rows, [{ id: both.own.playlistId }])
  await call('GET', rendition, undefined, 404, kitchen.cookie)
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM haku_v1.photos')).rows[0].n, 2)
  await call('DELETE', hall.path, undefined, 204)
  assert.equal((await pool.query('SELECT (SELECT count(*) FROM haku_v1.photos) + (SELECT count(*) FROM haku_v1.photo_playlists) AS n')).rows[0].n, '0')
  await call('DELETE', '/integrations/' + connection.id, undefined, 204)
})
