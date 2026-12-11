import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { test } from 'node:test'
import pg from 'pg'
import { acquireV1Database, inV1Transaction } from '../src/v1/database.ts'
import { connectCalendarSets, mergeCalendars } from '../src/v1/modules/integrations/calendar-sets.ts'
import { activeCatalogIdentities, beginCatalogConnection, registerIntegration, replaceResourceCatalog } from '../src/v1/modules/integrations/catalog.ts'
import { integrationCredentialCipher } from '../src/v1/modules/integrations/credentials.ts'
import { createIntegrationLifecycle } from '../src/v1/modules/integrations/lifecycle.ts'
import { listIntegrations, recordIntegrationStatus } from '../src/v1/modules/integrations/lifecycle-store.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'

const database = process.env.HAKU_V1_TEST_DATABASE_URL
const now = Date.parse('2026-12-08T09:00:00Z')
const event = (title, start, end, extra = {}) => ({ title, start, end, allDay: false, ...extra })
const ready = value => ({ availability: 'ready', receivedAt: '2026-12-08T08:59:00Z', value })
const audit = { actorType: 'system', actorId: null, requestId: '00000000-0000-4000-8000-000000000001' }

async function waitFor(check, timeoutMs = 5000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await check()) return
    await sleep(20)
  }
  assert.fail('Timed out waiting for the condition.')
}

