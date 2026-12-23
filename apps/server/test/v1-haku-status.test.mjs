// Haku reporting on itself to widgets (HAK-607): its own connection, which the Owner never sees, and what it says about
// integrations, displays and updates.
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { test } from 'node:test'
import pg from 'pg'
import { v2ReportValidator } from '@haku/contracts'
import { standardRegistry } from '@haku/contracts/widgets'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database } from '../src/v1/database.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { createIntegrationLifecycle } from '../src/v1/modules/integrations/lifecycle.ts'
import { integrationTrouble, readHakuReports } from '../src/v1/modules/integrations/providers/haku/reports.ts'
import { readFleetHealth } from '../src/v1/modules/operations/overview.ts'
import { invalidateV1RestoredAccess } from '../src/v1/restore.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'

const database = process.env.HAKU_V1_TEST_DATABASE_URL
const origin = 'https://haku.test'
const all = new Set(['haku.status.v1', 'haku.integrations.v1', 'haku.displays.v1', 'haku.updates.v1'])
const release = version => ({ version, publishedAt: null, url: 'https://example.test', notes: [] })

test('a connection that is only reconnecting is not in trouble yet', () => {
  const now = Date.parse('2026-12-24T08:00:00Z'), ago = ms => new Date(now - ms)
  assert.deepEqual(integrationTrouble('ready', null, now), { state: 'ok', word: 'Connected', since: null })
  assert.equal(integrationTrouble('offline', ago(20_000), now).state, 'ok')
  assert.equal(integrationTrouble('connecting', ago(90_000), now).state, 'down', 'a retry that goes on is offline')
  assert.equal(integrationTrouble('offline', ago(90_000), now).since, ago(90_000).toISOString())
  assert.equal(integrationTrouble('invalidCredentials', ago(1000), now).word, 'Sign in again', 'a refused sign-in won’t mend by itself')
})

