import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { test } from 'node:test'
import pg from 'pg'
import { acquireV1Database } from '../src/v1/database.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'

const database = process.env.HAKU_V1_TEST_DATABASE_URL

// HAK-508: 'external' connections become 'extension' (a runtime module) or 'adapter' (a WebSocket adapter), and HAK-522
// retires the adapters.
test('migrations 0114, 0118 and 0120 keep runtime connections and their settings, and retire external adapters', { skip: !database }, async t => {
  const suffix = randomBytes(8).toString('hex')
  const databaseName = 'haku_kinds_' + suffix
  const role = 'haku_kinds_serve_' + suffix
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  t.after(async () => {
    try { await dropTestDatabase(admin, databaseName, role) } finally { await admin.end() }
  })
  await admin.query(`CREATE DATABASE ${databaseName}`)
  await admin.query(`CREATE ROLE ${role} LOGIN`)
  const target = new URL(database)
  target.pathname = '/' + databaseName
  const { client, close } = await acquireV1Database(target.href, 'migrate', () => undefined)
  try {
    const migrations = await readV1Migrations()
    await migrateV1Schema(client, migrations.filter(migration => migration.name < '0114_'), role)
    const runtime = randomUUID()
    const adapter = randomUUID()
    const insert = `INSERT INTO haku_v1.integrations (id, name, kind, endpoint, enabled, status) VALUES ($1, $2, 'external', $3, false, 'disabled')`
    await client.query(insert, [runtime, 'Buses', 'haku-runtime://example.buses'])
    await client.query(insert, [adapter, 'Sensors', 'wss://adapter.test/ws'])
    await client.query(`INSERT INTO haku_v1.resources (integration_id, external_key, label, capabilities)
      SELECT id, 'value', 'Reading', ARRAY['sensor.number.v1'] FROM haku_v1.integrations`)
    // An installed release whose manifest still says `adapter` (HAK-519).
    const extension = randomUUID()
    const settings = [{ key: 'accountKey', label: 'Account key', type: 'text', secret: true, required: true, maxLength: 64 }]
    const manifest = { id: 'example.buses', version: '1.0.0', adapter: { household: true, settings } }
    await client.query(`WITH extension AS (
        INSERT INTO haku_v1.extensions (id, github_id, repository, package_key, curated) VALUES ($1, '1', 'example/buses', 'example.buses', false))
      INSERT INTO haku_v1.extension_releases (extension_id, version, commit_sha, manifest_digest, manifest) VALUES ($1, '1.0.0', $2, $3, $4)`,
    [extension, 'a'.repeat(40), 'b'.repeat(64), manifest])
    await migrateV1Schema(client, migrations, role)
    const release = await client.query('SELECT manifest, manifest_digest AS digest FROM haku_v1.extension_releases')
    assert.deepEqual(release.rows, [{ manifest: { id: 'example.buses', version: '1.0.0', connection: { household: true, settings } }, digest: 'b'.repeat(64) }],
      '0120 renames the key and keeps the published digest')
    const { rows } = await client.query(`SELECT id, kind, retired_at IS NOT NULL AS retired,
      (SELECT bool_and(resource.retired_at IS NOT NULL) FROM haku_v1.resources AS resource WHERE resource.integration_id = integration.id) AS "resourcesRetired"
      FROM haku_v1.integrations AS integration ORDER BY name`)
    assert.deepEqual(rows, [
      { id: runtime, kind: 'extension', retired: false, resourcesRetired: false },
      { id: adapter, kind: 'adapter', retired: true, resourcesRetired: true },
    ])
    // An extension connection always names a module, and nothing else does.
    await assert.rejects(client.query(`UPDATE haku_v1.integrations SET endpoint = 'wss://elsewhere.test' WHERE id = $1`, [runtime]), { code: '23514' })
    await assert.rejects(client.query(`INSERT INTO haku_v1.integrations (id, name, kind, endpoint, enabled, status) VALUES ($1, 'New', 'adapter', 'wss://adapter.test/ws', false, 'disabled')`,
      [randomUUID()]), { code: '23514' })
    await assert.rejects(client.query(`UPDATE haku_v1.integrations SET kind = 'external' WHERE id = $1`, [adapter]), { code: '23514' })
  } finally { await close() }
})
