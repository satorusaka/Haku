// The server no longer has a Home Assistant connection of its own (HAK-524): a database that still holds one is not
// upgraded, so nothing it has is lost, and everything that already moved to the extension is.
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { test } from 'node:test'
import pg from 'pg'
import { acquireV1Database } from '../src/v1/database.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'

const database = process.env.HAKU_V1_TEST_DATABASE_URL

test('migration 0137 waits for every Home Assistant connection to move to the extension', { skip: !database }, async t => {
  const suffix = randomBytes(5).toString('hex')
  const [name, role] = ['haku_ha_gone_' + suffix, 'haku_ha_gone_serve_' + suffix]
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  t.after(async () => {
    try {
      await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`)
      await admin.query(`DROP ROLE IF EXISTS ${role}`)
    } finally { await admin.end() }
  })
  await admin.query(`CREATE ROLE ${role} LOGIN`)
  await admin.query(`CREATE DATABASE ${name}`)
  const target = new URL(database)
  target.pathname = '/' + name
  const { client, close } = await acquireV1Database(target.href, 'migrate', () => undefined)
  t.after(close)
  const all = await readV1Migrations()
  await migrateV1Schema(client, all.filter(migration => migration.name < '0137_'), role)

  const [old, live, moved] = [randomUUID(), randomUUID(), randomUUID()]
  const insert = `INSERT INTO haku_v1.integrations (id, name, kind, endpoint, secret_envelope, enabled, status) VALUES ($1, $2, $3, $4, $5, $6, $7)`
  await client.query(insert, [old, 'Old house', 'home-assistant', 'http://10.0.0.2:8123', null, false, 'disabled'])
  await client.query('UPDATE haku_v1.integrations SET retired_at = now() WHERE id = $1', [old])
  await client.query(insert, [live, 'Cabin', 'home-assistant', 'http://10.0.0.3:8123', 'v1.sealed', true, 'ready'])
  await client.query(insert, [moved, 'Flat', 'extension', 'haku-runtime://haku.home-assistant', 'v1.sealed', true, 'ready'])

  // It says what to do, in words the person starting Haku sees, and changes nothing.
  await assert.rejects(migrateV1Schema(client, all, role), error => {
    assert.equal(error.constructor.name, 'V1StartupError')
    assert.match(error.message, /Cabin.*earlier version.*HAKU_HOME_ASSISTANT_EXTENSION/s)
    assert.doesNotMatch(error.message, /Old house|Flat/)
    return true
  })
  assert.deepEqual((await client.query('SELECT name FROM haku_v1.integrations WHERE retired_at IS NULL ORDER BY name')).rows.map(row => row.name), ['Cabin', 'Flat'])

  await client.query(`UPDATE haku_v1.integrations SET retired_at = now(), enabled = false, status = 'disabled', secret_envelope = NULL WHERE id = $1`, [live])
  await migrateV1Schema(client, all, role)
  assert.deepEqual((await client.query('SELECT name FROM haku_v1.integrations WHERE retired_at IS NULL')).rows, [{ name: 'Flat' }])
  await assert.rejects(client.query(insert, [randomUUID(), 'New', 'home-assistant', 'http://10.0.0.4:8123', 'v1.sealed', true, 'connecting']), /integration_kind/)

  // Serving Haku can't point a connection at another provider or extension any more.
  const { rows: [may] } = await client.query(`SELECT ${['kind', 'extension_id', 'provider_instance_id'].map(column =>
    `has_column_privilege($1, 'haku_v1.integrations', '${column}', 'UPDATE') AS ${column}`).join(', ')}`, [role])
  assert.deepEqual(may, { kind: false, extension_id: false, provider_instance_id: false })
})
