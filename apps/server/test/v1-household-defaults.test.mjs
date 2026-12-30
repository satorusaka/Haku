import assert from 'node:assert/strict'
import { v1HouseholdDefaultsDocumentSchema } from '@haku/contracts'
import { randomBytes, randomUUID } from 'node:crypto'
import { test } from 'node:test'
import pg from 'pg'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database, inV1Transaction } from '../src/v1/database.ts'
import { activeCatalogIdentities, applyResourceChanges, beginCatalogConnection, replaceResourceCatalog } from '../src/v1/modules/integrations/catalog.ts'
import { integrationCredentialCipher } from '../src/v1/modules/integrations/credentials.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { setResourceEnabled } from '../src/v1/modules/spaces/resources.ts'
import { createObservationCache } from '../src/v1/modules/integrations/observations.ts'
import { createRuntimeProjection } from '../src/v1/modules/runtime/snapshot.ts'
import { seedBuiltins } from '../src/v1/modules/widgets/builtins.ts'
import { pairDisplay } from '../test-support/pairing.mjs'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'

// Household defaults (HAK-472): the calendars, holidays calendar, weather source and media player widgets follow.
const database = process.env.HAKU_V1_TEST_DATABASE_URL
const origin = 'https://haku.test'
const password = 'test-household-defaults-password'

async function setup(t, before0144 = '') {
  const suffix = randomBytes(8).toString('hex')
  const name = `haku_defaults_${suffix}`
  const role = `haku_defaults_serve_${suffix}`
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
  const before = migrations.filter(item => item.name < '0110')
  assert.ok(before.length < migrations.length)
  await migrate(before)
  const serving = new URL(url)
  serving.username = role
  serving.password = rolePassword
  const pool = state.pool = new pg.Pool({ connectionString: serving.href })

  // An extension's connection, as this older schema names its kind, with two calendars, a weather source, a player and a light, before defaults exist.
  const cipher = integrationCredentialCipher(randomBytes(32))
  const source = { id: randomUUID() }
  const owner = new pg.Client({ connectionString: url.href })
  await owner.connect()
  try {
    await owner.query(`INSERT INTO haku_v1.integrations (id, name, kind, endpoint, secret_envelope, provider_instance_id)
      VALUES ($1, 'Household HA', 'external', 'haku-runtime://haku.home-assistant', $2, $3)`, [source.id, cipher.seal(source.id, 'token'), randomUUID()])
  } finally { await owner.end() }
  const connection = await inV1Transaction(pool, db => beginCatalogConnection(db, cipher, source.id))
  await inV1Transaction(pool, db => replaceResourceCatalog(db, source.id, connection.generation, 1, [
    { key: 'calendar.work', label: 'Work', capabilities: ['calendar.range.v1'] },
    { key: 'calendar.family', label: 'Family', capabilities: ['calendar.range.v1'] },
    { key: 'weather.home', label: 'Home', capabilities: ['weather.forecast.v1'] },
    { key: 'weather.office', label: 'Office', capabilities: ['weather.forecast.v1'] },
    { key: 'media.lounge', label: 'Lounge', capabilities: ['media.playback.v1'] },
    { key: 'light.hall', label: 'Hall', capabilities: ['light.power.v1'] },
  ]))
  if (before0144) {
    await migrate(migrations.filter(item => item.name < '0144'))
    const db = new pg.Client({ connectionString: url.href })
    await db.connect()
    try { await db.query(before0144) } finally { await db.end() }
  }
  await migrate(migrations)
  await seedBuiltins(pool)
  const ids = async () => new Map((await inV1Transaction(pool, db => activeCatalogIdentities(db, source.id))).map(item => [item.key, item.id]))
  const byKey = await ids()
  const [family, work, home, office, lounge, hall] = ['calendar.family', 'calendar.work', 'weather.home', 'weather.office', 'media.lounge', 'light.hall'].map(key => byKey.get(key))

  const code = opaqueToken()
  const app = state.app = createV1App(() => true, process.env.HAKU_TEST_LOG === '1', { pool, origin, cursorKey: randomBytes(32), setup: { digest: digestToken(code), expiresAt: Date.now() + 600_000 } })
  let ownerCookie
  async function call(method, path, payload, status = 200, cookie = ownerCookie) {
    const response = await app.inject({ method, url: '/api/v1' + path, payload, headers: { origin, 'x-haku-widget-format': '1', ...(cookie ? { cookie } : {}) } })
    assert.equal(response.statusCode, status, method + ' ' + path + ' ' + response.body)
    return response
  }
  const body = async (...args) => (await call(...args)).json()
  const cookie = response => response.headers['set-cookie'].split(';')[0]
  ownerCookie = cookie(await call('POST', '/auth/bootstrap', { code, username: 'Owner', password }, 201))
  const spaceId = (await body('GET', '/spaces')).items[0].id
  const invite = await body('POST', '/invitations', { spaceIds: [spaceId] }, 201)
  const editor = cookie(await call('POST', '/auth/invitations/redeem', { code: invite.code, username: 'Editor', password }, 201, ''))

  return { app, pool, call, body, cookie, editor, ownerCookie: () => ownerCookie, source, connection, ids, family, work, home, office, lounge, hall, spaceId }
}

