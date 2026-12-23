import assert from 'node:assert/strict'
import { randomBytes, randomUUID } from 'node:crypto'
import { test } from 'node:test'
import pg from 'pg'
import { acquireV1Database } from '../src/v1/database.ts'
import { initializeHousehold } from '../src/v1/modules/identity/bootstrap.ts'
import { invalidateV1RestoredAccess } from '../src/v1/restore.ts'
import { checkV1Schema, migrateV1Schema, readV1Migrations } from '../src/v1/schema.ts'
import { dropTestDatabase } from '../test-support/database.mjs'

const database = process.env.HAKU_V1_TEST_DATABASE_URL

test('v1 forward migration preserves data and restore cancels prior authority and work atomically', { skip: !database }, async t => {
  const suffix = randomBytes(8).toString('hex')
  const databaseName = 'haku_restore_' + suffix
  const role = 'haku_restore_serve_' + suffix
  const admin = new pg.Client({ connectionString: database })
  await admin.connect()
  t.after(async () => {
    try {
      await dropTestDatabase(admin, databaseName, role)
    } finally { await admin.end() }
  })
  await admin.query(`CREATE DATABASE ${databaseName}`)
  await admin.query(`CREATE ROLE ${role} LOGIN`)
  const target = new URL(database)
  target.pathname = '/' + databaseName
  const { client, close } = await acquireV1Database(target.href, 'migrate', () => undefined)
  try {
    const migrations = await readV1Migrations()
    const previous = migrations.filter(migration => migration.name < '0025_')
    await migrateV1Schema(client, previous, role)
    await client.query('BEGIN')
    const { ownerId, defaultSpaceId: space } = await initializeHousehold(client, 'Recovery Owner', 'test-hash')
    await client.query('COMMIT')
    const editor = randomUUID()
    await client.query("INSERT INTO haku_v1.accounts (id, username, username_key, password_hash) VALUES ($1, 'Editor', 'editor', 'test-hash')", [editor])
    await client.query('INSERT INTO haku_v1.space_memberships (account_id, space_id) VALUES ($1, $2)', [editor, space])
    const display = randomUUID()
    const revision = randomUUID()
    const pair = randomUUID()
    const integration = randomUUID()
    const provider = randomUUID()
    const generation = randomUUID()
    const rule = randomUUID()
    const activation = randomUUID()
    const event = randomUUID()
    const instance = randomUUID()
    const grant = randomUUID()
    await client.query("INSERT INTO haku_v1.displays (id, space_id, name) VALUES ($1, $2, 'Kitchen')", [display, space])
    await client.query(`INSERT INTO haku_v1.display_revisions (display_id, id, format_version, document)
      VALUES ($1, $2, 1, '{"pages":[{"id":"home"}]}')`, [display, revision])
    await client.query('UPDATE haku_v1.displays SET active_revision_id = $2 WHERE id = $1', [display, revision])
    await client.query(`INSERT INTO haku_v1.display_pairings (id, display_id, token_digest) VALUES ($1, $2, $3)`,
      [pair, display, randomBytes(32)])
    await client.query('INSERT INTO haku_v1.human_sessions (id, account_id, token_digest) VALUES ($1, $2, $3)',
      [randomUUID(), ownerId, randomBytes(32)])
    await client.query(`INSERT INTO haku_v1.integrations
      (id, name, kind, endpoint, secret_envelope, provider_instance_id, status, connection_generation, last_good_at)
      VALUES ($1, 'Fixture', 'external', 'wss://example.test', 'v1.fixture', $2, 'ready', $3, now())`, [integration, provider, generation])
    await client.query(`INSERT INTO haku_v1.display_revision_widgets (display_id, revision_id, instance_id, definition_id, version_id)
      SELECT $1, $2, $3, id, active_version_id FROM haku_v1.widget_definitions WHERE key = 'haku.light'`, [display, revision, instance])
    for (const [key, status] of [['light', 'dispatching'], ['queuedLight', 'accepted'], ['finishedLight', 'confirmed']]) {
      const { rows: [{ id: resource }] } = await client.query(`INSERT INTO haku_v1.resources (integration_id, external_key, label, capabilities)
        VALUES ($1, $2, 'Fixture light', ARRAY['light.power.v1']) RETURNING id`, [integration, key])
      await client.query(`INSERT INTO haku_v1.display_revision_bindings (display_id, revision_id, instance_id, input_key, resource_id)
        VALUES ($1, $2, $3, $4, $5)`, [display, revision, instance, key, resource])
      await client.query(`INSERT INTO haku_v1.runtime_commands
        (pairing_id, command_id, display_id, revision_id, instance_id, input_key, grant_id, generation, resource_id, desired_power, status)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, true, $10)`, [pair, randomUUID(), display, revision, instance, key, grant, generation, resource, status])
    }
    const { rows: [{ id: resource }] } = await client.query("SELECT id FROM haku_v1.resources WHERE external_key = 'light'")
    const { rows: [{ id: share }] } = await client.query('INSERT INTO haku_v1.resource_shares (space_id, resource_id) VALUES ($1, $2) RETURNING id',
      [space, resource])
    await client.query(`INSERT INTO haku_v1.control_grants
      (id, display_id, space_id, instance_id, input_key, resource_id, share_id, capability, action, action_contract, approved_by)
      VALUES ($1, $2, $3, $4, 'light', $5, $6, 'light.power.v1', 'setPower', 'light.power.v1/setPower@1', $7)`,
    [grant, display, space, instance, resource, share, ownerId])
    await client.query('BEGIN')
    await client.query('INSERT INTO haku_v1.context_rules (id, display_id, space_id) VALUES ($1, $2, $3)', [rule, display, space])
    await client.query(`INSERT INTO haku_v1.context_rule_versions
      (rule_id, version, name, resource_id, capability, event_name, target_page_id, priority, hold_seconds)
      VALUES ($1, 1, 'Fixture rule', $2, 'light.power.v1', 'changed', 'home', 0, 60)`, [rule, resource])
    await client.query('COMMIT')
    await client.query(`INSERT INTO haku_v1.context_rule_activations (id, rule_id, version, display_id, space_id, resource_id, share_id)
      VALUES ($1, $2, 1, $3, $4, $5, $6)`, [activation, rule, display, space, resource, share])
    await client.query(`INSERT INTO haku_v1.context_events
      (id, integration_id, provider_instance_id, provider_event_id, generation, resource_id, capability, event_name, value, occurred_at)
      VALUES ($1, $2, $3, $4, $5, $6, 'light.power.v1', 'changed', '{"isOn":true}', now())`,
    [event, integration, provider, randomUUID(), generation, resource])
    await client.query(`INSERT INTO haku_v1.context_event_jobs (event_id, activation_id, rule_id, rule_version, display_id)
      VALUES ($1, $2, $3, 1, $4)`, [event, activation, rule, display])
    await client.query(`INSERT INTO haku_v1.context_navigation_intents (display_id, activation_id, event_id, revision_id, page_id, expires_at)
      VALUES ($1, $2, $3, $4, 'home', now() + interval '1 minute')`, [display, activation, event, revision])
    await client.query(`INSERT INTO haku_v1.context_manual_navigation (display_id, pairing_id, revision_id, page_id)
      VALUES ($1, $2, $3, 'home')`, [display, pair, revision])

    await migrateV1Schema(client, migrations.filter(migration => migration.name < '0028_'), role)
    assert.equal((await client.query('SELECT count(*)::int AS count FROM haku_v1.control_grants')).rows[0].count, 1)
    await migrateV1Schema(client, migrations.filter(migration => migration.name < '0036_'), role)
    assert.equal((await client.query('SELECT joined_at FROM haku_v1.space_memberships WHERE account_id = $1', [editor])).rows[0].joined_at, null)
    assert.equal((await client.query('SELECT shared_at FROM haku_v1.resource_shares WHERE id = $1', [share])).rows[0].shared_at, null)
    // A command queued under a share survives the move to server-wide resources (ADR-025).
    const upgradePolicy = randomUUID()
    await client.query('UPDATE haku_v1.integrations SET write_policy_id = $1 WHERE id = $2', [upgradePolicy, integration])
    await client.query(`UPDATE haku_v1.runtime_commands SET write_policy_id = $1, share_id = $2, status = 'accepted'
      WHERE status = 'canceled'`, [upgradePolicy, share])
    await client.query(`INSERT INTO haku_v1.audit_history (actor_type, actor_id, action, target_ids, result, request_id)
      VALUES ('owner', $1, 'rule.create', ARRAY[$2::uuid, $3::uuid], 'success', $4)`, [ownerId, rule, display, randomUUID()])
    // This database publishes widget format 2, which the last migration refuses (HAK-329): the rest runs before it.
    const format2 = migrations.filter(migration => migration.name < '0103_')
    await migrateV1Schema(client, format2, role)
    await checkV1Schema(client, format2)
    assert.equal((await client.query("SELECT to_regclass('haku_v1.resource_shares') AS name")).rows[0].name, null)
    assert.equal((await client.query(`SELECT count(*)::int AS count FROM information_schema.columns
      WHERE table_schema = 'haku_v1' AND column_name = 'share_id'`)).rows[0].count, 0)
    assert.deepEqual((await client.query(`SELECT command.status, command.enablement_id = resource.enablement_id AS current
      FROM haku_v1.runtime_commands AS command JOIN haku_v1.resources AS resource ON resource.id = command.resource_id
      WHERE command.status = 'accepted'`)).rows, [{ status: 'accepted', current: true }])
    assert.equal((await client.query('SELECT count(*)::int AS count FROM haku_v1.resources WHERE enablement_id IS NULL')).rows[0].count, 0)
    // ADR-026: upgrading removes Context rules with everything that referred to them, including their audit records.
    assert.deepEqual((await client.query(`SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'haku_v1' AND table_name LIKE 'context%'`)).rows, [])
    assert.equal((await client.query("SELECT count(*)::int AS count FROM haku_v1.audit_history WHERE action LIKE 'rule.%'")).rows[0].count, 0)
    assert.equal((await client.query("SELECT count(*)::int AS count FROM pg_proc WHERE proname LIKE 'invalidate_context%'")).rows[0].count, 0)
    await client.query(`UPDATE haku_v1.runtime_commands SET status = 'canceled', write_policy_id = NULL WHERE status = 'accepted'`)
    await client.query('UPDATE haku_v1.integrations SET write_policy_id = NULL WHERE id = $1', [integration])
    assert.deepEqual((await client.query('SELECT secret_envelope, write_policy_id FROM haku_v1.integrations')).rows,
      [{ secret_envelope: 'v1.fixture', write_policy_id: null }])
    // HAK-121: the binding that allowed power keeps it as a declared action, and commands carry their action and arguments.
    assert.deepEqual((await client.query('SELECT input_key, capability, actions FROM haku_v1.display_revision_bindings ORDER BY input_key')).rows, [
      { input_key: 'finishedLight', capability: null, actions: [] },
      { input_key: 'light', capability: 'light.power.v1', actions: ['setPower'] },
      { input_key: 'queuedLight', capability: null, actions: [] },
    ])
    assert.deepEqual((await client.query('SELECT DISTINCT capability, action, args FROM haku_v1.runtime_commands')).rows,
      [{ capability: 'light.power.v1', action: 'setPower', args: { isOn: true } }])
    const commandStatuses = async () => (await client.query('SELECT status FROM haku_v1.runtime_commands ORDER BY status')).rows.map(row => row.status)
    assert.deepEqual(await commandStatuses(), ['canceled', 'confirmed', 'unknown'])

    // Seed post-migration authority and work to exercise the restore independently of the forward migration.
    const policy = randomUUID()
    await client.query(`UPDATE haku_v1.integrations SET write_policy_id = $1, runtime_oauth = 'v1.fixture' WHERE id = $2`, [policy, integration])
    await client.query(`UPDATE haku_v1.runtime_commands AS command SET write_policy_id = $1, enablement_id = resource.enablement_id,
      status = CASE command.status WHEN 'unknown' THEN 'dispatching' ELSE 'accepted' END
      FROM haku_v1.resources AS resource WHERE resource.id = command.resource_id AND command.status IN ('unknown', 'canceled')`, [policy])

    const count = async table => (await client.query(`SELECT count(*)::int AS count FROM haku_v1.${table}`)).rows[0].count

    // A late write failure must also roll back earlier invalidation.
    await client.query('ALTER TABLE haku_v1.integrations ADD CONSTRAINT fixture_reject_reset CHECK (enabled)')
    await assert.rejects(invalidateV1RestoredAccess(client), { code: '23514' })
    assert.equal(await count('human_sessions'), 1)
    await client.query('ALTER TABLE haku_v1.integrations DROP CONSTRAINT fixture_reject_reset')

    await invalidateV1RestoredAccess(client)
    await invalidateV1RestoredAccess(client)
    assert.equal(await count('human_sessions'), 0)
    assert.deepEqual(await commandStatuses(), ['canceled', 'confirmed', 'unknown'])
    assert.equal((await client.query('SELECT revoked_at IS NOT NULL AS revoked FROM haku_v1.display_pairings')).rows[0].revoked, true)
    assert.deepEqual((await client.query(`SELECT id, status, secret_envelope, runtime_oauth, connection_generation, configuration_version, write_policy_id
      FROM haku_v1.integrations`)).rows, [{ id: integration, status: 'disabled', secret_envelope: null, runtime_oauth: null, connection_generation: null, configuration_version: '1', write_policy_id: null }])
    assert.equal((await client.query('SELECT active_revision_id FROM haku_v1.displays')).rows[0].active_revision_id, revision)
    assert.equal(await count('resources'), 3)
    assert.equal(await count('accounts'), 2)
    await assert.rejects(client.query('UPDATE haku_v1.integrations SET enabled = true'), { code: '23514' })
    // Only the current widget format (HAK-329): a database that publishes format 2 widgets stops, untouched, with a reinstall message.
    await assert.rejects(migrateV1Schema(client, migrations, role), /Install Haku fresh for widget format 3/)
    assert.equal(await count('widget_definitions') > 0, true)
  } finally { await close() }
})