test('Haku reports its integrations, displays and updates through a connection the Owner never sees', { skip: !database, timeout: 60_000 }, async t => {
  const suffix = randomBytes(8).toString('hex')
  const name = 'haku_status_' + suffix, role = 'haku_status_serve_' + suffix, rolePassword = randomBytes(24).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  let pool, app, lifecycle, direct
  t.after(async () => {
    await lifecycle?.close()
    await app?.close()
    await pool?.end()
    await direct?.end()
    try { await dropTestDatabase(admin, name, role) } finally { await admin.end() }
  })
  await admin.query('CREATE DATABASE ' + name)
  await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD '${rolePassword}'`)
  const url = new URL(database)
  url.pathname = '/' + name
  const ownerUrl = url.href
  const migration = await acquireV1Database(ownerUrl, 'migrate', () => {})
  try { await migrateV1Schema(migration.client, await readV1Migrations(), role) } finally { await migration.close() }
  direct = new pg.Client({ connectionString: ownerUrl })
  await direct.connect()
  url.username = role
  url.password = rolePassword
  pool = new pg.Pool({ connectionString: url.href })

  let checks = 0
  let latest = { status: 'current', running: null, latest: release('0.2.0') }
  const releases = { version: '0.2.0', check: async () => { checks++; return latest }, checkedAt: () => new Date('2026-12-24T07:00:00Z') }
  const key = randomBytes(32)
  const start = async () => { lifecycle = createIntegrationLifecycle(pool, key, { studioLingerMs: 60_000, hakuStatus: { releases, pollMs: 50 } }) }
  await start()
  const setupCode = opaqueToken()
  app = createV1App(() => true, false, { pool, origin, cursorKey: randomBytes(32), integrations: lifecycle, setup: { digest: digestToken(setupCode), expiresAt: Date.now() + 600_000 } })
  await lifecycle.start()
  const inject = (method, path, payload, cookie) => app.inject({ method, url: '/api/v1' + path, payload, headers: { origin, ...(cookie ? { cookie } : {}) } })
  const login = await inject('POST', '/auth/bootstrap', { code: setupCode, username: 'Owner', password: 'test-only-haku-status-password' })
  const cookie = login.headers['set-cookie'].split(';')[0]
  const owner = async (method, path, status = 200, payload) => {
    const response = await inject(method, path, payload, cookie)
    assert.equal(response.statusCode, status, `${method} ${path} ${response.body}`)
    return response.body ? response.json() : undefined
  }
  const waitFor = async (what, poll) => {
    for (let tick = 0; tick < 400; tick++) {
      const result = await poll()
      if (result) return result
      await sleep(25)
    }
    assert.fail('Never happened: ' + what)
  }
  const row = async () => (await direct.query(`SELECT id, enabled, status, connection_generation AS generation FROM haku_v1.integrations WHERE kind = 'haku'`)).rows
  const [haku] = await waitFor('the connection is ready', async () => { const rows = await row(); return rows[0]?.status === 'ready' && rows })
  await sleep(200)
  assert.equal(checks, 0, 'GitHub is left alone while nothing shows Haku’s updates')

  // To the Owner there is no such integration.
  assert.deepEqual((await owner('GET', '/integrations')).items, [])
  assert.deepEqual((await owner('GET', '/widget-integrations')).items, [])
  for (const [method, path, payload] of [['GET', ''], ['GET', '/resources'], ['GET', '/impact'], ['DELETE', ''], ['POST', '/reconnect']]) {
    await owner(method, `/integrations/${haku.id}${path}`, 404, payload)
  }
  const { integrationsTotal, integrationsReady, resourcesReady, resourcesUnavailable } = await readFleetHealth(pool, lifecycle.observations)
  assert.deepEqual([integrationsTotal, integrationsReady, resourcesReady, resourcesUnavailable], [0, 0, 0, 0])

  const { rows: catalog } = await direct.query('SELECT id, external_key AS key FROM haku_v1.resources WHERE integration_id = $1 ORDER BY catalog_order', [haku.id])
  assert.deepEqual(catalog.map(item => item.key), ['haku.status.v1', 'haku.integrations.v1', 'haku.displays.v1', 'haku.updates.v1'])
  // Studio opening a Space's values puts them in use.
  lifecycle.use.studio()
  const read = async capability => {
    const [current] = await row()
    return lifecycle.observations.read(haku.id, current.generation, catalog.find(item => item.key === capability).id, capability, current.status === 'ready')
  }
  const report = (capability, accept = () => true) => waitFor(capability + ' as expected', async () => {
    const { availability, value } = await read(capability)
    return availability === 'ready' && accept(value) && value
  })
  assert.deepEqual(await report('haku.integrations.v1'), { ready: 0, total: 0, down: 0, items: [] })
  assert.equal((await report('haku.status.v1')).headline, 'All good')
  assert.equal((await report('haku.updates.v1')).note, 'Latest version')
  assert.ok(checks > 0)

  // A connection that dropped keeps the time it dropped through every retry.
  const immich = randomUUID()
  await direct.query(`INSERT INTO haku_v1.integrations (id, name, kind, endpoint, secret_envelope, status)
    SELECT $1, 'Immich', 'home-assistant', 'http://192.168.1.9', secret_envelope, 'ready' FROM haku_v1.integrations WHERE kind = 'haku'`, [immich])
  const since = async () => (await direct.query('SELECT not_ready_since AS at FROM haku_v1.integrations WHERE id = $1', [immich])).rows[0].at
  assert.equal(await since(), null)
  await report('haku.integrations.v1', value => value.ready === 1 && value.items[0].word === 'Connected')
  await direct.query(`UPDATE haku_v1.integrations SET status = 'offline' WHERE id = $1`, [immich])
  const dropped = await since()
  assert.ok(dropped)
  for (const status of ['connecting', 'offline']) await direct.query('UPDATE haku_v1.integrations SET status = $2 WHERE id = $1', [immich, status])
  assert.deepEqual(await since(), dropped)
  assert.equal((await readHakuReports(pool, releases, all, dropped.getTime() + 30_000)).get('haku.status.v1').ok, true, 'Short drops stay quiet.')
  const later = await readHakuReports(pool, releases, all, dropped.getTime() + 120_000)
  assert.deepEqual(later.get('haku.integrations.v1'), { ready: 0, total: 1, down: 1, items: [
    { icon: 'home', name: 'Immich', detail: 'Can’t be reached', state: 'down', word: 'Offline', since: dropped.toISOString() }] })

  // A display with a screen, last seen a while ago. One without a screen isn't counted.
  const { rows: [space] } = await direct.query('SELECT id FROM haku_v1.spaces LIMIT 1')
  const spaceId = space?.id ?? (await owner('POST', '/spaces', 201, { name: 'Home' })).id
  const kitchen = randomUUID()
  for (const [id, label] of [[kitchen, 'Kitchen'], [randomUUID(), 'Unpaired']]) {
    await direct.query('INSERT INTO haku_v1.displays (id, space_id, name) VALUES ($1, $2, $3)', [id, spaceId, label])
  }
  await direct.query(`INSERT INTO haku_v1.display_pairings (id, display_id, token_digest) VALUES ($1, $2, $3)`, [randomUUID(), kitchen, randomBytes(32)])
  assert.equal((await report('haku.displays.v1', value => value.total === 1)).items[0].word, 'Online')
  await direct.query(`UPDATE haku_v1.display_pairings SET created_at = now() - interval '1 day', last_seen_at = now() - interval '1 hour'`)
  const offline = await report('haku.displays.v1', value => value.down === 1)
  assert.equal(offline.items[0].name, 'Kitchen')
  assert.ok(Date.now() - Date.parse(offline.items[0].since) > 3_500_000)

  // A newer Haku is an update, not trouble.
  latest = { status: 'available', running: null, latest: release('0.3.0') }
  const updates = await report('haku.updates.v1', value => value.haku)
  assert.deepEqual([updates.headline, updates.note, updates.latest, updates.items[0].to], ['1 update', '0.3.0 is ready', '0.3.0', '0.3.0'])
  const status = await report('haku.status.v1', value => value.updates === 1 && !value.ok)
  assert.deepEqual([status.headline, status.detail], ['1 problem', 'Kitchen'])
  latest = { status: 'unknown', running: null, latest: null }
  assert.equal((await report('haku.updates.v1', value => value.fresh)).headline, 'Couldn’t check')

  for (const [capability, value] of await readHakuReports(pool, releases, all)) {
    assert.ok(v2ReportValidator(standardRegistry[capability]).safeParse(value).success, capability)
  }

  // A restore turns every connection off; the next start puts Haku's own back, with the same resources.
  await lifecycle.close()
  const lock = await acquireV1Database(ownerUrl, 'migrate', () => {})
  try { await invalidateV1RestoredAccess(lock.client) } finally { await lock.close() }
  assert.equal((await row())[0].enabled, false)
  await start()
  await lifecycle.start()
  const again = await waitFor('the connection returns after a restore', async () => { const rows = await row(); return rows[0].status === 'ready' && rows })
  assert.deepEqual(again.map(item => item.id), [haku.id])
})