test('household defaults start from connected calendars, follow new ones and drop retired ones', { skip: !database }, async t => {
  const { pool, body, call, editor, source, connection, ids, family, work, home, office, lounge, hall } = await setup(t)
  let byKey
  // Calendars already connected start the list in picker order; Automatic picks the first weather source and player.
  const initial = v1HouseholdDefaultsDocumentSchema.parse(await body('GET', '/household/defaults', undefined, 200, editor))
  const { sources, ...chosen } = initial
  assert.deepEqual(chosen, {
    calendars: [family, work], holidayCalendar: null, weather: null, mediaPlayer: null,
    resolved: { calendars: [family, work], holidayCalendar: null, weather: home, mediaPlayer: lounge },
  })
  // Settings picks from every current resource of each kind, with a calendar's colour.
  assert.deepEqual(sources.calendars.map(item => [item.id, item.label, item.enabled, typeof item.color]), [[family, 'Family', true, 'string'], [work, 'Work', true, 'string']])
  assert.deepEqual([sources.weather.map(item => item.id), sources.mediaPlayer.map(item => item.id)], [[home, office], [lounge]])

  // Only the Owner changes them, and only to current resources of the right kind.
  const choice = { calendars: [work, family], holidayCalendar: null, weather: office, mediaPlayer: null }
  await call('PUT', '/household/defaults', choice, 403, editor)
  const refused = await body('PUT', '/household/defaults', { ...choice, calendars: [work, hall], weather: lounge }, 422)
  assert.deepEqual(refused.issues.map(issue => [issue.path, issue.code]), [['/calendars/1', 'INCOMPATIBLE_RESOURCE'], ['/weather', 'INCOMPATIBLE_RESOURCE']])
  assert.equal((await body('PUT', '/household/defaults', { ...choice, calendars: [work, work] }, 400)).code, 'INVALID_INPUT')
  const saved = await body('PUT', '/household/defaults', choice)
  assert.deepEqual(saved.resolved, { calendars: [work, family], holidayCalendar: null, weather: office, mediaPlayer: lounge })

  // A new calendar joins the end of the list.
  let sequence = 2
  const change = (upserts, retiredKeys = []) => inV1Transaction(pool, db => applyResourceChanges(db, source.id, connection.generation, sequence++, { upserts, retiredKeys }))
  await change([{ key: 'calendar.school', label: 'School', capabilities: ['calendar.range.v1'] }])
  byKey = await ids()
  const school = byKey.get('calendar.school')
  assert.deepEqual((await body('GET', '/household/defaults')).calendars, [work, family, school])

  // The holidays calendar is never also in the list.
  const holidays = await body('PUT', '/household/defaults', { ...choice, calendars: [work, family, school], holidayCalendar: school })
  assert.deepEqual([holidays.calendars, holidays.holidayCalendar, holidays.resolved.holidayCalendar], [[work, family], school, school])

  // One the Owner switches off stays out of the list, while a new one joins.
  await change([{ key: 'calendar.gym', label: 'Gym', capabilities: ['calendar.range.v1'] }])
  const gym = (await ids()).get('calendar.gym')
  assert.deepEqual((await body('GET', '/household/defaults')).calendars, [work, family, gym])
  await body('PUT', '/household/defaults', { ...choice, holidayCalendar: school })
  assert.deepEqual((await body('GET', '/household/defaults')).calendars, [work, family])

  // A disabled calendar stays in the list but isn't used until it is enabled again.
  await inV1Transaction(pool, db => setResourceEnabled(db, source.id, family, false))
  let current = await body('GET', '/household/defaults')
  assert.deepEqual([current.calendars, current.resolved.calendars], [[work, family], [work]])
  assert.equal(current.sources.calendars.find(item => item.id === family).enabled, false)
  await inV1Transaction(pool, db => setResourceEnabled(db, source.id, family, true))

  // A retired resource leaves every default it was in; a chosen source going away falls back to Automatic.
  await change([], ['calendar.work', 'calendar.school', 'weather.office'])
  const { sources: after, ...rest } = await body('GET', '/household/defaults')
  current = rest
  assert.deepEqual(after.calendars.map(item => item.id), [family, (await ids()).get('calendar.gym')])
  assert.deepEqual(current, {
    calendars: [family], holidayCalendar: null, weather: null, mediaPlayer: null,
    resolved: { calendars: [family], holidayCalendar: null, weather: home, mediaPlayer: lounge },
  })

  // One that comes back is on again, unless the Owner had switched it off.
  const workCalendar = { key: 'calendar.work', label: 'Work', capabilities: ['calendar.range.v1'] }
  await change([workCalendar])
  assert.equal((await ids()).get('calendar.work'), work)
  assert.deepEqual((await body('GET', '/household/defaults')).calendars, [family, work])
  await change([], ['calendar.gym'])
  await change([{ key: 'calendar.gym', label: 'Gym', capabilities: ['calendar.range.v1'] }])
  assert.equal((await ids()).get('calendar.gym'), gym)
  assert.deepEqual((await body('GET', '/household/defaults')).calendars, [family, work])
  // Switched on again, it is.
  await body('PUT', '/household/defaults', { ...choice, calendars: [family, work, gym], weather: null })
  await change([], ['calendar.gym'])
  await change([{ key: 'calendar.gym', label: 'Gym', capabilities: ['calendar.range.v1'] }])
  assert.deepEqual((await body('GET', '/household/defaults')).calendars, [family, work, gym])

  const activity = await body('GET', '/owner/audit?limit=20')
  assert.ok(activity.items.some(item => item.action === 'household.defaults.set'))
})

