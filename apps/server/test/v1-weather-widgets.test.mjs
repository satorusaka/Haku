import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { test } from 'node:test'
import pg from 'pg'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database, inV1Transaction } from '../src/v1/database.ts'
import { activeCatalogIdentities, beginCatalogConnection, registerIntegration, replaceResourceCatalog } from '../src/v1/modules/integrations/catalog.ts'
import { integrationCredentialCipher } from '../src/v1/modules/integrations/credentials.ts'
import { digestToken, opaqueToken } from '../src/v1/modules/identity/sessions.ts'
import { setResourceEnabled } from '../src/v1/modules/spaces/resources.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'

// The weather widgets (0087): Weather 4×2 moves to the Hourly forecast and Forecast 4×2 to the Daily forecast, in drafts
// and published revisions; Weather 2×2 and Forecast 4×4 stay where they are.
const database = process.env.HAKU_V1_TEST_DATABASE_URL
const origin = 'https://haku.test'
const password = 'test-weather-widgets-password'
const weather = 'a3f1c5e7-9b2d-4f6a-8c0e-2d4f6a8c0e31'
const forecast = 'a63f2338-b30a-4549-8a1d-2e31bf33541b'
const hourly = 'f6cb564c-71a7-4d06-b410-ba72eb12d293'
const daily = 'f0c5db06-b110-420b-b593-dc15837f1cc4'

async function server(t, stopBefore) {
  const suffix = randomBytes(8).toString('hex')
  const name = `haku_weather_mig_${suffix}`
  const role = `haku_weather_mig_serve_${suffix}`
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
      { key: 'weather.home', label: 'Home', capabilities: ['weather.forecast.v1'] },
    ])
    return activeCatalogIdentities(db, source.id)
  })
  for (const identity of identities) await inV1Transaction(pool, db => setResourceEnabled(db, source.id, identity.id, true))
  const byKey = new Map(identities.map(item => [item.key, item.id]))
  return { migrate, migrations, pool, call, body, cookie, display, source, connection, identities, byKey, cipher }
}


test('weather widgets move to the new set where their size is gone', { skip: !database }, async t => {
  const setup = await server(t, '0087')
  const { pool, byKey, display, body, call, migrate, migrations } = setup
  const resource = byKey.get('weather.home')
  const path = '/displays/' + display.id
  const ids = { weatherWide: randomUUID(), weatherSmall: randomUUID(), forecastWide: randomUUID(), forecastTall: randomUUID() }
  const draft = await body('GET', path + '/draft')
  const widget = (id, definitionId) => ({ id, definitionId, bindings: { weather: resource }, settings: { label: 'Home' } })
  draft.configuration.pages[0].widgets = [
    widget(ids.weatherWide, weather), widget(ids.weatherSmall, weather), widget(ids.forecastWide, forecast), widget(ids.forecastTall, forecast),
  ]
  draft.configuration.pages[0].layouts.landscape.placements = [
    { instanceId: ids.weatherWide, col: 0, row: 0, cols: 4, rows: 2 },
    { instanceId: ids.weatherSmall, col: 4, row: 0, cols: 2, rows: 2 },
    { instanceId: ids.forecastWide, col: 0, row: 2, cols: 4, rows: 2 },
    { instanceId: ids.forecastTall, col: 6, row: 0, cols: 4, rows: 4 },
  ]
  await call('PUT', path + '/draft', { expectedVersion: draft.version, configuration: draft.configuration })
  const current = await body('GET', path)
  await call('POST', path + '/publications', { expectedVersion: draft.version + 1, expectedRevisionId: current.activeRevisionId }, 201)
  const revisionId = (await body('GET', path)).activeRevisionId
  // In a portrait layout the moving Forecast sits 4×4, which the Daily forecast doesn't offer: it shrinks to 4×2.
  await pool.query(`UPDATE haku_v1.display_drafts SET document = jsonb_set(document, '{pages,0,layouts,portrait}', $2::jsonb) WHERE display_id = $1`,
    [display.id, JSON.stringify({ type: 'grid', placements: [{ instanceId: ids.forecastWide, col: 0, row: 0, cols: 4, rows: 4 }] })])
  const pinnedBefore = await pool.query('SELECT instance_id, version_id FROM haku_v1.display_revision_widgets WHERE display_id = $1 AND revision_id = $2', [display.id, revisionId])
  const before = new Map(pinnedBefore.rows.map(row => [row.instance_id, row.version_id]))

  // Stop before 0099, which moves every published built-in to its Material Symbols release.
  await migrate(migrations.filter(item => item.name < '0099'))
  const expected = { [ids.weatherWide]: hourly, [ids.weatherSmall]: weather, [ids.forecastWide]: daily, [ids.forecastTall]: forecast }
  const documents = await pool.query(`
    SELECT 'draft' AS kind, document FROM haku_v1.display_drafts WHERE display_id = $1
    UNION ALL SELECT 'revision', document FROM haku_v1.display_revisions WHERE display_id = $1 AND id = $2
  `, [display.id, revisionId])
  for (const { kind, document } of documents.rows) {
    const page = document.pages[0]
    assert.deepEqual(Object.fromEntries(page.widgets.map(item => [item.id, item.definitionId])), expected, kind)
    for (const item of page.widgets) assert.deepEqual(item.bindings, { weather: resource }, kind)
    assert.deepEqual(page.layouts.landscape.placements.map(item => [item.cols, item.rows]), [[4, 2], [2, 2], [4, 2], [4, 4]], kind)
  }
  const migratedDraft = documents.rows.find(row => row.kind === 'draft').document
  assert.deepEqual(migratedDraft.pages[0].layouts.portrait.placements.map(item => [item.cols, item.rows]), [[4, 2]])
  const { rows: pinned } = await pool.query(`
    SELECT pinned.instance_id, pinned.definition_id, pinned.version_id, version.release FROM haku_v1.display_revision_widgets AS pinned
    JOIN haku_v1.widget_versions AS version ON version.definition_id = pinned.definition_id AND version.id = pinned.version_id
    WHERE pinned.display_id = $1 AND pinned.revision_id = $2
  `, [display.id, revisionId])
  const byInstance = new Map(pinned.map(row => [row.instance_id, row]))
  assert.deepEqual([byInstance.get(ids.weatherWide).definition_id, byInstance.get(ids.weatherWide).release], [hourly, '1.0.0'])
  assert.deepEqual([byInstance.get(ids.forecastWide).definition_id, byInstance.get(ids.forecastWide).release], [daily, '1.0.0'])
  // Widgets that keep their size keep the version they were published with until the display is published again.
  assert.equal(byInstance.get(ids.weatherSmall).version_id, before.get(ids.weatherSmall))
  assert.equal(byInstance.get(ids.forecastTall).version_id, before.get(ids.forecastTall))

  // The migrated draft publishes again, on Weather 2.0.0, Forecast 2.0.0 and the new widgets.
  const migrated = await body('GET', path + '/draft')
  delete migrated.configuration.pages[0].layouts.portrait
  await call('PUT', path + '/draft', { expectedVersion: migrated.version, configuration: migrated.configuration })
  await call('POST', path + '/publications', { expectedVersion: migrated.version + 1, expectedRevisionId: revisionId }, 201)
})