test('calendar sets merge any calendars by start time, numbering each by its place in the set', () => {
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

test('a calendar set stays usable while a calendar is stale or missing, and caps its events at 40', () => {
  const many = Array.from({ length: 30 }, (_, index) =>
    event('Event ' + index, new Date(now + (index + 1) * 3600000).toISOString(), new Date(now + (index + 2) * 3600000).toISOString()))
  const stale = mergeCalendars([
    { label: 'A', position: 0, state: ready({ events: many }) },
    { label: 'B', position: 1, state: { ...ready({ events: many }), availability: 'stale' } },
    { label: 'C', position: 2, state: { availability: 'unavailable', receivedAt: null, value: null } },
  ], now)
  assert.equal(stale.fresh, false)
  assert.equal(stale.value.events.length, 40)
  assert.deepEqual(stale.value.calendars, ['A', 'B', 'C'])
  assert.deepEqual(mergeCalendars([{ label: 'C', position: 0, state: { availability: 'unavailable', receivedAt: null, value: null } }], now),
    { value: null, fresh: false })
})

test('a calendar set follows its calendars as their connections report', async () => {
  const setId = '8d0f3f4e-5d8e-4d55-9f8c-2f7d7a1d1c01'
  const calendar = { setId, position: 0, resourceId: 'r1', integrationId: 'ha', label: 'Family', generation: 'g', connected: true, usable: true }
  const pool = { query: async sql => ({ rows: sql.includes('FROM haku_v1.calendar_sets') ? [{ id: setId, name: 'Everyone' }] : [calendar] }) }
  let listener
  let state = ready({ events: [event('Swimming', new Date(Date.now() + 3600000).toISOString(), new Date(Date.now() + 7200000).toISOString())] })
  const updates = []
  const stale = []
  const session = connectCalendarSets({
    pool, providerInstanceId: 'p', generation: '6f1e1e5c-3c1a-4e1e-9a51-1d0e3c2b1a00', read: () => state,
    markStale: id => stale.push(id), subscribe: callback => { listener = callback; return () => { listener = undefined } },
  }, async update => { updates.push(update) })
  try {
    await waitFor(() => updates.some(update => update.type === 'baseline.end'))
    assert.deepEqual(updates.map(update => update.type), ['ready', 'catalog.complete', 'observations', 'baseline.end'])
    assert.deepEqual(updates[1].resources, [{ key: setId, label: 'Everyone', capabilities: ['calendar.events.v1'], icon: 'calendar' }])
    assert.equal(updates[2].observations[0].value.events[0].calendar, 'Family')
    // Another connection's change is ignored; a calendar's connection changing refreshes the set within a second.
    listener('other')
    await sleep(1200)
    assert.equal(updates.length, 4)
    state = { ...ready({ events: [event('Moved', new Date(Date.now() + 3600000).toISOString(), new Date(Date.now() + 7200000).toISOString())] }), availability: 'stale' }
    listener('ha')
    await waitFor(() => updates.length === 5)
    assert.equal(updates[4].observations[0].value.events[0].title, 'Moved')
    await waitFor(() => stale.includes(setId))
  } finally {
    session.close()
    assert.equal(await session.closed, 'stopped')
    assert.equal(listener, undefined)
  }
})

test('the server keeps calendar sets as resources of one hidden connection', { skip: !database }, async t => {
  const suffix = randomBytes(8).toString('hex')
  const name = `haku_calendar_sets_${suffix}`
  const role = `haku_calendar_serve_${suffix}`
  const rolePassword = randomBytes(24).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  t.after(async () => {
    try { await dropTestDatabase(admin, name, role) } finally { await admin.end() }
  })
  await admin.query(`CREATE DATABASE ${name}`)
  await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD '${rolePassword}'`)
  const db = new URL(database)
  db.pathname = '/' + name
  const migration = await acquireV1Database(db.href, 'migrate', () => undefined)
  try { await migrateV1Schema(migration.client, await readV1Migrations(), role) } finally { await migration.close() }
  const serving = new URL(db)
  serving.username = role
  serving.password = rolePassword
  const pool = new pg.Pool({ connectionString: serving.href })
  const key = randomBytes(32)
  const cipher = integrationCredentialCipher(key)
  const lifecycle = createIntegrationLifecycle(pool, key)
  try {

    // A stand-in for any connection that serves calendars: its catalog and reports are written as a session would.
    const source = await inV1Transaction(pool, db => registerIntegration(db, cipher,
      { name: 'Household HA', kind: 'home-assistant', endpoint: 'http://192.168.1.2:8123', credential: 'token' }, randomUUID()))
    const connection = await inV1Transaction(pool, db => beginCatalogConnection(db, cipher, source.id))
    const identities = await inV1Transaction(pool, async db => {
      await replaceResourceCatalog(db, source.id, connection.generation, 1, [
        { key: 'calendar.family', label: 'Family', capabilities: ['calendar.events.v1'] },
        { key: 'calendar.work', label: 'Work', capabilities: ['calendar.events.v1'] },
        { key: 'light.hall', label: 'Hall', capabilities: ['light.power.v1'] },
      ])
      return activeCatalogIdentities(db, source.id)
    })
    assert.ok(await recordIntegrationStatus(pool, source.id, connection.generation, 'ready'))
    const { observations } = lifecycle
    observations.begin(source.id, connection.generation)
    observations.setCatalog(source.id, connection.generation, identities)
    observations.setConnected(source.id, connection.generation, true)
    const soon = new Date(Date.now() + 3600000).toISOString()
    const later = new Date(Date.now() + 7200000).toISOString()
    const latest = new Date(Date.now() + 10800000).toISOString()
    const report = (calendarKey, events) => observations.record(source.id, connection.generation, [{
      key: calendarKey, capability: 'calendar.events.v1', reportedAt: new Date().toISOString(), availability: 'ready', value: { events },
    }])
    report('calendar.family', [event('Swimming', later, latest)])
    report('calendar.work', [event('Review', soon, later)])
    const byKey = new Map(identities.map(item => [item.key, item.id]))

    const sources = await lifecycle.calendarSets.sources()
    assert.deepEqual(sources.map(item => item.label), ['Family', 'Work'])
    await assert.rejects(lifecycle.calendarSets.save({ name: 'Bad', sources: [byKey.get('light.hall')] }, audit),
      { code: 'CALENDAR_SOURCE_UNAVAILABLE' })

    const setId = await lifecycle.calendarSets.save({ name: 'Everyone', sources: [byKey.get('calendar.family'), byKey.get('calendar.work')] }, audit)
    // The built-in connection doesn't show among the Owner's integrations, nor count against their limit.
    assert.deepEqual((await listIntegrations(pool, null, 50)).map(item => item.id), [source.id])

    const merged = async () => {
      const [set] = await lifecycle.calendarSets.list()
      if (!set?.resourceId) return undefined
      const { rows: [row] } = await pool.query('SELECT integration_id AS "integrationId" FROM haku_v1.resources WHERE id = $1', [set.resourceId])
      const { rows: [integration] } = await pool.query('SELECT connection_generation AS generation, status FROM haku_v1.integrations WHERE id = $1', [row.integrationId])
      return { set, state: observations.read(row.integrationId, integration.generation, set.resourceId, 'calendar.events.v1', integration.status === 'ready') }
    }
    await waitFor(async () => (await merged())?.state.availability === 'ready')
    const { set, state } = await merged()
    assert.equal(set.id, setId)
    assert.equal(set.name, 'Everyone')
    assert.deepEqual(set.sources.map(item => [item.label, item.availability]), [['Family', 'ready'], ['Work', 'ready']])
    assert.deepEqual(state.value.calendars, ['Family', 'Work'])
    assert.deepEqual(state.value.events.map(item => [item.title, item.calendarIndex]), [['Review', 1], ['Swimming', 0]])

    // Reordering and renaming follow on the same resource.
    await lifecycle.calendarSets.save({ name: 'Work first', sources: [byKey.get('calendar.work')] }, audit, setId)
    await waitFor(async () => {
      const current = await merged()
      return current?.set.name === 'Work first' && current.state.value?.calendars.length === 1
    })
    assert.equal((await merged()).set.resourceId, set.resourceId)

    await lifecycle.calendarSets.remove(setId, audit)
    assert.deepEqual(await lifecycle.calendarSets.list(), [])
    await assert.rejects(lifecycle.calendarSets.remove(setId, audit), { code: 'NOT_FOUND' })
    const { rows: audits } = await pool.query(`SELECT action FROM haku_v1.audit_history WHERE action LIKE 'calendar-set.%' ORDER BY sequence`)
    assert.deepEqual(audits.map(row => row.action), ['calendar-set.create', 'calendar-set.update', 'calendar-set.delete'])
  } finally {
    await lifecycle.close()
    await pool.end()
  }
})