test('calendars left out before every new one started on stay off', { skip: !database }, async t => {
  // Work was left out of the list, and new calendars were kept out.
  const { pool, body, source, connection, family, work } = await setup(t, `
    DELETE FROM haku_v1.household_calendars WHERE resource_id = (SELECT id FROM haku_v1.resources WHERE label = 'Work');
    UPDATE haku_v1.household_settings SET add_new_calendars = false`)
  const listed = async () => (await body('GET', '/household/defaults')).calendars
  assert.deepEqual(await listed(), [family])
  const workCalendar = { key: 'calendar.work', label: 'Work', capabilities: ['calendar.range.v1'] }
  const change = (sequence, upserts, retiredKeys) => inV1Transaction(pool, db => applyResourceChanges(db, source.id, connection.generation, sequence, { upserts, retiredKeys }))
  await change(2, [], ['calendar.work'])
  await change(3, [workCalendar], [])
  assert.deepEqual(await listed(), [family])
  assert.ok((await body('GET', '/household/defaults')).sources.calendars.some(item => item.id === work))
})

const until = async (check, what) => {
  for (let tries = 0; tries < 100; tries++) {
    if (await check()) return
    await new Promise(resolve => setTimeout(resolve, 20))
  }
  assert.fail('Timed out waiting for ' + what)
}

