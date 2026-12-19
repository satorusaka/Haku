import assert from 'node:assert/strict'
import { v1HouseholdDefaultsDocumentSchema } from '@haku/contracts'
import { randomBytes, randomUUID } from 'node:crypto'
import { test } from 'node:test'
import pg from 'pg'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database, inV1Transaction } from '../src/v1/database.ts'
import { activeCatalogIdentities, applyResourceChanges, beginCatalogConnection, registerIntegration, replaceResourceCatalog } from '../src/v1/modules/integrations/catalog.ts'
import { integrationCredentialCipher } from '../src/v1/modules/integrations/credentials.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { setResourceEnabled } from '../src/v1/modules/spaces/resources.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'

// Household defaults (HAK-472): the calendars, holidays calendar, weather source and media player widgets follow.
const database = process.env.HAKU_V1_TEST_DATABASE_URL
const origin = 'https://haku.test'
const password = 'test-household-defaults-password'

test('household defaults start from connected calendars, follow new ones and drop retired ones', { skip: !database }, async t => {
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

  // A connection with two calendars, a weather source, a player and a light, before defaults exist.
  const cipher = integrationCredentialCipher(randomBytes(32))
  const source = await inV1Transaction(pool, db => registerIntegration(db, cipher,
    { name: 'Household HA', kind: 'home-assistant', endpoint: 'http://127.0.0.1:9', credential: 'token' }, randomUUID()))
  const connection = await inV1Transaction(pool, db => beginCatalogConnection(db, cipher, source.id))
  await inV1Transaction(pool, db => replaceResourceCatalog(db, source.id, connection.generation, 1, [
    { key: 'calendar.work', label: 'Work', capabilities: ['calendar.range.v1'] },
    { key: 'calendar.family', label: 'Family', capabilities: ['calendar.range.v1'] },
    { key: 'weather.home', label: 'Home', capabilities: ['weather.forecast.v1'] },
    { key: 'weather.office', label: 'Office', capabilities: ['weather.forecast.v1'] },
    { key: 'media.lounge', label: 'Lounge', capabilities: ['media.playback.v1'] },
    { key: 'light.hall', label: 'Hall', capabilities: ['light.power.v1'] },
  ]))
  await migrate(migrations)
  const ids = async () => new Map((await inV1Transaction(pool, db => activeCatalogIdentities(db, source.id))).map(item => [item.key, item.id]))
  let byKey = await ids()
  const [family, work, home, office, lounge, hall] = ['calendar.family', 'calendar.work', 'weather.home', 'weather.office', 'media.lounge', 'light.hall'].map(key => byKey.get(key))

  const code = opaqueToken()
  const app = state.app = createV1App(() => true, process.env.HAKU_TEST_LOG === '1', { pool, origin, cursorKey: randomBytes(32), setup: { digest: digestToken(code), expiresAt: Date.now() + 600_000 } })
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
  const invite = await body('POST', '/invitations', { spaceIds: [spaceId] }, 201)
  const editor = cookie(await call('POST', '/auth/invitations/redeem', { code: invite.code, username: 'Editor', password }, 201, ''))

  // Calendars already connected start the list in picker order; Automatic picks the first weather source and player.
  const initial = v1HouseholdDefaultsDocumentSchema.parse(await body('GET', '/household/defaults', undefined, 200, editor))
  assert.deepEqual(initial, {
    calendars: [family, work], addNewCalendars: true, holidayCalendar: null, weather: null, mediaPlayer: null,
    resolved: { calendars: [family, work], holidayCalendar: null, weather: home, mediaPlayer: lounge },
  })

  // Only the Owner changes them, and only to current resources of the right kind.
  const choice = { calendars: [work, family], addNewCalendars: true, holidayCalendar: null, weather: office, mediaPlayer: null }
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

  // With Add new calendars off, a new calendar stays out.
  await body('PUT', '/household/defaults', { ...choice, addNewCalendars: false, holidayCalendar: school })
  await change([{ key: 'calendar.gym', label: 'Gym', capabilities: ['calendar.range.v1'] }])
  assert.deepEqual((await body('GET', '/household/defaults')).calendars, [work, family])

  // A disabled calendar stays in the list but isn't used until it is enabled again.
  await inV1Transaction(pool, db => setResourceEnabled(db, source.id, family, false))
  let current = await body('GET', '/household/defaults')
  assert.deepEqual([current.calendars, current.resolved.calendars], [[work, family], [work]])
  await inV1Transaction(pool, db => setResourceEnabled(db, source.id, family, true))

  // A retired resource leaves every default it was in; a chosen source going away falls back to Automatic.
  await change([], ['calendar.work', 'calendar.school', 'weather.office'])
  current = await body('GET', '/household/defaults')
  assert.deepEqual(current, {
    calendars: [family], addNewCalendars: false, holidayCalendar: null, weather: null, mediaPlayer: null,
    resolved: { calendars: [family], holidayCalendar: null, weather: home, mediaPlayer: lounge },
  })

  const activity = await body('GET', '/owner/audit?limit=20')
  assert.ok(activity.items.some(item => item.action === 'household.defaults.set'))
})
