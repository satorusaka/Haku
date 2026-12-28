// Extensions that come with Haku (HAK-521): built from extensions/, stored at every start, and offered as built in.
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { sha256 } from '@haku/extension-host/release'
import pg from 'pg'
import { buildRelease } from '../../../packages/sdk/src/release-files.ts'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database, inV1Transaction } from '../src/v1/database.ts'
import { bundledExtensionsFolder, readBundledExtensions, syncBundledExtension } from '../src/v1/modules/extensions/bundled.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { activeCatalogIdentities, beginCatalogConnection, registerIntegration, replaceResourceCatalog } from '../src/v1/modules/integrations/catalog.ts'
import { integrationCredentialCipher } from '../src/v1/modules/integrations/credentials.ts'
import { createIntegrationLifecycle } from '../src/v1/modules/integrations/lifecycle.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'

const database = process.env.HAKU_V1_TEST_DATABASE_URL
const origin = 'https://haku.test'

test('each bundled extension’s built files match its source (run npm run haku -- build extensions/<name> after changing one)', async () => {
  for (const name of await readdir(bundledExtensionsFolder)) {
    const folder = new URL(`${name}/`, bundledExtensionsFolder)
    const { files } = await buildRelease(fileURLToPath(folder))
    for (const [path, bytes] of files) assert.equal(await readFile(new URL(path, folder), 'utf8'), bytes.toString(), `${name}/${path}`)
  }
})

test('the server reads every bundled extension it ships', async () => {
  const releases = await readBundledExtensions()
  assert.deepEqual(releases.map(({ manifest }) => manifest.id), ['haku.calendar-links', 'haku.feeds', 'haku.home-assistant', 'haku.immich', 'haku.open-meteo', 'haku.todoist'])
  assert.ok(releases.every(({ runtimeModule }) => runtimeModule))
})

const readWeather = async () => (await readBundledExtensions()).find(({ manifest }) => manifest.id === 'haku.open-meteo')

