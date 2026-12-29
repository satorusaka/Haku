import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import pg from 'pg'
import { v1LargestWidgetPage, v1RuntimeSettingsSchema, v1RuntimeSnapshotSchema } from '@haku/contracts'
import { sunAt } from '@haku/contracts/widgets'
import dateComplication from '../../../examples/widgets/date.ts'
import sunsetComplication from '../../../examples/widgets/sunset.ts'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database, inV1Transaction } from '../src/v1/database.ts'
import { syncBundledExtensions } from '../src/v1/modules/extensions/bundled.ts'
import { activeCatalogIdentities, beginCatalogConnection, registerIntegration, replaceResourceCatalog } from '../src/v1/modules/integrations/catalog.ts'
import { integrationCredentialCipher } from '../src/v1/modules/integrations/credentials.ts'
import { HttpReadError } from '../src/v1/modules/integrations/bounded-http.ts'
import { recordIntegrationStatus } from '../src/v1/modules/integrations/lifecycle-store.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { setResourceEnabled } from '../src/v1/modules/spaces/resources.ts'
import { seedBuiltins } from '../src/v1/modules/widgets/builtins.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'
import { githubExtensions } from '../test-support/fake-github-extensions.mjs'
import { pairDisplay } from '../test-support/pairing.mjs'

// Widget format 1 in the production server (HAK-295): handshake, import, seeds and grants. Publishing never measures
// fit; built-ins are checked when they are built (widget-builtins.test.mjs). Needs PostgreSQL (HAKU_V1_TEST_DATABASE_URL).
const database = process.env.HAKU_V1_TEST_DATABASE_URL
const origin = 'https://haku.test'
const password = 'test-widget-format-1-password'

