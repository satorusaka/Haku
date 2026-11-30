import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { initializeHousehold } from '../src/v1/modules/identity/bootstrap.ts'
import { stageWidgetVersion } from '../src/v1/modules/widgets/catalog.ts'

export async function verifyV1Retention(setup, serving) {
  await setup.query('BEGIN')
  const { ownerId, defaultSpaceId } = await initializeHousehold(setup, 'Retention Owner', 'fixture-password-hash')
  await setup.query('COMMIT')

  await setup.query(`
    INSERT INTO haku_v1.human_sessions (id, account_id, token_digest, created_at, last_seen_at, expires_at)
    SELECT gen_random_uuid(), $1, sha256(int4send(n)), now() - interval '2 days',
      now() - interval '1 day', now() + interval '1 day'
    FROM generate_series(1, 120) AS n
  `, [ownerId])
  const { rows: [{ id: liveSession }] } = await setup.query(`
    INSERT INTO haku_v1.human_sessions (id, account_id, token_digest)
    VALUES (gen_random_uuid(), $1, sha256(int4send(121))) RETURNING id
  `, [ownerId])

  const display = randomUUID()
  const archived = randomUUID()
  await setup.query(`
    INSERT INTO haku_v1.displays (id, space_id, name, archived)
    VALUES ($1, $3, 'Retention screen', false), ($2, $3, 'Archived screen', true)
  `, [display, archived, defaultSpaceId])
  const { rows: revisions } = await setup.query(`
    INSERT INTO haku_v1.display_revisions (display_id, id, format_version, document, published_at)
    SELECT $1, gen_random_uuid(), 1, '{}'::jsonb,
      (CASE WHEN n <= 70 THEN now() - interval '40 days' ELSE now() END) + n * interval '1 second'
    FROM generate_series(1, 275) AS n RETURNING id, published_at
  `, [display])
  revisions.sort((left, right) => left.published_at - right.published_at)
  const [active, historyCommand, manual, busy, removed] = revisions.map(row => row.id)
  await setup.query('UPDATE haku_v1.displays SET active_revision_id = $2 WHERE id = $1', [display, active])
  const { rows: [{ id: archivedRecent }] } = await setup.query(`
    INSERT INTO haku_v1.display_revisions (display_id, id, format_version, document, published_at)
    VALUES ($1, gen_random_uuid(), 1, '{}'::jsonb, now() - interval '120 days') RETURNING id
  `, [archived])
  const { rows: [{ id: pairing }] } = await setup.query(`
    INSERT INTO haku_v1.display_pairings (id, display_id, token_digest)
    VALUES (gen_random_uuid(), $1, sha256(int4send(400))) RETURNING id
  `, [display])
  await setup.query(`
    INSERT INTO haku_v1.context_manual_navigation (display_id, pairing_id, revision_id, page_id)
    VALUES ($1, $2, $3, 'retained-page')
  `, [display, pairing, manual])

  const definition = randomUUID()
  await setup.query("INSERT INTO haku_v1.widget_definitions (id, key) VALUES ($1, 'fixture.retention')", [definition])
  const { rows: versions } = await setup.query(`
    INSERT INTO haku_v1.widget_versions (definition_id, id, release, digest, artifact, created_at)
    SELECT $1, gen_random_uuid(), 'fixture-' || n, lpad(to_hex(n), 64, '0'),
      jsonb_build_object('formatVersion', 2, 'release', 'fixture-' || n),
      now() - interval '100 days' + n * interval '1 second'
    FROM generate_series(1, 62) AS n RETURNING id, release, created_at
  `, [definition])
  versions.sort((left, right) => left.created_at - right.created_at)
  const [activeVersion, rollback, referencedVersion, unused] = versions
  await setup.query(`
    INSERT INTO haku_v1.widget_version_releases (definition_id, release)
    SELECT definition_id, release FROM haku_v1.widget_versions WHERE definition_id = $1
  `, [definition])
  await setup.query('UPDATE haku_v1.widget_definitions SET active_version_id = $2, previous_version_id = $3 WHERE id = $1',
    [definition, activeVersion.id, rollback.id])

  const { rows: [{ id: resource }] } = await setup.query(`
    WITH provider AS (
      INSERT INTO haku_v1.integrations (id, name, kind, endpoint, enabled, status)
      VALUES (gen_random_uuid(), 'Retention fixture', 'external', 'wss://retention.invalid', false, 'disabled')
      RETURNING id
    )
    INSERT INTO haku_v1.resources (integration_id, external_key, label, capabilities)
    SELECT id, 'light.fixture', 'Retained light', ARRAY['light.power.v1'] FROM provider RETURNING id
  `)
  const instance = randomUUID()
  for (const [revision, version] of [[historyCommand, referencedVersion.id], [removed, unused.id]]) {
    await setup.query('INSERT INTO haku_v1.display_revision_widgets VALUES ($1, $2, $3, $4, $5)',
      [display, revision, instance, definition, version])
    await setup.query("INSERT INTO haku_v1.display_revision_bindings VALUES ($1, $2, $3, 'light', $4)",
      [display, revision, instance, resource])
  }
  await setup.query(`
    INSERT INTO haku_v1.runtime_commands (pairing_id, command_id, display_id, revision_id, instance_id,
      input_key, generation, resource_id, capability, action, args, status)
    VALUES ($1, gen_random_uuid(), $2, $3, $4, 'light', gen_random_uuid(), $5, 'light.power.v1', 'setPower', '{"isOn":false}', 'confirmed')
  `, [pairing, display, historyCommand, instance, resource])

  const ids = async (table, field, value) => (await setup.query(
    `SELECT id FROM haku_v1.${table} WHERE ${field} = $1 ORDER BY id`, [value],
  )).rows.map(row => row.id)
  const prune = () => serving.query('SELECT haku_v1.prune_history()')
  await setup.query('BEGIN')
  try {
    await setup.query('SELECT id FROM haku_v1.display_revisions WHERE display_id = $1 AND id = $2 FOR UPDATE', [display, busy])
    await prune()
    const retained = await ids('display_revisions', 'display_id', display)
    assert.equal(retained.length, 225)
    assert.ok(retained.includes(busy))
    assert.ok(!retained.includes(removed))
  } finally { await setup.query('ROLLBACK') }

  assert.equal((await ids('human_sessions', 'account_id', ownerId)).length, 21)
  await prune()
  await prune()
  const retained = await ids('display_revisions', 'display_id', display)
  assert.equal(retained.length, 203)
  for (const protectedId of [active, historyCommand, manual, revisions.at(-1).id]) assert.ok(retained.includes(protectedId))
  assert.ok(!retained.includes(busy))
  assert.deepEqual(await ids('display_revisions', 'display_id', archived), [archivedRecent])
  assert.deepEqual(await ids('human_sessions', 'account_id', ownerId), [liveSession])
  const retainedVersions = await ids('widget_versions', 'definition_id', definition)
  assert.equal(retainedVersions.length, 13)
  for (const protectedId of [activeVersion.id, rollback.id, referencedVersion.id]) assert.ok(retainedVersions.includes(protectedId))
  assert.ok(!retainedVersions.includes(unused.id))
  await assert.rejects(stageWidgetVersion(serving, { key: 'fixture.retention', release: unused.release }), { code: 'WIDGET_VERSION_EXISTS' })
  await assert.rejects(serving.query('DELETE FROM haku_v1.display_revisions WHERE id = $1', [active]), { code: '42501' })
  assert.deepEqual(await ids('display_revisions', 'display_id', display), retained)
}