async function setup(t) {
  const suffix = randomBytes(8).toString('hex')
  const name = `haku_bundled_${suffix}`
  const role = `haku_bundled_serve_${suffix}`
  const password = randomBytes(24).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  const state = {}
  t.after(async () => {
    try {
      await state.app?.close()
      await state.integrations?.close()
      await state.pool?.end()
      await dropTestDatabase(admin, name, role)
    } finally { await admin.end() }
  })
  await admin.query(`CREATE DATABASE ${name}`)
  await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD '${password}'`)
  const url = new URL(database)
  url.pathname = '/' + name
  const migration = await acquireV1Database(url.href, 'migrate', () => {})
  try { await migrateV1Schema(migration.client, await readV1Migrations(), role) } finally { await migration.close() }
  url.username = role
  url.password = password
  const pool = state.pool = new pg.Pool({ connectionString: url.href })
  const secret = randomBytes(32)
  const integrations = state.integrations = createIntegrationLifecycle(pool, secret)
  const code = opaqueToken()
  const app = state.app = createV1App(() => true, false, { pool, origin, cursorKey: secret, integrations, setup: { digest: digestToken(code), expiresAt: Date.now() + 600_000 } })
  let cookie
  const call = async (method, path, payload, status = 200) => {
    const response = await app.inject({ method, url: '/api/v1' + path, payload, headers: { origin, 'x-haku-widget-format': '1', ...(cookie ? { cookie } : {}) } })
    assert.equal(response.statusCode, status, `${method} ${path} ${response.body}`)
    return response
  }
  cookie = (await call('POST', '/auth/bootstrap', { code, username: 'Owner', password: 'test-bundled-password' }, 201)).headers['set-cookie'].split(';')[0]
  const body = async (...args) => (await call(...args)).json()
  const active = async () => (await pool.query(`
    SELECT extension.id, extension.active_version AS version, release.runtime_module AS module FROM haku_v1.extensions AS extension
    JOIN haku_v1.extension_releases AS release ON release.extension_id = extension.id AND release.version = extension.active_version
  `)).rows
  return { pool, body, call, active, integrations }
}

/** The bundled extension after an edit to its module, still at the same version. */
function edited(release, runtimeModule, runtime = {}) {
  const manifest = structuredClone(release.manifest)
  Object.assign(manifest.runtime, runtime, { module: { ...manifest.runtime.module, sha256: sha256(Buffer.from(runtimeModule)) } })
  return { ...release, manifest, runtimeModule, manifestDigest: sha256(Buffer.from(JSON.stringify(manifest))) }
}

test('a bundled extension is offered as built in, and isn’t one the Owner installed', { skip: !database }, async t => {
  const { pool, body, call, active } = await setup(t)
  const weather = await readWeather()
  await syncBundledExtension(pool, weather)
  const [{ id }] = await active()

  const { items } = await body('GET', '/integration-providers')
  assert.deepEqual(items.map(item => [item.title, item.builtIn]), [['Weather', true]])
  assert.deepEqual(items.map(item => item.credit), [{ label: 'Open-Meteo', url: 'https://open-meteo.com/' }])
  assert.deepEqual(items.map(item => item.guide), [null])
  // What each brings is known before it is connected.
  assert.deepEqual(items.map(item => item.photos), [false])
  assert.deepEqual(items[0].capabilities, ['weather.forecast.v1'])
  assert.deepEqual((await body('GET', '/extensions/installed')).items, [])
  // Haku updates it with itself, so nothing that manages an installed extension reaches it.
  await call('GET', `/extensions/installed/${id}`, undefined, 404)
  await call('PUT', `/extensions/installed/${id}/update-policy`, { policy: 'notify' }, 404)
  await call('POST', `/extensions/installed/${id}/check`, undefined, 404)
  await call('DELETE', `/extensions/installed/${id}`, undefined, 404)
})

test('a named product shows its logo, and a generic integration its symbol (HAK-644)', { skip: !database }, async t => {
  const { pool, body, call } = await setup(t)
  for (const release of await readBundledExtensions()) await syncBundledExtension(pool, release)
  const { items } = await body('GET', '/integration-providers')
  assert.deepEqual(items.filter(item => item.iconUrl).map(item => item.title), ['Home Assistant', 'Immich', 'Todoist'])
  assert.ok(items.every(item => item.icon))
  for (const { iconUrl } of items) if (iconUrl) assert.equal((await call('GET', iconUrl.replace('/api/v1', ''))).headers['content-type'], 'image/webp')
})

test('the widgets of a bundled extension are offered under its name, and only a bundled one may use a haku. key', { skip: !database }, async t => {
  const { pool, body } = await setup(t)
  const immich = (await readBundledExtensions()).find(({ manifest }) => manifest.id === 'haku.immich')
  await syncBundledExtension(pool, immich)
  await syncBundledExtension(pool, immich)
  const { items } = await body('GET', '/widgets')
  assert.deepEqual(items.filter(({ extension }) => extension).map(({ key, extension }) => [key, extension.title]).sort(),
    ['haku.immich.free-storage', 'haku.immich.library', 'haku.immich.months', 'haku.immich.photos'].map(key => [key, 'Immich']))
  assert.equal((await body('POST', '/widgets/imports', immich.widgets[0], 422)).code, 'RESERVED_WIDGET_KEY')
})

test('starting again changes nothing; an edited or older build replaces the running one', { skip: !database }, async t => {
  const { pool, active } = await setup(t)
  const weather = await readWeather()
  await syncBundledExtension(pool, weather)
  const first = await active()
  await syncBundledExtension(pool, weather)
  assert.deepEqual(await active(), first)

  await syncBundledExtension(pool, edited(weather, 'globalThis.__module = {}'))
  assert.equal((await active())[0].module, 'globalThis.__module = {}')
  // An older Haku image brings its own build back.
  await syncBundledExtension(pool, weather)
  assert.deepEqual(await active(), first)
})

test('a widget changed without a new version still reaches a server that has the extension (HAK-668)', { skip: !database }, async t => {
  const { pool, body, active } = await setup(t)
  const feeds = (await readBundledExtensions()).find(({ manifest }) => manifest.id === 'haku.feeds')
  const titles = async () => (await body('GET', '/widgets')).items.filter(({ extension }) => extension).map(({ title }) => title).sort()
  await syncBundledExtension(pool, feeds)
  const [first] = await active(), before = await titles()

  const widgets = feeds.widgets.map(widget => widget.key === 'haku.feeds.headlines' ? { ...widget, title: 'News' } : widget)
  await syncBundledExtension(pool, { ...edited(feeds, 'globalThis.__module = {}'), widgets })
  assert.notEqual((await active())[0].version, first.version)
  assert.deepEqual(await titles(), ['Latest headline', 'News', 'Top story'])
  // Only the changed widget got a new version.
  const { rows } = await pool.query(`
    SELECT definition.key, count(*)::int AS count FROM haku_v1.widget_versions AS version
    JOIN haku_v1.widget_definitions AS definition ON definition.id = version.definition_id
    WHERE definition.extension_id = $1 GROUP BY definition.key ORDER BY definition.key`, [first.id])
  assert.deepEqual(rows.map(({ count }) => count), [2, 1, 1])
  // An older Haku image brings its own widgets back.
  await syncBundledExtension(pool, feeds)
  assert.deepEqual(await titles(), before)
})

test('a new build keeps connections and may ask for more, since the Owner chose this Haku', { skip: !database }, async t => {
  const { pool, body, active } = await setup(t)
  const weather = await readWeather()
  await syncBundledExtension(pool, weather)
  const [{ id }] = await active()
  const connection = await body('POST', '/integrations', { kind: 'extension', endpoint: 'haku-runtime://haku.open-meteo', credential: 'none', extensionId: id, allowDeviceControl: false }, 201)
  assert.equal(connection.name, 'Weather')
  const network = [...weather.manifest.runtime.network, { host: 'air-quality-api.open-meteo.com', purpose: 'Air quality' }]
  await syncBundledExtension(pool, edited(weather, 'globalThis.__module = {}', { network }))
  const { rows: [grant] } = await pool.query('SELECT runtime FROM haku_v1.integration_grants WHERE integration_id = $1', [connection.id])
  assert.deepEqual(grant.runtime.network.map(({ host }) => host), ['api.open-meteo.com', 'geocoding-api.open-meteo.com', 'air-quality-api.open-meteo.com'])
  // Haku comes with it, so its Access list names no publisher to trust.
  const access = await body('GET', `/integrations/${connection.id}/access`)
  assert.equal(access.publisher, null)
  assert.ok(access.items.some(item => item.text === 'Connects to api.open-meteo.com'), JSON.stringify(access.items))
})

test('Automatic weather stays with the connection that came first', { skip: !database }, async t => {
  const { pool, body } = await setup(t)
  const cipher = integrationCredentialCipher(randomBytes(32))
  const add = async (name, label, order) => {
    const source = await inV1Transaction(pool, db => registerIntegration(db, cipher,
      { name, kind: 'extension', endpoint: 'haku-runtime://haku.home-assistant', credential: 'token' }, randomUUID()))
    const { generation } = await inV1Transaction(pool, db => beginCatalogConnection(db, cipher, source.id))
    await inV1Transaction(pool, db => replaceResourceCatalog(db, source.id, generation, 1, [{ key: 'weather.a', label, capabilities: ['weather.forecast.v1'], order }]))
    return (await inV1Transaction(pool, db => activeCatalogIdentities(db, source.id)))[0].id
  }
  const first = await add('First', 'Zürich', 40)
  const second = await add('Second', 'Home', 0)
  const { resolved, sources } = await body('GET', '/household/defaults')
  assert.equal(resolved.weather, first)
  assert.deepEqual(sources.weather.map(item => item.id), [first, second])
})

test('a calendar widget’s dates are asked of the calendar, not read from its upcoming events', { skip: !database, timeout: 60_000 }, async t => {
  const { pool, body, active, integrations } = await setup(t)
  // Weather connects without settings; here its module is a calendar.
  await syncBundledExtension(pool, edited(await readWeather(), `globalThis.__module = {
    catalog: async () => [{ key: 'family', label: 'Family', capabilities: ['calendar.events.v1'], order: 0 }],
    refresh: async (ctx, keys) => keys.map(key => ({ key, capability: 'calendar.events.v1', value: { events: [] } })),
    calendar: async (ctx, { start, end }) => ({ events: [start, end].map((day, index) => {
      const at = Date.parse(day + 'T12:00:00Z') - index * 24 * 3600_000
      return { id: day, title: index ? 'Last day' : 'First day', start: new Date(at).toISOString(), end: new Date(at + 3600_000).toISOString(), allDay: false }
    }) }),
  }`, { calendar: true }))
  const [{ id: extensionId }] = await active()
  await integrations.start()
  await body('POST', '/integrations', { kind: 'extension', endpoint: 'haku-runtime://haku.open-meteo', credential: 'none', extensionId, allowDeviceControl: false }, 201)
  let resource
  for (let tick = 0; tick < 400 && !resource; tick++) {
    await sleep(25)
    resource = (await pool.query("SELECT id FROM haku_v1.resources WHERE external_key = 'family' AND retired_at IS NULL")).rows[0]
  }
  assert.ok(resource, 'the calendar is listed')
  // A month long over, and one past the days its upcoming events cover.
  for (const [start, end] of [['2020-11-01', '2020-12-06'], ['2090-01-01', '2090-02-05']]) {
    const report = await body('GET', `/owner/calendar-range/${resource.id}?start=${start}&end=${end}&maxItems=40`)
    assert.deepEqual(report.events.map(({ title }) => title), ['First day', 'Last day'])
    assert.deepEqual(report.coverage, [{ start, end }])
  }
})
