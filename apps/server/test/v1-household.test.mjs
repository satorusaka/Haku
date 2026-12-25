import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { test } from 'node:test'
import pg from 'pg'
import { acquireV1Database, inV1Transaction } from '../src/v1/database.ts'
import { migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { initializeHousehold } from '../src/v1/modules/identity/bootstrap.ts'
import { applyResourceChanges, beginCatalogConnection, registerIntegration, replaceResourceCatalog } from '../src/v1/modules/integrations/catalog.ts'
import { integrationCredentialCipher } from '../src/v1/modules/integrations/credentials.ts'
import { listIntegrationResources, listSpaceResources } from '../src/v1/modules/spaces/resources.ts'
import { listAccessibleSpaces } from '../src/v1/modules/spaces/store.ts'
import { dropTestDatabase } from '../test-support/database.mjs'

const database = process.env.HAKU_V1_TEST_DATABASE_URL
const fixtureHash = 'encoded-password-hash-for-test-only'

test('v1 integration credentials authenticate their version, encryption key and integration ID', () => {
  const cipher = integrationCredentialCipher(randomBytes(32))
  const anotherKey = integrationCredentialCipher(randomBytes(32))
  const id = randomUUID()
  const credential = 'disposable integration credential'
  const envelope = cipher.seal(id, credential)
  assert.notEqual(cipher.seal(id, credential), envelope)
  assert.equal(cipher.open(id, envelope), credential)
  assert.throws(() => cipher.open(randomUUID(), envelope))
  assert.throws(() => anotherKey.open(id, envelope))
  assert.throws(() => cipher.open(id, envelope.replace('v1.', 'v2.')))
  const tampered = Buffer.from(envelope.slice(3), 'base64url')
  tampered[tampered.length - 1] ^= 1
  assert.throws(() => cipher.open(id, 'v1.' + tampered.toString('base64url')))
})

test('v1 creates one household atomically and scopes Spaces to active accounts', { skip: !database }, async (t) => {
  const suffix = randomBytes(8).toString('hex')
  const databaseName = `haku_household_${suffix}`
  const servingRole = `haku_household_serve_${suffix}`
  const password = randomBytes(20).toString('hex')
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  t.after(async () => {
    try {
      await dropTestDatabase(admin, databaseName, servingRole)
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
    assert.deepEqual(await listAccessibleSpaces(app, ownerId), [{ id: defaultSpaceId, name: 'Home', isDefault: true }])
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
    assert.deepEqual(await listAccessibleSpaces(app, editorId), [{ id: secondSpace, name: 'Office', isDefault: false }])
    assert.deepEqual(await listAccessibleSpaces(app, editorId, secondSpace), [])

    await setup.query('DELETE FROM haku_v1.space_memberships WHERE account_id = $1 AND space_id = $2', [editorId, secondSpace])
    assert.deepEqual(await listAccessibleSpaces(app, editorId), [])
    await setup.query('INSERT INTO haku_v1.space_memberships (account_id, space_id) VALUES ($1, $2)', [editorId, secondSpace])
    await setup.query('UPDATE haku_v1.accounts SET enabled = false WHERE id = $1', [editorId])
    assert.deepEqual(await listAccessibleSpaces(app, editorId), [])

    await assert.rejects(setup.query('UPDATE haku_v1.accounts SET enabled = false WHERE id = $1', [ownerId]), { code: '23503' })
    await assert.rejects(setup.query('UPDATE haku_v1.spaces SET archived = true WHERE id = $1', [defaultSpaceId]), { code: '23503' })
    await assert.rejects(app.query("UPDATE haku_v1.accounts SET username_key = 'arbitrary'"), { code: '42501' })
    await assert.rejects(app.query('DELETE FROM haku_v1.accounts WHERE id = $1', [editorId]), { code: '42501' })
    await assert.rejects(app.query('UPDATE haku_v1.schema_identity SET serving_role = current_user'), { code: '42501' })

    await t.test('a device part names the device it belongs to (ADR-036)', async () => {
      const cipher = integrationCredentialCipher(randomBytes(32))
      const integration = await inV1Transaction(app, db => registerIntegration(db, cipher,
        { name: 'Parts', kind: 'extension', endpoint: 'haku-runtime://haku.home-assistant', credential: 'disposable integration credential' }))
      const { generation } = await inV1Transaction(app, db => beginCatalogConnection(db, cipher, integration.id))
      const device = { key: 'aircon', label: 'Bedroom AC', capabilities: ['climate.control.v1'] }
      const part = { key: 'aircon#fan_mode', label: 'Bedroom AC · Fan mode', capabilities: ['control.mode.v1'], partOf: 'aircon' }
      const orphan = { key: 'gone#fan_mode', label: 'Gone · Fan mode', capabilities: ['control.mode.v1'], partOf: 'gone' }
      assert.equal(await inV1Transaction(app, db => replaceResourceCatalog(db, integration.id, generation, 1, [device, part, orphan])), true)
      const owned = await inV1Transaction(app, db => listIntegrationResources(db, integration.id, null, 50))
      const byLabel = label => owned.find(item => item.label === label)
      assert.equal(byLabel('Bedroom AC · Fan mode').partOf, byLabel('Bedroom AC').id, 'the device, by its resource ID')
      assert.equal(Object.hasOwn(byLabel('Bedroom AC'), 'partOf'), false, 'a device is part of nothing')
      assert.equal(Object.hasOwn(byLabel('Gone · Fan mode'), 'partOf'), false, 'a device the catalog no longer lists')
      const spaced = await inV1Transaction(app, db => listSpaceResources(db, ownerId, defaultSpaceId, null, 50, { capability: 'control.mode.v1' }))
      assert.equal(spaced.find(item => item.label === part.label)?.partOf, byLabel('Bedroom AC').id)
      // A part may name its device before the catalog lists it, and stops naming it once the device is retired.
      assert.equal(await inV1Transaction(app, db => applyResourceChanges(db, integration.id, generation, 2, { upserts: [], retiredKeys: ['aircon'] })), true)
      const after = await inV1Transaction(app, db => listIntegrationResources(db, integration.id, null, 50))
      assert.equal(Object.hasOwn(after.find(item => item.label === part.label), 'partOf'), false)
    })

    await t.test('integration catalog fences generations and keeps a returning resource its identity', async () => {
      const cipher = integrationCredentialCipher(randomBytes(32))
      const credential = 'disposable integration credential'
      const add = (name, kind, endpoint) => inV1Transaction(app, db =>
        registerIntegration(db, cipher, { name, kind, endpoint, credential }))
      const begin = id => inV1Transaction(app, db => beginCatalogConnection(db, cipher, id))
      const replace = (id, generation, sequence, descriptors) => inV1Transaction(app, db =>
        replaceResourceCatalog(db, id, generation, sequence, descriptors))
      const patch = (id, generation, sequence, upserts, retiredKeys) => inV1Transaction(app, db =>
        applyResourceChanges(db, id, generation, sequence, { upserts, retiredKeys }))
      const live = async id => (await app.query(`
        SELECT id, external_key, label FROM haku_v1.resources
        WHERE integration_id = $1 AND retired_at IS NULL ORDER BY external_key
      `, [id])).rows
      const sensor = { key: 'value', label: 'Temperature', capabilities: ['sensor.number.v1'] }
      const home = await add('Home Assistant', 'extension', 'haku-runtime://haku.home-assistant')
      const cabin = await add('Cabin', 'extension', 'haku-runtime://haku.home-assistant')
      assert.deepEqual(Object.keys(home).sort(), ['enabled', 'id', 'kind', 'name'])
      const { rows: [record] } = await setup.query('SELECT secret_envelope FROM haku_v1.integrations WHERE id = $1', [home.id])
      assert.match(record.secret_envelope, /^v1\./)
      assert.ok(!record.secret_envelope.includes(credential))
      const initial = await begin(home.id)
      const other = await begin(cabin.id)
      assert.equal(initial.credential, credential)
      assert.equal(initial.endpoint, 'haku-runtime://haku.home-assistant')
      assert.equal(await patch(home.id, initial.generation, 1, [sensor], []), false)
      assert.equal(await replace(home.id, initial.generation, 2, [sensor]), true)
      assert.equal(await replace(cabin.id, other.generation, 3, [sensor]), true)
      const [first] = await live(home.id)
      const [distinct] = await live(cabin.id)
      assert.notEqual(first.id, distinct.id)
      assert.equal(await patch(home.id, initial.generation, 2, [], ['value']), false)
      assert.equal(await patch(home.id, initial.generation, 4, [{ ...sensor, label: 'Indoor temperature' }], []), true)
      assert.deepEqual((await live(home.id))[0], { ...first, label: 'Indoor temperature' })

      const reconnect = await begin(home.id)
      assert.equal(await patch(home.id, initial.generation, 5, [], ['value']), false)
      await assert.rejects(replace(home.id, reconnect.generation, 2, [sensor, sensor]), /repeated resource keys/)
      await assert.rejects(replace(home.id, reconnect.generation, 2, [{ ...sensor, key: 'é'.repeat(65) }]))
      assert.equal((await live(home.id))[0].id, first.id)
      assert.equal(await replace(home.id, reconnect.generation, 2, []), true)
      assert.deepEqual(await live(home.id), [])
      const retired = await setup.query('SELECT retired_at, enablement_id FROM haku_v1.resources WHERE id = $1', [first.id])
      assert.ok(retired.rows[0].retired_at)
      const before = retired.rows[0].enablement_id
      assert.equal(await patch(home.id, reconnect.generation, 4, [sensor], []), true)
      // A key that comes back is the same resource, so what was bound to it works again (HAK-550).
      const [reappeared] = await live(home.id)
      assert.equal(reappeared.id, first.id)
      const enablement = async () => (await setup.query('SELECT enablement_id FROM haku_v1.resources WHERE id = $1', [first.id])).rows[0].enablement_id
      // Commands queued before it went away name its old enablement, so they can't run now.
      assert.ok(await enablement())
      assert.notEqual(await enablement(), before)
      await assert.rejects(patch(home.id, reconnect.generation, 5, [sensor], ['value']), /repeated resource keys/)
      assert.equal((await live(home.id))[0].id, reappeared.id)
      assert.equal((await live(cabin.id))[0].id, distinct.id)
      assert.equal(await patch(home.id, reconnect.generation, 5, [], ['value']), true)
      assert.deepEqual(await live(home.id), [])
      // It also comes back with a whole catalog, and one the Owner turned off stays off.
      await setup.query('UPDATE haku_v1.resources SET enablement_id = NULL, disabled_at = now() WHERE id = $1', [first.id])
      assert.equal(await replace(home.id, (await begin(home.id)).generation, 1, [{ ...sensor, label: 'Back again' }]), true)
      assert.deepEqual(await live(home.id), [{ ...first, label: 'Back again' }])
      assert.equal(await enablement(), null)
      await assert.rejects(app.query('DELETE FROM haku_v1.resources WHERE id = $1', [reappeared.id]), { code: '42501' })

      await setup.query('UPDATE haku_v1.integrations SET secret_envelope = $2 WHERE id = $1', [cabin.id, record.secret_envelope])
      await assert.rejects(begin(cabin.id))
      assert.equal(await patch(cabin.id, other.generation, 4, [], ['value']), true)
      await setup.query('UPDATE haku_v1.integrations SET enabled = false WHERE id = $1', [cabin.id])
      assert.equal(await begin(cabin.id), null)
      assert.equal(await patch(cabin.id, other.generation, 5, [sensor], []), false)
    })
  } finally {
    await app.end()
    await setup.end()
  }
})
