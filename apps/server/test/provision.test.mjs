import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { test } from 'node:test'
import pg from 'pg'
import { acquireV1Database } from '../src/v1/database.ts'
import { provisionV1Database } from '../src/v1/provision.ts'
import { checkV1ServingPrivileges, migrateV1Schema, readV1Migrations, v1SchemaIsCurrent } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'

const database = process.env.HAKU_V1_TEST_DATABASE_URL

test('the migration job creates both logins on a new database and leaves existing ones alone', { skip: !database }, async t => {
  const suffix = randomBytes(8).toString('hex')
  const name = 'haku_provision_' + suffix
  const [migrator, serving] = ['haku_migrate_' + suffix, 'haku_serve_' + suffix]
  const url = new URL(database)
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  t.after(async () => {
    try {
      await dropTestDatabase(admin, name, serving)
      await admin.query(`DROP ROLE IF EXISTS ${migrator}`)
    } finally { await admin.end() }
  })
  await admin.query(`CREATE DATABASE ${name}`)
  const connection = { host: url.hostname, port: Number(url.port || 5432), database: name, user: migrator, password: "it's a \\ password" }
  const owner = { user: decodeURIComponent(url.username), password: decodeURIComponent(url.password) }
  const servingLogin = { user: serving, password: 'serving-password' }
  assert.equal(await provisionV1Database(connection, owner, servingLogin), true)
  assert.equal(await provisionV1Database({ ...connection, password: 'other' }, owner, servingLogin), false)

  const lock = await acquireV1Database(connection, 'migrate', () => undefined)
  try {
    const migrations = await readV1Migrations()
    await migrateV1Schema(lock.client, migrations.slice(0, -1), serving)
    assert.equal(await v1SchemaIsCurrent(connection, migrations), false)
    await migrateV1Schema(lock.client, migrations, serving)
    // Readable while another process owns the database, as when Compose runs the job beside a serving Haku.
    assert.equal(await v1SchemaIsCurrent(connection, migrations), true)
  } finally { await lock.close() }
  const client = new pg.Client({ ...connection, ...servingLogin })
  await client.connect()
  try { await checkV1ServingPrivileges(client) } finally { await client.end() }

  await assert.rejects(provisionV1Database(connection, owner, { ...servingLogin, user: 'haku_absent_' + suffix }), /Only the haku_migrate_\w+ database login exists/)
})
