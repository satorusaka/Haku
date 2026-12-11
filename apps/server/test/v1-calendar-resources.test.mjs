import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { test } from 'node:test'
import pg from 'pg'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database, inV1Transaction } from '../src/v1/database.ts'
import { activeCatalogIdentities, beginCatalogConnection, registerIntegration, replaceResourceCatalog } from '../src/v1/modules/integrations/catalog.ts'
import { integrationCredentialCipher } from '../src/v1/modules/integrations/credentials.ts'
import { createObservationCache } from '../src/v1/modules/integrations/observations.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { combineInputs, mergeCalendars } from '../src/v1/modules/runtime/combine.ts'
import { createRuntimeProjection } from '../src/v1/modules/runtime/snapshot.ts'
import { setResourceEnabled } from '../src/v1/modules/spaces/resources.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'

// Multi-resource inputs: a Calendar binds several calendars and the server combines their reports. Calendar sets, which
// did the same through a built-in connection, are migrated away (0085).
const database = process.env.HAKU_V1_TEST_DATABASE_URL
const origin = 'https://haku.test'
const password = 'test-calendar-resources-password'
const calendarDefinition = '4f9a2c6e-8d13-4b7f-a5e0-9c2d6b8f1e47'
const now = Date.parse('2026-12-08T09:00:00Z')
const event = (title, start, end, extra = {}) => ({ title, start, end, allDay: false, ...extra })
const ready = value => ({ availability: 'ready', receivedAt: '2026-12-08T08:59:00Z', value })

test('combined calendars merge by start time, numbering each by its place in the list', () => {
  const { value, fresh } = mergeCalendars([
    { label: 'Work', position: 1, state: ready({ events: [
      event('Stand-up', '2026-12-08T09:30:00.000Z', '2026-12-08T09:45:00.000Z', { calendar: 'calendar.work' }),
      event('Finished', '2026-12-08T07:00:00.000Z', '2026-12-08T08:00:00.000Z'),
    ] }) },
    { label: 'Family', position: 0, state: ready({ events: [
      event('School run', '2026-12-08T08:30:00.000Z', '2026-12-08T09:15:00.000Z'),
      event('Dinner', '2026-12-09T18:00:00.000Z', '2026-12-09T20:00:00.000Z'),
    ] }) },
  ], now)
  assert.equal(fresh, true)
  assert.deepEqual(value.calendars, ['Family', 'Work'])
  assert.deepEqual(value.events.map(item => [item.title, item.calendar, item.calendarIndex]), [
    ['School run', 'Family', 0], ['Stand-up', 'Work', 1], ['Dinner', 'Family', 0],
  ])
})

test('combined calendars stay usable while one is stale or missing, and cap their events at 40', () => {
  const many = Array.from({ length: 30 }, (_, index) =>
    event('Event ' + index, new Date(now + (index + 1) * 3600000).toISOString(), new Date(now + (index + 2) * 3600000).toISOString()))
  const missing = { availability: 'unavailable', receivedAt: null, value: null }
  const sources = [
    { label: 'A', position: 0, state: ready({ events: many }) },
    { label: 'B', position: 1, state: { ...ready({ events: many }), availability: 'stale', receivedAt: '2026-12-08T08:58:00Z' } },
    { label: 'C', position: 2, state: missing },
  ]
  const stale = mergeCalendars(sources, now)
  assert.equal(stale.fresh, false)
  assert.equal(stale.value.events.length, 40)
  assert.deepEqual(stale.value.calendars, ['A', 'B', 'C'])
  assert.deepEqual(mergeCalendars([{ label: 'C', position: 0, state: missing }], now), { value: null, fresh: false })
  // As an input: stale while any calendar is, timed by the newest report, and unavailable when none reported.
  const input = combineInputs('calendar.events.v1', sources, now)
  assert.equal(input.availability, 'stale')
  assert.equal(input.receivedAt, '2026-12-08T08:59:00Z')
  assert.deepEqual(combineInputs('calendar.events.v1', [{ label: 'C', position: 0, state: missing }], now), missing)
  assert.deepEqual(combineInputs('light.power.v1', sources, now), missing)
})

