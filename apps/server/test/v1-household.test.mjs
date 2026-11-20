import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { test } from 'node:test'
import pg from 'pg'
import { acquireV1Database, inV1Transaction } from '../src/v1/database.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { initializeHousehold } from '../src/v1/modules/identity/bootstrap.ts'
import { listAccessibleSpaces } from '../src/v1/modules/spaces/store.ts'

const database = process.env.HAKU_V1_TEST_DATABASE_URL
const fixtureHash = 'encoded-password-hash-for-test-only'

test('v1 creates one household atomically and scopes Spaces to active accounts', { skip: !database }, async (t) => {
  const suffix = randomBytes(8).toString('hex')
  const databaseName = `haku_household_${suffix}`
  const servingRole = `haku_household_serve_${suffix}`
  const password = randomBytes(20).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  t.after(async () => {
    try {
      await admin.query(`DROP DATABASE IF EXISTS ${databaseName} WITH (FORCE)`)
      await admin.query(`DROP ROLE IF EXISTS ${servingRole}`)
    } finally { await admin.end() }
  })
  await admin.query(`CREATE DATABASE ${databaseName}`)
  await admin.query(`CREATE ROLE ${servingRole} LOGIN PASSWORD '${password}'`)

  const migrationUrl = new URL(database)
  migrationUrl.pathname = '/' + databaseName
  const servingUrl = new URL(migrationUrl)
  servingUrl.username = servingRole
  servingUrl.password = password
  const migration = await acquireV1Database(migrationUrl.href, 'migrate', () => undefined)
  try {
    const migrations = await readV1Migrations()
    const shell = migrations[0]
    // Seed the shell's schema exactly as it existed before this migration.
    await migration.client.query(`
      CREATE SCHEMA haku_v1;
      CREATE TABLE haku_v1.migrations (
        name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now()
      )`)
    await migration.client.query(shell.sql)
    await migration.client.query('INSERT INTO haku_v1.migrations (name, checksum) VALUES ($1, $2)', [shell.name, shell.checksum])
    await migrateV1Schema(migration.client, migrations, servingRole)
    assert.deepEqual((await migration.client.query('SELECT name FROM haku_v1.migrations ORDER BY name')).rows,
      migrations.map(({ name }) => ({ name })))
  } finally { await migration.close() }

  const setup = new pg.Client({ connectionString: migrationUrl.href })
  await setup.connect()
  const app = new pg.Pool({ connectionString: servingUrl.href, max: 4 })
  try {
    const initialize = (name, hash) => inV1Transaction(app, db => initializeHousehold(db, name, hash))
    await assert.rejects(initialize('Failed attempt', ''), { code: '23514' })
    assert.equal((await setup.query('SELECT count(*) FROM haku_v1.accounts')).rows[0].count, '0')
    const attempts = await Promise.all([
      initialize('LocalOwner', fixtureHash),
      initialize('OtherOwner', fixtureHash),
    ])
    const owner = attempts.find(Boolean)
    assert.equal(attempts.filter(Boolean).length, 1)
    assert.equal((await setup.query('SELECT count(*) FROM haku_v1.accounts')).rows[0].count, '1')
    assert.equal((await setup.query('SELECT count(*) FROM haku_v1.spaces')).rows[0].count, '1')
    const { ownerId, defaultSpaceId } = owner
    assert.deepEqual(await listAccessibleSpaces(app, ownerId), [{ id: defaultSpaceId, name: 'Home' }])
    assert.deepEqual(await listAccessibleSpaces(app, randomUUID()), [])

    const editorId = randomUUID()
    const secondSpace = randomUUID()
    const archivedSpace = randomUUID()
    await setup.query(
      'INSERT INTO haku_v1.accounts (id, username, username_key, password_hash) VALUES ($1, $2, $3, $4)',
      [editorId, 'Editor', 'editor', fixtureHash],
    )
    await setup.query("INSERT INTO haku_v1.spaces (id, name, archived) VALUES ($1, 'Office', false), ($2, 'Old Space', true)", [secondSpace, archivedSpace])
    assert.deepEqual(await listAccessibleSpaces(app, editorId), [])
    await setup.query('INSERT INTO haku_v1.space_memberships (account_id, space_id) VALUES ($1, $2), ($1, $3)', [editorId, secondSpace, archivedSpace])
    assert.deepEqual((await listAccessibleSpaces(app, ownerId)).map(space => space.id).sort(), [defaultSpaceId, secondSpace].sort())
    assert.deepEqual(await listAccessibleSpaces(app, editorId), [{ id: secondSpace, name: 'Office' }])
    assert.deepEqual(await listAccessibleSpaces(app, editorId, secondSpace), [])

    await setup.query('DELETE FROM haku_v1.space_memberships WHERE account_id = $1 AND space_id = $2', [editorId, secondSpace])
    assert.deepEqual(await listAccessibleSpaces(app, editorId), [])
    await setup.query('INSERT INTO haku_v1.space_memberships (account_id, space_id) VALUES ($1, $2)', [editorId, secondSpace])
    await setup.query('UPDATE haku_v1.accounts SET enabled = false WHERE id = $1', [editorId])
    assert.deepEqual(await listAccessibleSpaces(app, editorId), [])

    await assert.rejects(setup.query('UPDATE haku_v1.accounts SET enabled = false WHERE id = $1', [ownerId]), { code: '23503' })
    await assert.rejects(setup.query('UPDATE haku_v1.spaces SET archived = true WHERE id = $1', [defaultSpaceId]), { code: '23503' })
    await assert.rejects(app.query("UPDATE haku_v1.accounts SET password_hash = 'arbitrary'"), { code: '42501' })
    await assert.rejects(app.query('UPDATE haku_v1.accounts SET enabled = true WHERE id = $1', [editorId]), { code: '42501' })
    await assert.rejects(app.query('UPDATE haku_v1.schema_identity SET serving_role = current_user'), { code: '42501' })
  } finally {
    await app.end()
    await setup.end()
  }
})
