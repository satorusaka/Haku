// Removing an extension with everything that uses it (HAK-643): its widgets, the widgets its connections fed, its photos.
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { test } from 'node:test'
import { v1ExtensionRemovalSchema, v1IntegrationImpactSchema } from '@haku/contracts'
import { packExtensionFile } from '@haku/extension-host/extension-file'
import { sha256 } from '@haku/extension-host/release'
import pg from 'pg'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database, inV1Transaction } from '../src/v1/database.ts'
import { withoutExtension } from '../src/v1/modules/displays/extension-removal.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { activeCatalogIdentities, beginCatalogConnection, registerIntegration, replaceResourceCatalog } from '../src/v1/modules/integrations/catalog.ts'
import { integrationCredentialCipher } from '../src/v1/modules/integrations/credentials.ts'
import { createIntegrationLifecycle } from '../src/v1/modules/integrations/lifecycle.ts'
import { seedBuiltins } from '../src/v1/modules/widgets/builtins.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'

const origin = 'https://haku.test'
const database = process.env.HAKU_V1_TEST_DATABASE_URL

test('an input keeps its other resources, and a widget goes only when it needs what is leaving', () => {
  const [definition, own, gone, stays] = Array.from({ length: 4 }, () => randomUUID())
  const widget = (definitionId, bindings, more = {}) => ({ id: randomUUID(), definitionId, settings: {}, bindings, ...more })
  const list = widget(definition, { list: [gone, stays] }, { inputEntries: { list: { [gone]: { name: 'A' }, [stays]: { name: 'B' } } } })
  const optional = widget(definition, { maybe: gone })
  const needs = widget(definition, { one: gone })
  const complication = { id: randomUUID(), definitionId: own, settings: {}, bindings: {} }
  const face = widget(definition, {}, { complications: { top: complication } })
  const page = (id, widgets, more = {}) => ({ id, name: id, background: null, widgets, layouts: { landscape: { type: 'grid', placements: widgets.map(({ id }) => ({ instanceId: id })) } }, ...more })
  const configuration = { pages: [page('home', [list, optional, needs, widget(own, {})]), page('face', [face], { fullPage: { instanceId: face.id } })] }
  const leaving = { definitions: new Set([own]), resources: new Set([gone]), integrations: new Set() }
  const inputs = { list: {}, one: {}, maybe: { optional: true } }
  const result = withoutExtension(configuration, leaving, () => inputs)
  const [home, clock] = result.configuration.pages
  assert.deepEqual(home.widgets.map(({ id, bindings }) => [id, bindings]), [[list.id, { list: [stays] }], [optional.id, { maybe: null }]])
  assert.deepEqual(home.widgets[0].inputEntries, { list: { [stays]: { name: 'B' } } })
  assert.deepEqual(home.layouts.landscape.placements.map(item => item.instanceId), [list.id, optional.id])
  assert.deepEqual([clock.widgets[0].id, clock.widgets[0].complications, clock.fullPage], [face.id, {}, { instanceId: face.id }])
  assert.deepEqual([result.removedWidgets.length, result.removedComplications], [2, [complication.id]])
  assert.equal(withoutExtension(configuration, { definitions: new Set(), resources: new Set(), integrations: new Set() }, () => inputs).configuration, configuration)
})

const capability = 'example.buses.arrivals.v1'
const code = `globalThis.__module = {
  catalog: () => [
    { key: 'stop', label: 'Stop', capabilities: ['${capability}'] },
    { key: 'temp', label: 'Stop temperature', capabilities: ['sensor.number.v1'] },
    { key: 'sky', label: 'Stop weather', capabilities: ['weather.forecast.v1'] },
  ],
  refresh: (ctx, keys) => keys.flatMap(key => key === 'stop' ? [{ key, capability: '${capability}', value: { count: 3 } }] : key === 'temp' ? [{ key, capability: 'sensor.number.v1', value: { value: 5, unit: '°C' } }] : []),
  browse: () => ({ collections: [], photos: [] }),
  resolve: () => ({ photos: [] }),
}`
function release() {
  const files = new Map()
  const add = (path, value) => { const bytes = Buffer.from(value); files.set(path, bytes); return { path, sha256: sha256(bytes) } }
  const widget = { formatVersion: 1, kind: 'widget', key: 'example.buses.next', release: '1.0.0', title: 'Buses', inputs: { buses: { capability } }, settings: {},
    layouts: [{ footprint: '2x2', root: { type: 'value', value: { ref: 'buses.count' } } }] }
  const arrivals = { name: capability, actions: {}, report: { type: 'object', required: ['count'], properties: { count: { type: 'integer', minimum: 0, maximum: 9 } } } }
  files.set('haku-extension.json', Buffer.from(JSON.stringify({
    formatVersion: 1, id: 'example.buses', title: 'Buses', repository: 'example-public/buses', version: '1.0.0', compatibility: { serverMajor: 1 },
    widgets: [add('release/0.widget.json', JSON.stringify(widget))], capabilities: [add('release/0.capability.json', JSON.stringify(arrivals))],
    connection: { settings: [{ key: 'key', label: 'Key', secret: true }] },
    runtime: { module: add('release/runtime.js', code), refreshSeconds: 60, photos: { picks: ['album'] } },
  })))
  return files
}