async function server(t, widgets, extra = {}) {
  const suffix = randomBytes(8).toString('hex')
  const name = `haku_widgets_prod_${suffix}`
  const role = `haku_widgets_prod_serve_${suffix}`
  const rolePassword = randomBytes(24).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  const state = {}
  t.after(async () => {
    try {
      await state.app?.close()
      await state.pool?.end()
      await dropTestDatabase(admin, name, role)
    } finally { await admin.end() }
  })
  await admin.query(`CREATE DATABASE ${name}`)
  await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD '${rolePassword}'`)
  const url = new URL(database)
  url.pathname = '/' + name
  const migration = await acquireV1Database(url.href, 'migrate', () => {})
  try { await migrateV1Schema(migration.client, await readV1Migrations(), role) } finally { await migration.close() }
  const serving = new URL(url)
  serving.username = role
  serving.password = rolePassword
  const pool = state.pool = new pg.Pool({ connectionString: serving.href })
  await seedBuiltins(pool)
  const code = opaqueToken()
  const app = state.app = createV1App(() => true, process.env.HAKU_TEST_LOG === '1', {
    pool, origin, cursorKey: randomBytes(32), setup: { digest: digestToken(code), expiresAt: Date.now() + 600_000 }, ...extra,
  })
  let ownerCookie
  async function call(method, path, payload, status = 200, format = String(widgets.format)) {
    const headers = { origin, ...(ownerCookie ? { cookie: ownerCookie } : {}), ...(format ? { 'x-haku-widget-format': format } : {}) }
    const body = typeof payload === 'string' ? payload : payload === undefined ? undefined : JSON.stringify(payload)
    if (body !== undefined) headers['content-type'] = 'application/json'
    const response = await app.inject({ method, url: '/api/v1' + path, payload: body, headers })
    assert.equal(response.statusCode, status, method + ' ' + path + ' ' + response.body)
    return response.json()
  }
  const bootstrap = await app.inject({ method: 'POST', url: '/api/v1/auth/bootstrap', headers: { origin }, payload: { code, username: 'Owner', password } })
  assert.equal(bootstrap.statusCode, 201, bootstrap.body)
  ownerCookie = bootstrap.headers['set-cookie'].split(';')[0]
  const spaceId = (await call('GET', '/spaces')).items[0].id
  const display = await call('POST', '/spaces/' + spaceId + '/displays', { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Kitchen' }, 201)

  const cipher = integrationCredentialCipher(randomBytes(32))
  const source = await inV1Transaction(pool, db => registerIntegration(db, cipher,
    { name: 'Household HA', kind: 'extension', endpoint: 'haku-runtime://haku.home-assistant', credential: 'token' }, randomUUID()))
  const connection = await inV1Transaction(pool, db => beginCatalogConnection(db, cipher, source.id))
  const identities = await inV1Transaction(pool, async db => {
    await replaceResourceCatalog(db, source.id, connection.generation, 1, [
      { key: 'sensor.kitchen', label: 'Kitchen', capabilities: ['sensor.number.v1'] },
      { key: 'light.desk', label: 'Desk lamp', capabilities: ['light.power.v1'] },
      { key: 'switch.plug', label: 'Coffee machine', capabilities: ['control.power.v1'] },
      { key: 'media_player.kitchen', label: 'Kitchen speaker', capabilities: ['media.playback.v1'] },
      { key: 'calendar.family', label: 'Family', capabilities: ['calendar.events.v1', 'calendar.range.v1'] },
      { key: 'calendar.work', label: 'Work', capabilities: ['calendar.events.v1', 'calendar.range.v1'] },
    ])
    return activeCatalogIdentities(db, source.id)
  })
  for (const identity of identities) await inV1Transaction(pool, db => setResourceEnabled(db, source.id, identity.id, true))
  await recordIntegrationStatus(pool, source.id, connection.generation, 'ready')
  const resources = Object.fromEntries(identities.map(item => [item.key, item.id]))
  /** Pairs the display and returns a call that acts as it. */
  async function pair() {
    const paired = await pairDisplay(app, { origin, ownerCookie, displayId: display.id })
    const device = paired.headers['set-cookie'].split(';')[0]
    return async (path, status = 200) => {
      const response = await app.inject({ method: 'GET', url: '/api/v1' + path, headers: { origin, cookie: device, 'x-haku-widget-format': String(widgets.format) } })
      assert.equal(response.statusCode, status, path + ' ' + response.body)
      return response.json()
    }
  }
  return { app, pool, call, display, resources, pair }
}

/** Imports a package and makes it the widget's active version. */
async function install(call, manifest) {
  const staged = await call('POST', '/widgets/imports', manifest, 201)
  await call('PUT', `/widgets/${staged.definitionId}/active`, { versionId: staged.id, expectedActiveVersionId: null })
  return staged
}

async function catalog(call) {
  const { items } = await call('GET', '/widgets?limit=1000')
  return Object.fromEntries(items.map(item => [item.key, item]))
}

/** Places widgets on the display's landscape page and publishes it. */
async function publish(call, display, widgets, status = 201) {
  const path = '/displays/' + display.id
  const draft = await call('GET', path + '/draft')
  draft.configuration.pages[0].widgets = widgets.map(({ id, definitionId, bindings, settings = {} }) => ({ id, definitionId, bindings, settings }))
  draft.configuration.pages[0].layouts.landscape.placements = widgets.map(({ id, at }) => ({ instanceId: id, ...at }))
  await call('PUT', path + '/draft', { expectedVersion: draft.version, configuration: draft.configuration })
  const current = await call('GET', path)
  return call('POST', path + '/publications', { expectedVersion: draft.version + 1, expectedRevisionId: current.activeRevisionId }, status)
}

const readout = (key, root) => ({
  formatVersion: 1, kind: 'widget', key, release: '1.0.0', title: 'Reading', inputs: { sensor: { capability: 'sensor.number.v1' } }, settings: {},
  layouts: [{ footprint: '1x1', root }],
})

test('one page lists every widget Haku comes with, though there are over 100', { skip: !database }, async t => {
  const { pool, call } = await server(t, { format: 1 })
  await syncBundledExtensions(pool, (_id, error) => { throw error })
  const { rows } = await pool.query('SELECT key FROM haku_v1.widget_definitions WHERE NOT retired ORDER BY key')
  assert.ok(rows.length > 100, `Haku comes with ${rows.length} widgets.`)
  const { items, nextCursor } = await call('GET', '/widgets?limit=' + v1LargestWidgetPage)
  assert.deepEqual(items.map(item => item.key).sort(), rows.map(row => row.key).sort())
  assert.equal(nextCursor, null)
})

test('a server shakes hands, seeds built-ins and refuses other clients', { skip: !database }, async t => {
  const { app, call } = await server(t, { format: 1 })
  const hello = (await app.inject({ method: 'GET', url: '/api/v1/handshake' })).json()
  assert.equal(hello.widgetFormat, 1)
  assert.match(hello.registryDigest, /^[0-9a-f]{64}$/)
  // A client from before v0.1.0 sends no format, 2 or 3: it must update before it gets any widget data.
  for (const format of ['', '2', '3']) {
    const refused = await call('GET', '/widgets', undefined, 409, format)
    assert.equal(refused.code, 'CLIENT_UPDATE_REQUIRED')
    assert.equal(refused.widgetFormat, 1)
  }
  // The runtime stream can't send headers, so it declares the format in its query.
  const stream = await app.inject({ method: 'GET', url: '/api/v1/runtime/stream?widgetFormat=2' })
  assert.equal(stream.json().code, 'CLIENT_UPDATE_REQUIRED')
  // Requests that carry no widget data don't need the format.
  await call('GET', '/spaces', undefined, 200, '')

  const widgets = await catalog(call)
  // Every built-in in the generated list is seeded, whichever threads added them.
  const builtins = JSON.parse(readFileSync(new URL('../src/v1/modules/widgets/builtins.json', import.meta.url), 'utf8'))
  assert.deepEqual(Object.keys(widgets).sort(), builtins.map(item => item.key).sort())
  assert.ok(widgets['haku.light'] && widgets['haku.segmented-control'])
  assert.ok(Object.values(widgets).every(item => item.formatVersion === 1))
  const light = await call('GET', `/widgets/${widgets['haku.light'].id}/versions/${widgets['haku.light'].activeVersionId}`)
  assert.equal(light.package.formatVersion, 1)
  assert.match(light.package.release, /^1\.0\.0-[0-9a-f]{12}$/)
})

test('a server imports packages only through the shared parser', { skip: !database }, async t => {
  const { call } = await server(t, { format: 1 })
  const package_ = readout('test.reading', { type: 'value', value: { ref: 'sensor.value' }, fallback: '—' })
  const staged = await install(call, package_)
  assert.equal(staged.package.formatVersion, 1)
  // The same release with other content is refused; an older format, a duplicate member and a built-in key are too.
  const changed = { ...package_, title: 'Changed' }
  assert.equal((await call('POST', '/widgets/imports', changed, 409)).code, 'WIDGET_VERSION_EXISTS')
  const older = { ...package_, formatVersion: 3 }
  assert.equal((await call('POST', '/widgets/imports', older, 422)).issues[0].code, 'WIDGET_FORMAT_UNSUPPORTED')
  const duplicate = JSON.stringify(package_).replace('"title":"Reading"', '"title":"Reading","title":"Again"')
  assert.equal((await call('POST', '/widgets/imports', duplicate, 422)).code, 'INVALID_WIDGET_PACKAGE')
  assert.equal((await call('POST', '/widgets/imports', { ...package_, key: 'haku.reading' }, 422)).code, 'RESERVED_WIDGET_KEY')
  assert.ok((await catalog(call))['test.reading'])
})

test('a publication grants placed actions', { skip: !database }, async t => {
  const { pool, call, display, resources } = await server(t, { format: 1 })
  const widgets = await catalog(call)
  const ids = { reading: randomUUID(), lamp: randomUUID(), plug: randomUUID() }
  const revision = await publish(call, display, [
    { id: ids.reading, definitionId: widgets['haku.readout'].id, bindings: { sensor: resources['sensor.kitchen'] }, settings: { label: 'Kitchen' }, at: { col: 0, row: 0, cols: 2, rows: 2 } },
    { id: ids.lamp, definitionId: widgets['haku.light'].id, bindings: { device: resources['light.desk'] }, at: { col: 2, row: 0, cols: 2, rows: 1 } },
  ])
  const { rows: bindings } = await pool.query(
    'SELECT instance_id, input_key, actions FROM haku_v1.display_revision_bindings WHERE revision_id = $1 ORDER BY input_key', [revision.id])
  // Only what the placed footprint sends is granted: the Light's 2×1 switches power, its larger sizes also dim.
  assert.deepEqual(bindings.map(row => [row.input_key, row.actions]), [['device', ['setPower']], ['sensor', []]])

})

test('a built-in Haku no longer ships is retired: it leaves the catalog, drafts and the next publish', { skip: !database }, async t => {
  const { pool, call, display } = await server(t, { format: 1 })
  const widgets = await catalog(call)
  const ids = { words: randomUUID(), stacked: randomUUID() }
  const published = await publish(call, display, [
    { id: ids.words, definitionId: widgets['haku.words'].id, bindings: {}, at: { col: 0, row: 0, cols: 2, rows: 2 } },
    { id: ids.stacked, definitionId: widgets['haku.stacked'].id, bindings: {}, at: { col: 2, row: 0, cols: 2, rows: 2 } },
  ])
  const path = '/displays/' + display.id
  const before = await call('GET', path + '/draft')

  // The next server start ships without Words.
  const builtins = JSON.parse(readFileSync(new URL('../src/v1/modules/widgets/builtins.json', import.meta.url), 'utf8'))
  const result = await seedBuiltins(pool, builtins.filter(item => item.key !== 'haku.words'))
  assert.deepEqual(result.retired, ['haku.words'])
  assert.equal((await catalog(call))['haku.words'], undefined)
  // Studio's draft drops it; the display keeps its published revision until the next publish.
  const draft = await call('GET', path + '/draft')
  assert.equal(draft.version, before.version + 1)
  assert.deepEqual(draft.configuration.pages[0].widgets.map(item => item.id), [ids.stacked])
  assert.deepEqual(draft.configuration.pages[0].layouts.landscape.placements.map(item => item.instanceId), [ids.stacked])
  assert.equal((await call('GET', path)).activeRevisionId, published.id)

  // A draft that still holds it (saved before the retirement reached it) publishes without it.
  const stale = structuredClone(draft.configuration)
  stale.pages[0].widgets.push({ id: ids.words, definitionId: widgets['haku.words'].id, bindings: {}, settings: {} })
  stale.pages[0].layouts.landscape.placements.push({ instanceId: ids.words, col: 0, row: 0, cols: 2, rows: 2 })
  await call('PUT', path + '/draft', { expectedVersion: draft.version, configuration: stale })
  const revision = await call('POST', path + '/publications', { expectedVersion: draft.version + 1, expectedRevisionId: published.id }, 201)
  assert.deepEqual(revision.configuration.pages[0].widgets.map(item => item.id), [ids.stacked])

  // A retired built-in that ships again comes back.
  assert.deepEqual((await seedBuiltins(pool, builtins)).retired, [])
  assert.ok((await catalog(call))['haku.words'])
})

test('a Haku update that changes a built-in republishes the displays that show it', { skip: !database }, async t => {
  const { pool, call, display } = await server(t, { format: 1 })
  const widgets = await catalog(call)
  const ids = { words: randomUUID(), stacked: randomUUID() }
  const published = await publish(call, display, [
    { id: ids.words, definitionId: widgets['haku.words'].id, bindings: {}, settings: { label: 'Hall' }, at: { col: 0, row: 0, cols: 2, rows: 2 } },
    { id: ids.stacked, definitionId: widgets['haku.stacked'].id, bindings: {}, at: { col: 2, row: 0, cols: 2, rows: 2 } },
  ])
  const path = '/displays/' + display.id
  const pinned = async revisionId => Object.fromEntries((await pool.query(
    'SELECT instance_id, version_id FROM haku_v1.display_revision_widgets WHERE revision_id = $1', [revisionId],
  )).rows.map(row => [row.instance_id, row.version_id]))
  const before = await pinned(published.id)
  assert.equal(before[ids.words], widgets['haku.words'].activeVersionId)

  // The next server start ships a changed Words: the display moves to it without a publish from Studio.
  const builtins = JSON.parse(readFileSync(new URL('../src/v1/modules/widgets/builtins.json', import.meta.url), 'utf8'))
  const changed = builtins.map(item => item.key === 'haku.words' ? { ...item, release: '9.9.9-test', title: 'Word clock (new)' } : item)
  const result = await seedBuiltins(pool, changed)
  assert.deepEqual(result.affectedDisplayIds, [display.id])
  assert.deepEqual(result.heldDisplayIds, [])
  const updated = (await catalog(call))['haku.words']
  assert.notEqual(updated.activeVersionId, widgets['haku.words'].activeVersionId)
  const current = await call('GET', path)
  assert.notEqual(current.activeRevisionId, published.id)
  const after = await pinned(current.activeRevisionId)
  assert.equal(after[ids.words], updated.activeVersionId)
  assert.equal(after[ids.stacked], before[ids.stacked])
  const revision = await call('GET', path + '/publications/' + current.activeRevisionId)
  assert.deepEqual(revision.configuration.pages[0].widgets.find(item => item.id === ids.words).settings, { label: 'Hall' })

  // A start with nothing new leaves it alone.
  assert.deepEqual((await seedBuiltins(pool, changed)).affectedDisplayIds, [])
  assert.equal((await call('GET', path)).activeRevisionId, current.activeRevisionId)

  // Going back to the earlier build moves it back too.
  assert.deepEqual((await seedBuiltins(pool, builtins)).affectedDisplayIds, [display.id])
  assert.equal((await pinned((await call('GET', path)).activeRevisionId))[ids.words], widgets['haku.words'].activeVersionId)

  // A display that can't take the new build keeps its revision, is held, and isn't retried on the next start.
  const needsInput = builtins.map(item => item.key === 'haku.words' ? { ...item, release: '9.9.10-test', inputs: { sensor: { capability: 'sensor.number.v1' } } } : item)
  const kept = (await call('GET', path)).activeRevisionId
  const held = await seedBuiltins(pool, needsInput)
  assert.deepEqual([held.affectedDisplayIds, held.heldDisplayIds], [[], [display.id]])
  assert.equal((await call('GET', path)).activeRevisionId, kept)
  const holds = async () => (await pool.query('SELECT held_at FROM haku_v1.display_widget_holds WHERE display_id = $1', [display.id])).rows
  const [hold] = await holds()
  assert.ok(hold)
  const again = await seedBuiltins(pool, needsInput)
  assert.deepEqual([again.affectedDisplayIds, again.heldDisplayIds], [[], []])
  assert.deepEqual(await holds(), [hold])
})

test('a tile at a size a Haku update dropped shrinks to the largest size left inside it (HAK-814)', { skip: !database }, async t => {
  const { pool, call, display } = await server(t, { format: 1 })
  const widgets = await catalog(call)
  const builtins = JSON.parse(readFileSync(new URL('../src/v1/modules/widgets/builtins.json', import.meta.url), 'utf8'))
  const year = (release, ...footprints) => builtins.map(item => {
    if (item.key !== 'haku.year') return item
    const [tile, page] = [item.layouts.find(({ footprint }) => footprint === '2x2'), item.layouts.filter(({ footprint }) => footprint === 'page')]
    return { ...item, release, layouts: [...footprints.map(footprint => ({ ...tile, footprint })), ...page] }
  })
  await seedBuiltins(pool, year('9.9.8-test', '2x2..8x4'))
  const ids = [randomUUID(), randomUUID(), randomUUID()]
  await publish(call, display, [
    { id: ids[0], definitionId: widgets['haku.year'].id, bindings: {}, at: { col: 0, row: 0, cols: 8, rows: 2 } },
    { id: ids[1], definitionId: widgets['haku.year'].id, bindings: {}, at: { col: 0, row: 2, cols: 3, rows: 3 } },
    { id: ids[2], definitionId: widgets['haku.stacked'].id, bindings: {}, at: { col: 4, row: 2, cols: 4, rows: 2 } },
  ])
  const path = '/displays/' + display.id
  const placed = ({ configuration }) => configuration.pages[0].layouts.landscape.placements.map(({ instanceId, ...at }) => [ids.indexOf(instanceId), ...Object.values({ col: at.col, row: at.row, cols: at.cols, rows: at.rows })])
  const shown = async () => placed(await call('GET', path + '/publications/' + (await call('GET', path)).activeRevisionId))

  const result = await seedBuiltins(pool, year('9.9.9-test', '2x2, 2x3', '4x2, 6x3'))
  assert.deepEqual([result.affectedDisplayIds, result.heldDisplayIds], [[display.id], []])
  const after = [[0, 0, 0, 4, 2], [1, 0, 2, 2, 3], [2, 4, 2, 4, 2]]
  assert.deepEqual([await shown(), placed(await call('GET', path + '/draft'))], [after, after])

  // Nothing left fits inside a 2×2: the display keeps what it was published with.
  const held = await seedBuiltins(pool, year('9.9.10-test', '6x3'))
  assert.deepEqual([held.affectedDisplayIds, held.heldDisplayIds], [[], [display.id]])
  assert.deepEqual(await shown(), after)
})

test('a publication goes through when a widget overflows', { skip: !database }, async t => {
  const { call, display, resources } = await server(t, { format: 1 })
  const sensor = resources['sensor.kitchen']
  const wide = readout('test.too-wide', { type: 'text', text: 'Wide', priority: 'required', modifiers: [{ op: 'frame', width: 400, height: 40 }] })
  const staged = await install(call, wide)
  // Fit is the author's to check when they build the widget (Jimmy, 17 Dec 2026): a household's publish never refuses it.
  await publish(call, display, [{ id: randomUUID(), definitionId: staged.definitionId, bindings: { sensor }, at: { col: 0, row: 0, cols: 1, rows: 1 } }])
})

test('a display reads packages, loading inputs, grants, $sun and calendar ranges (HAK-322)', { skip: !database }, async t => {
  const { call, display, resources, pair } = await server(t, { format: 1 })
  await call('PUT', '/household/location', { label: 'Singapore', latitude: 1.29, longitude: 103.85, timeZone: 'Asia/Singapore' })
  const widgets = await catalog(call)
  const ids = { reading: randomUUID(), lamp: randomUUID(), plug: randomUUID() }
  const revision = await publish(call, display, [
    { id: ids.reading, definitionId: widgets['haku.readout'].id, bindings: { sensor: resources['sensor.kitchen'] }, at: { col: 0, row: 0, cols: 2, rows: 2 } },
    { id: ids.lamp, definitionId: widgets['haku.light'].id, bindings: { device: resources['light.desk'] }, at: { col: 2, row: 0, cols: 2, rows: 2 } },
    // A group capability (members hoisted once per resource) that hasn't reported yet.
    { id: ids.plug, definitionId: widgets['haku.switch'].id, bindings: { control: resources['switch.plug'] }, at: { col: 4, row: 0, cols: 2, rows: 1 } },
  ])
  const device = await pair()
  const snapshot = v1RuntimeSnapshotSchema.parse(await device('/runtime/snapshot?revisionId=' + revision.id))
  assert.ok(snapshot.definitions.every(version => version.package.formatVersion === 1))
  // The connection is up but nothing has reported yet: the display draws skeletons, not unavailable tiles (doc 30).
  const reading = snapshot.widgets.find(widget => widget.instanceId === ids.reading)
  assert.deepEqual(reading.inputs.sensor, { availability: 'loading', value: null, receivedAt: null })
  assert.equal(snapshot.widgets.find(widget => widget.instanceId === ids.plug).inputs.control.availability, 'loading')
  // No controls until a fresh report arrives.
  assert.deepEqual(snapshot.widgets.flatMap(widget => widget.availableActions), [])

  // $sun: a week of local sunrises and sunsets with the settings, so a display derives the scope offline.
  const settings = v1RuntimeSettingsSchema.parse(await device('/runtime/settings'))
  assert.equal(settings.household.sun.length, 7)
  const sun = sunAt(settings.household.sun, Date.parse(settings.household.sun[0].date + 'T04:00:00Z'), 'Asia/Singapore')
  assert.match(sun.rising, /T2[23]:\d{2}:\d{2}\.\d{3}Z$/, 'Singapore sunrise is about 7 am local, 11 pm UTC the day before')
  assert.ok(Date.parse(sun.nextSetting) > Date.parse(sun.rising))

  // Calendar ranges: the request is checked, and a resource that offers no range (or isn't bound) is not found.
  await device('/runtime/calendar-range/' + resources['sensor.kitchen'] + '?start=2026-12-01&end=2026-12-31&maxItems=80', 404)
  assert.equal((await device('/runtime/calendar-range/' + resources['sensor.kitchen'] + '?start=2026-12-31&end=2026-12-01&maxItems=80', 400)).code, 'INVALID_INPUT')
  await device('/runtime/calendar-range/' + resources['sensor.kitchen'] + '?start=2026-01-01&end=2026-12-31&maxItems=80', 400)
})

test('calendars are optional and an input with multiple takes an ordered list (HAK-353)', { skip: !database }, async t => {
  const { pool, call, display, resources, pair } = await server(t, { format: 1 })
  const widgets = await catalog(call)
  const month = widgets['haku.month'], upNext = widgets['haku.up-next']
  const at = { col: 0, row: 0, cols: 4, rows: 4 }
  const calendars = [resources['calendar.work'], resources['calendar.family']]
  // Placed without a calendar, Month and Up Next publish.
  await publish(call, display, [
    { id: randomUUID(), definitionId: month.id, bindings: { calendar: null }, at },
    { id: randomUUID(), definitionId: upNext.id, bindings: {}, at: { col: 4, row: 0, cols: 4, rows: 2 } },
  ])
  // Bound to two calendars, in order, each its own binding row with no actions.
  const id = randomUUID()
  const revision = await publish(call, display, [{ id, definitionId: month.id, bindings: { calendar: calendars }, at }])
  const { rows } = await pool.query('SELECT resource_id, position, actions FROM haku_v1.display_revision_bindings WHERE revision_id = $1 ORDER BY position', [revision.id])
  assert.deepEqual(rows.map(row => [row.resource_id, row.position, row.actions]), [[calendars[0], 0, []], [calendars[1], 1, []]])
  // Each calendar must offer ranges; a list on a single-resource input is refused.
  const wrong = await publish(call, display, [{ id, definitionId: month.id, bindings: { calendar: [calendars[0], resources['sensor.kitchen']] }, at }], 422)
  assert.deepEqual(wrong.issues.map(issue => [issue.code, issue.path.replace(/^.*bindings/, '')]), [['INCOMPATIBLE_RESOURCE', '/calendar/1']])
  const single = await publish(call, display, [{ id: randomUUID(), definitionId: widgets['haku.readout'].id, bindings: { sensor: [resources['sensor.kitchen']] }, at: { col: 0, row: 0, cols: 2, rows: 2 } }], 422)
  assert.equal(single.issues[0].code, 'TOO_MANY_RESOURCES')
  // The display's snapshot carries the list in order; its range route reads only calendars the revision binds.
  const device = await pair()
  const snapshot = v1RuntimeSnapshotSchema.parse(await device('/runtime/snapshot?revisionId=' + revision.id))
  assert.deepEqual(snapshot.configuration.pages[0].widgets[0].bindings.calendar, calendars)
  const query = '?start=2026-11-30&end=2027-01-11&maxItems=80'
  await device('/runtime/calendar-range/' + calendars.join(',') + ',' + resources['sensor.kitchen'] + query, 404)
  assert.equal((await device('/runtime/calendar-range/' + [calendars[0], calendars[0]].join(',') + query, 400)).code, 'INVALID_INPUT')
})

test('each calendar has one colour: automatic, its provider\'s, or the Owner\'s (HAK-371)', { skip: !database }, async t => {
  const { pool, call, resources } = await server(t, { format: 1 })
  const { rows: [integration] } = await pool.query('SELECT integration_id AS id FROM haku_v1.resources WHERE id = $1', [resources['calendar.work']])
  const colors = async () => Object.fromEntries((await call('GET', '/integrations/' + integration.id + '/resources')).items
    .filter(item => item.color).map(item => [item.label, [item.color, item.automaticColor, item.colorChosen]]))
  // Calendars start apart, in catalog order; nothing else has a colour.
  assert.deepEqual(await colors(), { Family: ['amber', 'amber', false], Work: ['blue', 'blue', false] })
  // The Owner picks Work's colour once; the editor's list and the catalog both say it.
  const path = '/integrations/' + integration.id + '/resources/' + resources['calendar.work'] + '/color'
  assert.deepEqual(await call('PUT', path, { color: 'green' }), { id: resources['calendar.work'], color: 'green', automaticColor: 'blue', colorChosen: true })
  assert.deepEqual((await colors()).Work, ['green', 'blue', true])
  const spaceId = (await call('GET', '/spaces')).items[0].id
  const listed = (await call('GET', '/spaces/' + spaceId + '/resources?capability=calendar.range.v1')).items
  assert.deepEqual(listed.map(item => [item.label, item.color]).sort(), [['Family', 'amber'], ['Work', 'green']])
  const { rows: audit } = await pool.query("SELECT target_ids FROM haku_v1.audit_history WHERE action = 'resource.color'")
  assert.deepEqual(audit.map(row => row.target_ids), [[integration.id, resources['calendar.work']]])
  // Null leaves it automatic again; anything off the palette, or a resource that isn't a calendar, is refused.
  assert.equal((await call('PUT', path, { color: null })).color, 'blue')
  assert.equal((await call('PUT', path, { color: '#00ff00' }, 400)).code, 'INVALID_INPUT')
  const sensor = '/integrations/' + integration.id + '/resources/' + resources['sensor.kitchen'] + '/color'
  assert.equal((await call('PUT', sensor, { color: 'red' }, 409)).code, 'NOT_A_CALENDAR')
  // A resource that starts offering ranges takes the colour fewest calendars have.
  await pool.query("UPDATE haku_v1.resources SET color = 'red' WHERE id = $1", [resources['calendar.family']])
  await pool.query("UPDATE haku_v1.resources SET capabilities = capabilities || '{calendar.range.v1}' WHERE id = $1", [resources['sensor.kitchen']])
  assert.deepEqual((await colors()).Kitchen, ['amber', 'amber', false])
  // A provider's own colour maps onto the palette and leads until the Owner picks one.
  const cipher = integrationCredentialCipher(randomBytes(32))
  const google = await inV1Transaction(pool, db => registerIntegration(db, cipher,
    { name: 'Calendars', kind: 'extension', endpoint: 'haku-runtime://haku.home-assistant', credential: 'token' }, randomUUID()))
  const connection = await inV1Transaction(pool, db => beginCatalogConnection(db, cipher, google.id))
  await inV1Transaction(pool, db => replaceResourceCatalog(db, google.id, connection.generation, 1, [
    { key: 'calendar.school', label: 'School', capabilities: ['calendar.events.v1', 'calendar.range.v1'], color: '#039be5' },
    { key: 'calendar.club', label: 'Club', capabilities: ['calendar.events.v1', 'calendar.range.v1'] },
  ]))
  const { rows } = await pool.query(`SELECT label, color, reported_color, auto_color FROM haku_v1.resources
    WHERE integration_id = $1 ORDER BY label`, [google.id])
  // Club takes a colour no calendar has yet: Family red, Work blue, Kitchen amber, School blue (its provider's).
  assert.deepEqual(rows.map(row => [row.label, row.color, row.reported_color, row.auto_color]),
    [['Club', null, null, 'green'], ['School', null, 'blue', 'green']])
})

test('a display publishes a Full Page page (HAK-326)', { skip: !database }, async t => {
  const { pool, call, display } = await server(t, { format: 1 })
  const widgets = await catalog(call)
  const clock = widgets['haku.stacked']
  const id = randomUUID()
  const path = '/displays/' + display.id
  const draft = await call('GET', path + '/draft')
  const page = draft.configuration.pages[0]
  page.widgets = [{ id, definitionId: clock.id, bindings: {}, settings: {} }]
  page.fullPage = { instanceId: id }
  await call('PUT', path + '/draft', { expectedVersion: draft.version, configuration: draft.configuration })
  const current = await call('GET', path)
  const revision = await call('POST', path + '/publications', { expectedVersion: draft.version + 1, expectedRevisionId: current.activeRevisionId }, 201)
  const { rows: pinned } = await pool.query('SELECT instance_id, version_id FROM haku_v1.display_revision_widgets WHERE revision_id = $1 ORDER BY instance_id', [revision.id])
  // Publishing adds the built-in Now playing cover, pinned like any widget (HAK-417).
  // Studio sees only what the person made; the display's revision holds the cover.
  assert.ok(!revision.configuration.pages.some(item => item.cover))
  const { rows: [stored] } = await pool.query('SELECT document FROM haku_v1.display_revisions WHERE id = $1', [revision.id])
  const builtIn = stored.document.pages.find(item => item.id === 'built-in-cover:media.playing')
  assert.equal(builtIn.cover, 'media.playing')
  assert.equal(builtIn.widgets[0].definitionId, widgets['haku.now-playing'].id)
  assert.ok(!stored.document.pageOrder.includes(builtIn.id))
  assert.deepEqual(pinned.map(row => row.instance_id).sort(), [id, builtIn.fullPage.instanceId].sort())

  // A grid placement on a Full Page page, or a second widget, is refused.
  const again = await call('GET', path + '/draft')
  again.configuration.pages[0].layouts.landscape.placements = [{ instanceId: id, col: 0, row: 0, cols: 2, rows: 2 }]
  await call('PUT', path + '/draft', { expectedVersion: again.version, configuration: again.configuration })
  const live = await call('GET', path)
  const refused = await call('POST', path + '/publications', { expectedVersion: again.version + 1, expectedRevisionId: live.activeRevisionId }, 422)
  assert.ok(refused.issues.some(issue => issue.code === 'INVALID_PLACEMENT'))

})

test('a Full Page widget publishes with complications in its slots, each pinned and checked (HAK-326)', { skip: !database }, async t => {
  const { pool, call, display } = await server(t, { format: 1 })
  const widgets = await catalog(call)
  const date = await install(call, dateComplication)
  const sunset = await install(call, sunsetComplication)
  const path = '/displays/' + display.id
  const attempt = async (widget, status) => {
    const draft = await call('GET', path + '/draft')
    const page = draft.configuration.pages[0]
    page.widgets = [widget]
    page.fullPage = { instanceId: widget.id }
    await call('PUT', path + '/draft', { expectedVersion: draft.version, configuration: draft.configuration })
    const current = await call('GET', path)
    return call('POST', path + '/publications', { expectedVersion: draft.version + 1, expectedRevisionId: current.activeRevisionId }, status)
  }
  // A face with a text-only top slot and an inline-or-text bottom one, as the watch face's (the built-in Typography clock
  // that this used went when the Clock and Date designs became pages).
  const slotted = name => ({ type: 'slot', slot: name, style: { type: 'text', text: { ref: '$complication.text' }, role: 'caption', typography: { lines: 1 } } })
  const clock = await install(call, {
    formatVersion: 1, kind: 'widget', key: 'test.face', release: '1.0.0', title: 'Face', inputs: {}, settings: {},
    slots: { top: { accepts: ['text'], lines: 1 }, bottom: { accepts: ['inline', 'text'], lines: 1 } },
    layouts: [{ footprint: 'page', root: { type: 'column', arrange: { gap: 8, align: 'stretch', fill: true },
      children: [slotted('top'), { type: 'text', text: { ref: '$clock.shortTime' }, role: 'body' }, slotted('bottom')] } }],
  })
  const face = { id: randomUUID(), definitionId: clock.definitionId ?? clock.id, bindings: {}, settings: {} }
  const slot = (definitionId, id = randomUUID()) => ({ id, definitionId, settings: {}, bindings: {} })
  // The top slot takes text complications only; a complication can't be placed as a widget.
  const shape = await attempt({ ...face, complications: { top: slot(sunset.definitionId) } }, 422)
  assert.deepEqual(shape.issues.map(issue => issue.code), ['SLOT_SHAPE'])
  const unknown = await attempt({ ...face, complications: { middle: slot(date.definitionId) } }, 422)
  assert.deepEqual(unknown.issues.map(issue => issue.code), ['SLOT_UNKNOWN'])
  const misplaced = await attempt({ ...face, definitionId: date.definitionId }, 422)
  assert.ok(misplaced.issues.some(issue => issue.code === 'NOT_A_WIDGET'))

  const top = slot(date.definitionId)
  const revision = await attempt({ ...face, complications: { top, bottom: slot(sunset.definitionId) } }, 201)
  const { rows } = await pool.query('SELECT instance_id, version_id FROM haku_v1.display_revision_widgets WHERE revision_id = $1', [revision.id])
  // The face and each complication pin their own version (beside the built-in Now playing cover, HAK-417).
  assert.equal(rows.filter(row => !row.instance_id.startsWith('00000000-0000-4000-8000-')).length, 3)
  assert.ok(rows.some(row => row.instance_id === top.id && row.version_id === date.id))
})

test('a cover page publishes for its event, stays out of the page order, and presents the event’s resource (HAK-326)', { skip: !database }, async t => {
  let events = []
  const displayEvents = { covers: () => events, navigation: () => undefined, subscribe: () => () => {}, invalidate() {}, manual() {}, rotating: 0 }
  const { call, display, resources, pair } = await server(t, { format: 1 }, { displayEvents })
  const widgets = await catalog(call)
  // A small cover, so the 800 × 480 screen fits it at every zoom (Now playing doesn't at 200%: HAK-345).
  const pageRoot = { type: 'column', arrange: { gap: 8, align: 'stretch', fill: true }, children: [
    { type: 'text', text: { ref: '$event.source' }, role: 'caption', typography: { lines: 1 } },
    { type: 'text', text: { ref: 'player.title' }, role: 'body', typography: { lines: 1 } },
    { type: 'countdown' },
    { type: 'button', action: { input: 'player', name: 'pause' }, label: 'Pause', style: { type: 'icon', name: 'pause' } },
  ] }
  widgets['test.cover'] = await install(call, {
    formatVersion: 1, kind: 'widget', key: 'test.cover', release: '1.0.0', title: 'Cover', inputs: { player: { capability: 'media.playback.v1' } }, settings: {},
    layouts: ['landscape', 'portrait'].map(orientation => ({ footprint: 'page', size: 'compact', orientation, root: pageRoot })),
    presents: [{ event: 'media.playing', input: 'player' }],
  })
  const path = '/displays/' + display.id
  const cover = randomUUID()
  const attempt = async (change, status) => {
    const draft = await call('GET', path + '/draft')
    const page = { id: 'playing', name: 'Now playing', background: null, widgets: [{ id: cover, definitionId: widgets['test.cover'].definitionId ?? widgets['test.cover'].id, bindings: {}, settings: {} }],
      layouts: { landscape: { type: 'grid', placements: [] } }, fullPage: { instanceId: cover }, cover: 'media.playing' }
    draft.configuration.pages = [...draft.configuration.pages.filter(item => item.id !== 'playing'), change?.(page) ?? page]
    await call('PUT', path + '/draft', { expectedVersion: draft.version, configuration: draft.configuration })
    const current = await call('GET', path)
    return call('POST', path + '/publications', { expectedVersion: draft.version + 1, expectedRevisionId: current.activeRevisionId }, status)
  }
  const codes = result => result.issues.map(issue => issue.code)
  assert.ok(codes(await attempt(page => ({ ...page, widgets: [{ ...page.widgets[0], definitionId: widgets['haku.stacked'].id }] }), 422)).includes('NOT_A_COVER'))
  assert.ok(codes(await attempt(page => ({ ...page, widgets: [{ ...page.widgets[0], bindings: { player: resources['media_player.kitchen'] } }] }), 422)).includes('PRESENTED_INPUT'))
  assert.ok(codes(await attempt(page => ({ ...page, fullPage: undefined, widgets: [] }), 422)).includes('COVER_FULL_PAGE'))
  const revision = await attempt(undefined, 201)
  assert.deepEqual(revision.configuration.pages.filter(item => item.cover).map(item => item.id), ['playing'], 'the display’s own cover, no built-in one')

  const device = await pair()
  const quiet = v1RuntimeSnapshotSchema.parse(await device('/runtime/snapshot?revisionId=' + revision.id))
  assert.equal(quiet.events, undefined)
  assert.deepEqual(quiet.configuration.pageOrder, [quiet.configuration.pages[0].id], 'a cover page is never in the page order')
  assert.equal(quiet.widgets.find(widget => widget.instanceId === cover).inputs.player.availability, 'unavailable')

  events = [{ id: randomUUID(), kind: 'media.playing', title: 'Media playing', at: new Date().toISOString(), source: 'Kitchen speaker',
    resourceId: resources['media_player.kitchen'], urgency: 'normal', pageId: 'playing' }]
  const showing = v1RuntimeSnapshotSchema.parse(await device('/runtime/snapshot?revisionId=' + revision.id))
  assert.equal(showing.events[0].pageId, 'playing')
  const presented = showing.widgets.find(widget => widget.instanceId === cover)
  assert.equal(presented.inputs.player.availability, 'loading', 'bound to the speaker, which hasn’t reported yet')
  assert.deepEqual(presented.availableActions, [], 'controls need a fresh report')
})

/** A GitHub stand-in serving one repository's releases, each a manifest plus widget files (no runtime module). */
function extensionReleases(repository, versions) {
  const files = new Map()
  const tags = new Map()
  const listed = []
  for (const [version, widgets] of Object.entries(versions)) {
    const sha = randomBytes(20).toString('hex')
    const manifest = { formatVersion: 1, id: 'example.bus', title: 'Bus', repository, version, compatibility: { serverMajor: 1 }, widgets: [], capabilities: [] }
    for (const [index, widget] of widgets.entries()) {
      const bytes = Buffer.from(JSON.stringify(widget))
      const path = `release/widget-${index}.json`
      manifest.widgets.push({ path, sha256: createHash('sha256').update(bytes).digest('hex') })
      files.set(`${path}?ref=${sha}`, bytes)
    }
    files.set(`haku-extension.json?ref=${sha}`, Buffer.from(JSON.stringify(manifest)))
    files.set(`haku-extension.json?ref=v${version}`, Buffer.from(JSON.stringify(manifest)))
    tags.set('/git/ref/tags/v' + version, { ref: 'refs/tags/v' + version, object: { type: 'commit', sha } })
    listed.unshift({ tag_name: 'v' + version, draft: false, prerelease: false, published_at: '2026-12-1' + listed.length + 'T09:00:00Z' })
  }
  return async path => {
    const tail = path.slice(('/repos/' + repository).length)
    if (!tail) return { id: 77, full_name: repository, private: false, default_branch: 'main' }
    if (tail.startsWith('/releases')) return listed
    if (tail.startsWith('/contents/')) {
      const bytes = files.get(tail.slice('/contents/'.length))
      if (bytes) return { type: 'file', size: bytes.length, encoding: 'base64', content: bytes.toString('base64') }
    }
    const found = tags.get(tail)
    if (found) return found
    throw new HttpReadError('httpStatus', 404)
  }
}

test('a server updates an extension whose widget is on a published display', { skip: !database }, async t => {
  const repository = 'example-public/bus'
  const widget = release => ({ ...readout('example.bus.reading', { type: 'value', value: { ref: 'sensor.value' } }), release })
  const releases = { '1.0.0': [widget('1.0.0')], '1.0.1': [widget('1.0.1')] }
  const { call, display, resources } = await server(t, { format: 1 }, { extensions: githubExtensions(extensionReleases(repository, releases)) })
  await call('POST', '/extensions/sources', { url: 'https://github.com/' + repository }, 201)
  const approval = ({ repository, version, manifestDigest, githubId, commit }) => ({ repository, version, manifestDigest, githubId, commit })
  const first = await call('GET', `/extensions/catalog/release?repository=${repository}&version=1.0.0`)
  const { extension } = await call('POST', '/extensions/installed', approval(first), 201)
  const reading = (await catalog(call))['example.bus.reading']
  await publish(call, display, [{ id: randomUUID(), definitionId: reading.id, bindings: { sensor: resources['sensor.kitchen'] }, at: { col: 0, row: 0, cols: 1, rows: 1 } }])

  const path = '/extensions/installed/' + extension.id
  const next = await call('GET', path + '/release?version=1.0.1')
  const { repository: _, ...approved } = approval(next)
  // The display is republished with the new version.
  const updated = await call('PUT', path + '/release', { ...approved, expectedVersion: '1.0.0' })
  assert.equal(updated.extension.activeVersion, '1.0.1')
  assert.deepEqual(updated.affectedDisplayIds, [display.id])
  const rolledBack = await call('POST', path + '/rollback', { expectedVersion: '1.0.1' })
  assert.equal(rolledBack.extension.activeVersion, '1.0.0')
})