test('widgets that follow the household publish its defaults and publish again when they change', { skip: !database }, async t => {
  const { app, pool, body, call, cookie, ownerCookie, spaceId, source, connection, ids, family, work, home, office, lounge } = await setup(t)
  const display = await body('POST', '/spaces/' + spaceId + '/displays', { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Kitchen' }, 201)
  const definitions = (await body('GET', '/widgets?limit=1000')).items
  const definition = key => definitions.find(item => item.key === key).id
  const path = '/displays/' + display.id
  const month = randomUUID()
  const weather = randomUUID()

  // Month and Weather follow the household; the draft keeps the marker.
  const draft = await body('GET', path + '/draft')
  draft.configuration.pages[0].widgets = [
    { id: month, definitionId: definition('haku.month'), bindings: { calendar: 'household' }, settings: {} },
    { id: weather, definitionId: definition('haku.weather'), bindings: { weather: 'household' }, settings: {} },
  ]
  draft.configuration.pages[0].layouts.landscape.placements = [
    { instanceId: month, col: 0, row: 0, cols: 4, rows: 4 }, { instanceId: weather, col: 4, row: 0, cols: 2, rows: 2 },
  ]
  await call('PUT', path + '/draft', { expectedVersion: draft.version, configuration: draft.configuration })
  assert.deepEqual((await body('GET', path + '/draft')).configuration.pages[0].widgets[0].bindings, { calendar: 'household' })
  const current = await body('GET', path)
  await call('POST', path + '/publications', { expectedVersion: draft.version + 1, expectedRevisionId: current.activeRevisionId }, 201)
  const bound = async () => {
    const { activeRevisionId } = await body('GET', path)
    const { rows } = await pool.query(`
      SELECT instance_id AS "instanceId", input_key AS "inputKey", position, resource_id AS "resourceId"
      FROM haku_v1.display_revision_bindings WHERE display_id = $1 AND revision_id = $2 ORDER BY instance_id = $3 DESC, position
    `, [display.id, activeRevisionId, month])
    return { activeRevisionId, rows: rows.map(row => [row.instanceId === month ? 'month' : 'weather', row.resourceId]) }
  }
  const first = await bound()
  assert.deepEqual(first.rows, [['month', family], ['month', work], ['weather', home]])
  const { rows: [revision] } = await pool.query('SELECT document FROM haku_v1.display_revisions WHERE id = $1', [first.activeRevisionId])
  assert.equal(revision.document.pages[0].widgets[0].bindings.calendar, 'household')

  // Changing the defaults publishes again: calendars in the new order, the holidays calendar last, the chosen weather.
  await body('PUT', '/household/defaults', { calendars: [work], holidayCalendar: family, weather: office, mediaPlayer: null })
  const second = await bound()
  assert.notEqual(second.activeRevisionId, first.activeRevisionId)
  assert.deepEqual(second.rows, [['month', work], ['month', family], ['weather', office]])

  // Saving the same defaults publishes nothing.
  await body('PUT', '/household/defaults', { calendars: [work], holidayCalendar: family, weather: office, mediaPlayer: null })
  assert.equal((await bound()).activeRevisionId, second.activeRevisionId)

  // A calendar a connection adds joins, and the display publishes again on its own.
  await inV1Transaction(pool, db => applyResourceChanges(db, source.id, connection.generation, 2,
    { upserts: [{ key: 'calendar.school', label: 'School', capabilities: ['calendar.range.v1'] }], retiredKeys: [] }))
  const school = (await ids()).get('calendar.school')
  await until(async () => (await bound()).rows.some(([, id]) => id === school), 'the new calendar')
  assert.deepEqual((await bound()).rows, [['month', work], ['month', school], ['month', family], ['weather', office]])

  // A disabled calendar is left out until it is enabled again.
  await inV1Transaction(pool, db => setResourceEnabled(db, source.id, work, false))
  await until(async () => !(await bound()).rows.some(([, id]) => id === work), 'the disabled calendar to leave')

  // The display reads the household's resources, never the marker.
  const pairing = cookie(await pairDisplay(app, { origin, ownerCookie: ownerCookie(), displayId: display.id }))
  const { snapshot } = await createRuntimeProjection(pool, createObservationCache()).read(pairing.split('=')[1])
  assert.deepEqual(snapshot.configuration.pages[0].widgets.map(widget => widget.bindings), [{ calendar: [school, family] }, { weather: office }])
  void lounge
})

test('a household with more than eight calendars publishes them all', { skip: !database }, async t => {
  const { body, call, pool, spaceId, source, connection } = await setup(t)
  await inV1Transaction(pool, db => applyResourceChanges(db, source.id, connection.generation, 2, {
    upserts: Array.from({ length: 10 }, (_, index) => ({ key: 'calendar.extra' + index, label: 'Extra ' + index, capabilities: ['calendar.range.v1'] })),
    retiredKeys: [],
  }))
  const calendars = (await body('GET', '/household/defaults')).resolved.calendars
  assert.equal(calendars.length, 12)
  const display = await body('POST', '/spaces/' + spaceId + '/displays', { screen: { widthCssPx: 800, heightCssPx: 480 }, name: 'Desk' }, 201)
  const definitions = (await body('GET', '/widgets?limit=1000')).items
  const definition = key => definitions.find(item => item.key === key).id
  const path = '/displays/' + display.id
  const month = randomUUID()
  const upNext = randomUUID()
  const draft = await body('GET', path + '/draft')
  draft.configuration.pages[0].widgets = [
    { id: month, definitionId: definition('haku.month'), bindings: { calendar: 'household' }, settings: {} },
    { id: upNext, definitionId: definition('haku.up-next'), bindings: { schedule: 'household' }, settings: {} },
  ]
  draft.configuration.pages[0].layouts.landscape.placements = [
    { instanceId: month, col: 0, row: 0, cols: 4, rows: 4 }, { instanceId: upNext, col: 4, row: 0, cols: 2, rows: 2 },
  ]
  await call('PUT', path + '/draft', { expectedVersion: draft.version, configuration: draft.configuration })
  const current = await body('GET', path)
  await call('POST', path + '/publications', { expectedVersion: draft.version + 1, expectedRevisionId: current.activeRevisionId }, 201)
  const { activeRevisionId } = await body('GET', path)
  const { rows } = await pool.query(`
    SELECT resource_id AS id FROM haku_v1.display_revision_bindings
    WHERE display_id = $1 AND revision_id = $2 AND instance_id = $3 ORDER BY position
  `, [display.id, activeRevisionId, month])
  assert.deepEqual(rows.map(row => row.id), calendars)
})