test('one removal clears displays, drafts and connections together, and leaves the rest as it was', { skip: !database, timeout: 90_000 }, async t => {
  const name = 'haku_removal_' + randomBytes(8).toString('hex'), rolePassword = randomBytes(24).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  let pool, app, lifecycle
  t.after(async () => {
    await lifecycle?.close()
    await app?.close()
    await pool?.end()
    try { await dropTestDatabase(admin, name, name) } finally { await admin.end() }
  })
  await admin.query('CREATE DATABASE ' + name)
  await admin.query(`CREATE ROLE ${name} LOGIN PASSWORD '${rolePassword}'`)
  const url = new URL(database)
  url.pathname = '/' + name
  const migration = await acquireV1Database(url.href, 'migrate', () => {})
  try { await migrateV1Schema(migration.client, await readV1Migrations(), name) } finally { await migration.close() }
  url.username = name
  url.password = rolePassword
  pool = new pg.Pool({ connectionString: url.href })
  await seedBuiltins(pool)
  const key = randomBytes(32)
  lifecycle = createIntegrationLifecycle(pool, key, {})
  const setupCode = opaqueToken()
  app = createV1App(() => true, false, { pool, origin, cursorKey: randomBytes(32), integrations: lifecycle, setup: { digest: digestToken(setupCode), expiresAt: Date.now() + 600_000 } })
  await lifecycle.start()
  let cookie
  async function call(method, path, payload, status = 200, headers = {}) {
    const response = await app.inject({ method, url: '/api/v1' + path, payload, headers: { origin, 'x-haku-widget-format': '1', ...(cookie ? { cookie } : {}), ...headers } })
    assert.equal(response.statusCode, status, method + ' ' + path + ' ' + response.body)
    if (response.headers['set-cookie']) cookie = response.headers['set-cookie'].split(';')[0]
    return response.body ? response.json() : undefined
  }
  async function until(poll, what) {
    for (let tick = 0; tick < 400; tick++) {
      const found = await poll()
      if (found) return found
      await sleep(25)
    }
    assert.fail(what)
  }
  await call('POST', '/auth/bootstrap', { code: setupCode, username: 'Owner', password: 'test-only-removal-password' }, 201)
  await call('PUT', '/extensions/developer-mode', { enabled: true })
  const files = release()
  const { extension } = await call('POST', '/extensions/test-builds?' + new URLSearchParams({ file: 'buses.haku', manifestDigest: sha256(files.get('haku-extension.json')), allowRuntime: 'true' }),
    packExtensionFile(files), 201, { 'content-type': 'application/octet-stream' })
  const path = '/extensions/installed/' + extension.id
  const connection = await call('POST', '/integrations', { name: 'Our stop', kind: 'extension', endpoint: 'haku-runtime://example.buses', extensionId: extension.id, settings: { key: 'made-up' } }, 201)
  const own = Object.fromEntries((await until(async () => { const { items } = await call('GET', `/integrations/${connection.id}/resources`); return items.length === 3 && items }, 'its resources')).map(item => [item.key, item.id]))
  // Another connection, added later, so the household's Automatic weather is the extension's.
  const other = await inV1Transaction(pool, db => registerIntegration(db, integrationCredentialCipher(key), { name: 'Home', kind: 'extension', endpoint: 'haku-runtime://haku.home-assistant', credential: 'token' }, randomUUID()))
  const { generation } = await inV1Transaction(pool, db => beginCatalogConnection(db, integrationCredentialCipher(key), other.id))
  await inV1Transaction(pool, db => replaceResourceCatalog(db, other.id, generation, 1, [
    { key: 'hall', label: 'Hall', capabilities: ['sensor.number.v1'] }, { key: 'sky', label: 'Home weather', capabilities: ['weather.forecast.v1'] }]))
  const home = Object.fromEntries((await inV1Transaction(pool, db => activeCatalogIdentities(db, other.id))).map(item => [item.key, item.id]))

  const spaceId = (await call('GET', '/spaces')).items[0].id
  const definitions = new Map((await call('GET', '/widgets?limit=1000')).items.map(item => [item.key, item.id]))
  const photos = { source: { integrationId: connection.id, show: 'collections', picks: [{ kind: 'album', id: 'a1', label: 'Holidays' }] }, order: 'newest' }
  async function draw(id, widgets, background = null) {
    const { version, configuration } = await call('GET', `/displays/${id}/draft`)
    const [page] = configuration.pages
    page.background = background
    page.layouts.landscape.placements = []
    page.widgets = widgets.map(([key, bindings, settings = {}], index) => {
      const instanceId = randomUUID()
      page.layouts.landscape.placements.push({ instanceId, col: index % 4 * 2, row: Math.floor(index / 4) * 2, cols: 2, rows: 2 })
      return { id: instanceId, definitionId: definitions.get(key), bindings, settings }
    })
    await call('PUT', `/displays/${id}/draft`, { expectedVersion: version, configuration })
  }
  async function publish(id) {
    const { version, activeRevisionId } = await call('GET', `/displays/${id}/draft`)
    await call('POST', `/displays/${id}/publications`, { expectedVersion: version, expectedRevisionId: activeRevisionId }, 201)
  }
  const display = async label => (await call('POST', `/spaces/${spaceId}/displays`, { screen: { widthCssPx: 800, heightCssPx: 480 }, name: label }, 201)).id
  const drafted = async id => (await call('GET', `/displays/${id}/draft`)).configuration.pages[0]
  async function live(id) {
    const { activeRevisionId } = await call('GET', '/displays/' + id)
    const { configuration } = await call('GET', `/displays/${id}/publications/${activeRevisionId}`)
    const { rows } = await pool.query('SELECT instance_id, resource_id FROM haku_v1.display_revision_bindings WHERE revision_id = $1 ORDER BY position', [activeRevisionId])
    return { revision: activeRevisionId, page: configuration.pages[0], bound: configuration.pages[0].widgets.map(widget => rows.filter(row => row.instance_id === widget.id).map(row => row.resource_id)) }
  }
  const buses = ['example.buses.next', { buses: own.stop }]
  const hall = ['haku.readout', { sensor: home.hall }]
  const [kitchen, study, landing, untouched] = [await display('Kitchen'), await display('Study'), await display('Landing'), await display('Untouched')]
  await draw(kitchen, [buses, ['haku.readout', { sensor: own.temp }], hall, ['haku.photos', {}, { photos: { ...photos, interval: 300, orientation: 'match' } }]], { type: 'photos', ...photos })
  await publish(kitchen)
  const { version: expectedVersion, settings } = await call('GET', `/displays/${kitchen}/settings`)
  await call('PUT', `/displays/${kitchen}/settings`, { expectedVersion, settings: { ...settings, background: { type: 'photos', ...photos } } })
  await draw(study, [buses, hall])
  await draw(landing, [['haku.weather', { weather: 'household' }]])
  await publish(landing)
  await draw(untouched, [hall])
  await publish(untouched)
  assert.deepEqual((await live(landing)).bound, [[own.sky]])
  const before = await live(untouched)

  // Landing's widget only follows the household, so it isn't listed: it keeps its place.
  const removal = v1ExtensionRemovalSchema.parse(await call('GET', path + '/removal'))
  assert.deepEqual(removal.connections, [{ id: connection.id, name: 'Our stop' }])
  assert.deepEqual(removal.displays.map(({ name, widgetCount, complicationCount, photoBackground }) => [name, widgetCount, complicationCount, photoBackground]).sort(), [['Kitchen', 3, 0, true], ['Study', 1, 0, false]])

  // Something it can't clear refuses the whole removal, and nothing has changed.
  const imported = await call('POST', '/widgets/imports', { formatVersion: 1, kind: 'widget', key: 'demo.count', release: '1.0.0', title: 'Count', settings: {}, inputs: { buses: { capability } },
    layouts: [{ footprint: '2x2', root: { type: 'value', value: { ref: 'buses.count' } } }] }, 201)
  await call('PUT', `/widgets/${imported.definitionId}/active`, { versionId: imported.id, expectedActiveVersionId: null })
  const kitchenBefore = await live(kitchen)
  assert.equal((await call('DELETE', path, undefined, 409)).code, 'EXTENSION_CAPABILITY_IN_USE')
  assert.deepEqual([await live(kitchen), (await drafted(study)).widgets.length, (await call('GET', '/integrations/' + connection.id)).status], [kitchenBefore, 2, 'ready'])
  await call('DELETE', '/widgets/' + imported.definitionId, undefined, 204)

  await call('DELETE', path, undefined, 204)
  const after = await live(kitchen)
  assert.deepEqual([after.bound, after.page.background, after.page.layouts.landscape.placements.length], [[[home.hall]], null, 1])
  assert.deepEqual([(await drafted(kitchen)).widgets.map(widget => widget.bindings), (await drafted(kitchen)).background], [[{ sensor: home.hall }], null])
  assert.equal((await call('GET', `/displays/${kitchen}/settings`)).settings.background, null)
  assert.deepEqual((await drafted(study)).widgets.map(widget => widget.bindings), [{ sensor: home.hall }])
  assert.deepEqual(await live(untouched), before)
  await until(async () => String((await live(landing)).bound) === home.sky, 'the household’s weather moves on')
  await call('GET', '/integrations/' + connection.id, undefined, 404)
  assert.deepEqual((await call('GET', '/extensions/installed')).items, [])
  assert.equal((await pool.query('SELECT count(*)::int AS n FROM haku_v1.photo_playlists')).rows[0].n, 0)
  const { rows: audit } = await pool.query("SELECT action FROM haku_v1.audit_history WHERE action IN ('extension.remove', 'integration.retire') ORDER BY sequence")
  assert.deepEqual(audit.map(row => row.action), ['integration.retire', 'extension.remove'])

  // What is left still publishes, and the extension can be installed again.
  await publish(kitchen)
  await call('POST', '/extensions/test-builds?' + new URLSearchParams({ file: 'buses.haku', manifestDigest: sha256(files.get('haku-extension.json')), allowRuntime: 'true' }),
    packExtensionFile(files), 201, { 'content-type': 'application/octet-stream' })

  // Retiring one connection takes what needs it too, and leaves its extension and the rest.
  const again = await call('POST', '/integrations', { name: 'New stop', kind: 'extension', endpoint: 'haku-runtime://example.buses', extensionId: extension.id, settings: { key: 'made-up' } }, 201)
  const next = Object.fromEntries((await until(async () => { const { items } = await call('GET', `/integrations/${again.id}/resources`); return items.length === 3 && items }, 'its new resources')).map(item => [item.key, item.id]))
  await draw(kitchen, [['example.buses.next', { buses: next.stop }], ['haku.readout', { sensor: next.temp }], hall])
  await publish(kitchen)
  await draw(study, [['haku.readout', { sensor: next.temp }], hall])
  await call('PUT', '/household/defaults', { calendars: [], holidayCalendar: null, mediaPlayer: null, weather: next.sky })
  await until(async () => String((await live(landing)).bound) === next.sky, 'the household’s weather is the new connection’s')
  const single = '/integrations/' + again.id
  const impact = v1IntegrationImpactSchema.parse(await call('GET', single + '/impact'))
  assert.deepEqual([impact.resourceCount, impact.displays.map(({ name, widgetCount }) => [name, widgetCount]).sort()], [3, [['Kitchen', 2], ['Study', 1]]])
  // Refused unless the Owner agreed to lose them.
  const refused = await call('DELETE', single, undefined, 409)
  assert.deepEqual([refused.code, refused.affectedDisplayIds.toSorted()], ['INTEGRATION_IN_USE', [kitchen, landing].sort()])
  assert.equal((await live(kitchen)).bound.length, 3)
  await call('DELETE', single + '?allowRemoval=true', undefined, 204)
  assert.deepEqual((await live(kitchen)).bound, [[home.hall]])
  assert.deepEqual([(await drafted(kitchen)).widgets.length, (await drafted(study)).widgets.map(widget => widget.bindings)], [1, [{ sensor: home.hall }]])
  assert.deepEqual(await live(untouched), before)
  await until(async () => String((await live(landing)).bound) === home.sky, 'the household’s weather moves on again')
  await call('GET', single, undefined, 404)
  assert.equal((await call('GET', '/extensions/installed')).items.length, 1)
  await publish(kitchen)
})