async function server(t, stopBefore) {
  const suffix = randomBytes(8).toString('hex')
  const name = `haku_calendars_${suffix}`
  const role = `haku_calendars_serve_${suffix}`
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
  const migrations = await readV1Migrations()
  const migrate = async list => {
    const migration = await acquireV1Database(url.href, 'migrate', () => {})
    try { await migrateV1Schema(migration.client, list, role) } finally { await migration.close() }
  }
  await migrate(stopBefore ? migrations.filter(item => item.name < stopBefore) : migrations)
  const serving = new URL(url)
  serving.username = role
  serving.password = rolePassword
  const pool = state.pool = new pg.Pool({ connectionString: serving.href })
  const code = opaqueToken()
  const app = state.app = createV1App(() => true, process.env.HAKU_TEST_LOG === "1", { pool, origin, cursorKey: randomBytes(32), setup: { digest: digestToken(code), expiresAt: Date.now() + 600_000 } })

  let ownerCookie
  async function call(method, path, payload, status = 200, cookie = ownerCookie) {
    const response = await app.inject({ method, url: '/api/v1' + path, payload, headers: { origin, ...(cookie ? { cookie } : {}) } })
    assert.equal(response.statusCode, status, method + ' ' + path + ' ' + response.body)
    return response
  }
  const body = async (...args) => (await call(...args)).json()
  const cookie = response => response.headers['set-cookie'].split(';')[0]
  ownerCookie = cookie(await call('POST', '/auth/bootstrap', { code, username: 'Owner', password }, 201))
  const spaceId = (await body('GET', '/spaces')).items[0].id
  const display = await body('POST', '/spaces/' + spaceId + '/displays', { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Kitchen' }, 201)

  // A stand-in for any connection that serves calendars: its catalog is written as a session would.
  const cipher = integrationCredentialCipher(randomBytes(32))
  const source = await inV1Transaction(pool, db => registerIntegration(db, cipher,
    { name: 'Household HA', kind: 'home-assistant', endpoint: 'http://127.0.0.1:9', credential: 'token' }, randomUUID()))
  const connection = await inV1Transaction(pool, db => beginCatalogConnection(db, cipher, source.id))
  const identities = await inV1Transaction(pool, async db => {
    await replaceResourceCatalog(db, source.id, connection.generation, 1, [
      { key: 'calendar.family', label: 'Family', capabilities: ['calendar.events.v1'] },
      { key: 'calendar.work', label: 'Work', capabilities: ['calendar.events.v1'] },
      { key: 'light.hall', label: 'Hall', capabilities: ['light.power.v1'] },
    ])
    return activeCatalogIdentities(db, source.id)
  })
  for (const identity of identities) await inV1Transaction(pool, db => setResourceEnabled(db, source.id, identity.id, true))
  const byKey = new Map(identities.map(item => [item.key, item.id]))
  return { migrate, migrations, pool, call, body, cookie, display, source, connection, identities, byKey, cipher }
}

/** A Calendar placed 4×4 on the home page with the given bindings and settings. */
async function placeCalendar({ body, call, display }, bindings, settings = {}, expectedStatus = 201) {
  const path = '/displays/' + display.id
  const draft = await body('GET', path + '/draft')
  const instanceId = draft.configuration.pages[0].widgets[0]?.id ?? randomUUID()
  draft.configuration.pages[0].widgets = [{ id: instanceId, definitionId: calendarDefinition, bindings, settings: { label: 'Household', ...settings } }]
  draft.configuration.pages[0].layouts.landscape.placements = [{ instanceId, col: 0, row: 0, cols: 4, rows: 4 }]
  await call('PUT', path + '/draft', { expectedVersion: draft.version, configuration: draft.configuration })
  const current = await body('GET', path)
  const published = await call('POST', path + '/publications', { expectedVersion: draft.version + 1, expectedRevisionId: current.activeRevisionId }, expectedStatus)
  return { instanceId, published: published.json() }
}

test('a Calendar publishes several calendars and the display gets one combined report', { skip: !database }, async t => {
  const setup = await server(t)
  const { pool, byKey, display, body, call, cookie, source, connection, identities } = setup
  const family = byKey.get('calendar.family')
  const work = byKey.get('calendar.work')

  // Every resource must fit the input; the issue names the one that doesn't.
  const refused = (await placeCalendar(setup, { calendar: [family, byKey.get('light.hall')] }, {}, 422)).published
  assert.deepEqual(refused.issues.map(issue => [issue.path, issue.code]), [['/configuration/pages/0/widgets/0/bindings/calendar/1', 'INCOMPATIBLE_RESOURCE']])

  const { instanceId } = await placeCalendar(setup, { calendar: [work, family] }, { days: '3' })
  const activeRevisionId = (await body('GET', '/displays/' + display.id)).activeRevisionId
  const { rows } = await pool.query(`
    SELECT input_key AS "inputKey", position, resource_id AS "resourceId", actions FROM haku_v1.display_revision_bindings
    WHERE display_id = $1 AND revision_id = $2 ORDER BY position
  `, [display.id, activeRevisionId])
  assert.deepEqual(rows, [{ inputKey: 'calendar', position: 0, resourceId: work, actions: [] }, { inputKey: 'calendar', position: 1, resourceId: family, actions: [] }])

  // The display's snapshot combines the calendars' reports in the widget's order.
  const link = await body('POST', '/displays/' + display.id + '/pairing-links', undefined, 201)
  const pairing = cookie(await call('POST', '/pairings/redeem', {
    displayId: display.id, code: new URLSearchParams(new URL(link.pairingUrl).hash.slice(1)).get('pair'),
  }, 201, ''))
  const observations = createObservationCache()
  observations.begin(source.id, connection.generation)
  observations.setCatalog(source.id, connection.generation, identities)
  observations.setConnected(source.id, connection.generation, true)
  await pool.query(`UPDATE haku_v1.integrations SET status = 'ready' WHERE id = $1`, [source.id]).catch(() => undefined)
  const soon = new Date(Date.now() + 3600000).toISOString()
  const later = new Date(Date.now() + 7200000).toISOString()
  const latest = new Date(Date.now() + 10800000).toISOString()
  const report = (key, events) => observations.record(source.id, connection.generation, [{
    key, capability: 'calendar.events.v1', reportedAt: new Date().toISOString(), availability: 'ready', value: { events },
  }])
  report('calendar.family', [event('Swimming', soon, later)])
  report('calendar.work', [event('Review', later, latest)])
  const projection = createRuntimeProjection(pool, observations)
  const { snapshot } = await projection.read(pairing.split('=')[1])
  const widget = snapshot.widgets.find(item => item.instanceId === instanceId)
  assert.deepEqual(widget.availableActions, [])
  assert.deepEqual(widget.inputs.calendar.value.calendars, ['Work', 'Family'])
  assert.deepEqual(widget.inputs.calendar.value.events.map(item => [item.title, item.calendar, item.calendarIndex]),
    [['Swimming', 'Family', 1], ['Review', 'Work', 0]])
  assert.deepEqual(snapshot.configuration.pages[0].widgets[0].bindings, { calendar: [work, family] })
})

test('calendar sets become the calendars of the widgets that showed them', { skip: !database }, async t => {
  const setup = await server(t, '0085')
  const { pool, byKey, display, body, migrate, migrations, cipher } = setup
  const family = byKey.get('calendar.family')
  const work = byKey.get('calendar.work')

  // A set made as the calendar-sets connection did: its connection, its set, and the set's resource.
  const sets = randomUUID()
  await pool.query(`INSERT INTO haku_v1.integrations (id, name, kind, endpoint, secret_envelope, provider_instance_id)
    VALUES ($1, 'Calendar sets', 'calendar-sets', 'haku://calendar-sets', $2, $3)`, [sets, cipher.seal(sets, 'null'), randomUUID()])
  const setId = randomUUID()
  await pool.query('INSERT INTO haku_v1.calendar_sets (id, name) VALUES ($1, $2)', [setId, 'Everyone'])
  await pool.query('INSERT INTO haku_v1.calendar_set_sources (set_id, position, resource_id) VALUES ($1, 0, $2), ($1, 1, $3)', [setId, work, family])
  const connection = await inV1Transaction(pool, db => beginCatalogConnection(db, cipher, sets))
  const [setResource] = await inV1Transaction(pool, async db => {
    await replaceResourceCatalog(db, sets, connection.generation, 1, [{ key: setId, label: 'Everyone', capabilities: ['calendar.events.v1'] }])
    return activeCatalogIdentities(db, sets)
  })
  await inV1Transaction(pool, db => setResourceEnabled(db, sets, setResource.id, true))

  // Published on Calendar 2.2.0, bound to the set and hiding one calendar by name.
  const { instanceId } = await placeCalendar(setup, { calendar: setResource.id }, { days: '3', calendars: ['Work'] })
  const revisionId = (await body('GET', '/displays/' + display.id)).activeRevisionId

  await migrate(migrations)
  const documents = await pool.query(`
    SELECT 'draft' AS kind, document FROM haku_v1.display_drafts WHERE display_id = $1
    UNION ALL SELECT 'revision', document FROM haku_v1.display_revisions WHERE display_id = $1 AND id = $2
  `, [display.id, revisionId])
  for (const { kind, document } of documents.rows) {
    const widget = document.pages[0].widgets[0]
    assert.deepEqual(widget.bindings, { calendar: [work, family] }, kind)
    assert.deepEqual(widget.settings, { label: 'Household', days: '3' }, kind)
  }
  const { rows: bindings } = await pool.query(`
    SELECT instance_id AS "instanceId", position, resource_id AS "resourceId", capability FROM haku_v1.display_revision_bindings
    WHERE display_id = $1 AND revision_id = $2 ORDER BY position
  `, [display.id, revisionId])
  assert.deepEqual(bindings, [
    { instanceId, position: 0, resourceId: work, capability: 'calendar.events.v1' },
    { instanceId, position: 1, resourceId: family, capability: 'calendar.events.v1' },
  ])
  const { rows: [retired] } = await pool.query('SELECT retired_at IS NOT NULL AS retired FROM haku_v1.integrations WHERE id = $1', [sets])
  assert.equal(retired.retired, true)
  const { rows: [tables] } = await pool.query(`SELECT to_regclass('haku_v1.calendar_sets') AS sets, to_regclass('haku_v1.calendar_set_sources') AS sources`)
  assert.deepEqual(tables, { sets: null, sources: null })
  // A live calendar-sets connection can't come back.
  await assert.rejects(pool.query(`INSERT INTO haku_v1.integrations (id, name, kind, endpoint, secret_envelope, provider_instance_id)
    VALUES ($1, 'Calendar sets', 'calendar-sets', 'haku://calendar-sets', $2, $3)`, [randomUUID(), cipher.seal(sets, 'null'), randomUUID()]), { code: '23514' })

  // The migrated draft publishes again on Calendar 2.3.0.
  const path = '/displays/' + display.id
  const migrated = await body('GET', path + '/draft')
  await setup.call('POST', path + '/publications', { expectedVersion: migrated.version, expectedRevisionId: revisionId }, 201)
})
