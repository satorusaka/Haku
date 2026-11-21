import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { test } from 'node:test'
import pg from 'pg'
import { createV1App } from '../src/v1/app.ts'
import { acquireV1Database, verifyV1Lock } from '../src/v1/database.ts'
import { verifyV1Retention } from '../test-support/verify-v1-retention.mjs'
import { checkV1Schema, checkV1ServingPrivileges, migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'

const testDatabase = process.env.HAKU_V1_TEST_DATABASE_URL

test('v1 liveness and readiness have separate responses and server-generated request IDs', async (t) => {
  let ready = false
  const app = createV1App(() => ready, false)
  t.after(() => app.close())
  const live = await app.inject('/health/live')
  assert.equal(live.statusCode, 200)
  assert.deepEqual(live.json(), { status: 'ok' })
  const unready = await app.inject('/health/ready')
  assert.equal(unready.statusCode, 503)
  assert.deepEqual(unready.json(), { status: 'unavailable' })
  const denied = await app.inject('/api/v1/example')
  assert.equal(denied.statusCode, 503)

  ready = true
  assert.equal((await app.inject('/health/ready')).statusCode, 200)
  const unknown = await app.inject({ url: '/api/v1/example', headers: { 'x-request-id': 'client-supplied' } })
  assert.equal(unknown.statusCode, 404)
  assert.match(unknown.headers['content-type'], /^application\/problem\+json/)
  assert.equal(unknown.headers['cache-control'], 'no-store')
  assert.match(unknown.json().requestId, /^[0-9a-f-]{36}$/)
  assert.equal(unknown.json().requestId, unknown.headers['x-request-id'])
  assert.equal(unknown.json().code, 'NOT_FOUND')
})

test('v1 PostgreSQL bootstraps atomically and keeps serving privileges separate', { skip: !testDatabase }, async (t) => {
  const suffix = randomBytes(8).toString('hex')
  const db = `haku_v1_${suffix}`
  const role = `haku_serve_${suffix}`
  const password = randomBytes(20).toString('hex')
  const admin = new pg.Client({ connectionString: testDatabase })
  await admin.connect()
  t.after(async () => {
    try {
      await admin.query(`DROP DATABASE IF EXISTS ${db} WITH (FORCE)`)
      await admin.query(`DROP ROLE IF EXISTS ${role}`)
    } finally { await admin.end() }
  })
  await admin.query(`CREATE DATABASE ${db}`)
  await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD '${password}'`)
  const migratorUrl = new URL(testDatabase)
  migratorUrl.pathname = '/' + db
  const serverUrl = new URL(migratorUrl)
  serverUrl.username = role
  serverUrl.password = password

  const migrations = await readV1Migrations()
  const broken = { name: '9999_break.sql', sql: 'CREATE TABLE haku_v1.incomplete (id integer); SELECT 1 / 0;', checksum: 'a'.repeat(64) }
  const lock = await acquireV1Database(migratorUrl.href, 'migrate', () => undefined)
  try {
    await verifyV1Lock(lock.client)
    await assert.rejects(acquireV1Database(serverUrl.href, 'serve', () => undefined), /Another Haku v1/)
    await assert.rejects(checkV1Schema(lock.client, migrations), { code: '42P01' })
    await assert.rejects(migrateV1Schema(lock.client, [...migrations, broken], role), { code: '22012' })
    assert.equal((await lock.client.query("SELECT to_regnamespace('haku_v1') AS schema")).rows[0].schema, null)

    await lock.client.query("CREATE TABLE public.haku_owner (id integer); INSERT INTO public.haku_owner VALUES (1)")
    await assert.rejects(migrateV1Schema(lock.client, migrations, role), /fresh, dedicated database/)
    assert.equal((await lock.client.query('SELECT id FROM public.haku_owner')).rows[0].id, 1)
    await lock.client.query('DROP TABLE public.haku_owner')

    await migrateV1Schema(lock.client, migrations.slice(0, -1), role)
    await migrateV1Schema(lock.client, migrations, role)
    await migrateV1Schema(lock.client, migrations, role)
    await assert.rejects(migrateV1Schema(lock.client, [...migrations, broken], role), { code: '22012' })
    await checkV1Schema(lock.client, migrations)
    await assert.rejects(checkV1Schema(lock.client, [{ ...migrations[0], checksum: '0'.repeat(64) }]), /history does not match/)
    await assert.rejects(checkV1ServingPrivileges(lock.client), /restricted database login/)
  } finally { await lock.close() }

  let signalLoss
  const lost = new Promise(resolve => { signalLoss = resolve })
  const server = await acquireV1Database(serverUrl.href, 'serve', signalLoss)
  try {
    await checkV1Schema(server.client, migrations)
    await checkV1ServingPrivileges(server.client)
    await assert.rejects(acquireV1Database(migratorUrl.href, 'migrate', () => undefined), /Another Haku v1/)
    await assert.rejects(server.client.query('DELETE FROM haku_v1.migrations'), { code: '42501' })
    await assert.rejects(server.client.query('CREATE TABLE haku_v1.forbidden (id integer)'), { code: '42501' })
    await t.test('bounded history maintenance preserves protected records and leaves busy rows alone', async () => {
      const fixture = new pg.Client({ connectionString: migratorUrl.href })
      await fixture.connect()
      try { await verifyV1Retention(fixture, server.client) }
      finally { await fixture.end() }
    })
    const { rows: [backend] } = await server.client.query('SELECT pg_backend_pid() AS pid')
    await admin.query('SELECT pg_terminate_backend($1)', [backend.pid])
    await lost
    assert.equal(server.isHeld(), false)
  } finally { await server.close() }
  const restarted = await acquireV1Database(serverUrl.href, 'serve', () => undefined)
  try { await checkV1Schema(restarted.client, migrations) }
  finally { await restarted.close() }
})
