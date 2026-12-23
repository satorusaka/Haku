// Widget versions restart at 1 (HAK-577): a database that holds format 3 widgets keeps them, relabelled, with the digest
// the server would give them. Needs PostgreSQL (HAKU_V1_TEST_DATABASE_URL).
import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import pg from 'pg'
import { acquireV1Database } from '../src/v1/database.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { seedBuiltins } from '../src/v1/modules/widgets/builtins.ts'
import { widgetPackageDigest } from '../src/v1/modules/widgets/catalog.ts'
import { dropTestDatabase } from '../test-support/database.mjs'

const database = process.env.HAKU_V1_TEST_DATABASE_URL
const builtins = JSON.parse(readFileSync(new URL('../src/v1/modules/widgets/builtins.json', import.meta.url), 'utf8'))

/** Stores a widget as servers did before migration 0128, whose tables today's staging code no longer fits. */
async function storeWidget(client, manifest) {
  const definitionId = randomUUID(), id = randomUUID()
  await client.query('INSERT INTO haku_v1.widget_definitions (id, key) VALUES ($1, $2)', [definitionId, manifest.key])
  await client.query('INSERT INTO haku_v1.widget_version_releases (definition_id, release) VALUES ($1, $2)', [definitionId, manifest.release])
  await client.query('INSERT INTO haku_v1.widget_versions (definition_id, id, digest, release, artifact) VALUES ($1, $2, $3, $4, $5)',
    [definitionId, id, widgetPackageDigest(manifest), manifest.release, manifest])
  return { id, definitionId }
}

test('an upgrade relabels saved widgets as format 1 and keeps them', { skip: !database }, async t => {
  const suffix = randomBytes(8).toString('hex')
  const name = `haku_format_${suffix}`, role = `haku_format_serve_${suffix}`
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  t.after(async () => { try { await dropTestDatabase(admin, name, role) } finally { await admin.end() } })
  await admin.query(`CREATE DATABASE ${name}`)
  await admin.query(`CREATE ROLE ${role} LOGIN PASSWORD '${randomBytes(24).toString('hex')}'`)
  const url = new URL(database)
  url.pathname = '/' + name
  const { client, close } = await acquireV1Database(url.href, 'migrate', () => {})
  try {
    const migrations = await readV1Migrations()
    await migrateV1Schema(client, migrations.filter(migration => migration.name < '0128_'), role)

    // Every built-in, and keys, numbers and text that JSON writers order or escape differently.
    const awkward = {
      formatVersion: 3, kind: 'widget', key: 'fixture.awkward', release: '1.0.0', title: 'Quote " slash \\ line\n tab\t \u0001 é 温度 🙂 </b>',
      settings: { 10: 'ten', 9: 'nine', b: 1, B: 2, 'a-b': 3, ab: 4, é: 5, '01': 6 }, numbers: [0, -1.5, 0.000001, 1200, 1e20, 0.1], empty: [{}, [], null, true, ''],
    }
    const before = []
    for (const manifest of [...builtins.map(manifest => ({ ...manifest, formatVersion: 3 })), awkward]) {
      const { id, definitionId } = await storeWidget(client, manifest)
      await client.query('UPDATE haku_v1.widget_definitions SET active_version_id = $2 WHERE id = $1', [definitionId, id])
      before.push({ id, definitionId, manifest })
    }

    await migrateV1Schema(client, migrations, role)

    const { rows } = await client.query(`
      SELECT version.id, version.definition_id AS "definitionId", version.digest, version.artifact, definition.format_version AS format,
        definition.active_version_id = version.id AS active
      FROM haku_v1.widget_versions AS version JOIN haku_v1.widget_definitions AS definition ON definition.id = version.definition_id`)
    assert.equal(rows.length, before.length)
    for (const { id, definitionId, manifest } of before) {
      const row = rows.find(row => row.id === id)
      const relabelled = { ...manifest, formatVersion: 1 }
      assert.deepEqual({ ...row, digest: row.digest === widgetPackageDigest(relabelled) }, { id, definitionId, digest: true, artifact: relabelled, format: 1, active: true }, manifest.key)
    }
  } finally { await close() }

  // The next start finds its own built-ins already there: nothing is staged twice or retired.
  const pool = new pg.Pool({ connectionString: url.href })
  try {
    const count = async () => (await pool.query('SELECT count(*)::int AS count FROM haku_v1.widget_versions')).rows[0].count
    const saved = await count()
    assert.deepEqual((await seedBuiltins(pool)).retired, [])
    assert.equal(await count(), saved)
  } finally { await pool.end() }
})
