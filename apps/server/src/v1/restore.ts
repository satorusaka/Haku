import { randomUUID } from 'node:crypto'
import type { Client } from 'pg'
import { V1StartupError, verifyV1Lock } from './database.ts'
import { recordAudit } from './modules/operations/audit.ts'

export async function invalidateV1RestoredAccess(client: Client) {
  await client.query('BEGIN')
  try {
    await client.query('SET LOCAL search_path TO pg_catalog')
    await verifyV1Lock(client)
    const { rows: [role] } = await client.query<{ allowed: boolean }>(`
      SELECT owner.rolname = current_user AND identity.serving_role <> current_user AS allowed
      FROM pg_catalog.pg_namespace AS namespace
      JOIN pg_catalog.pg_roles AS owner ON owner.oid = namespace.nspowner
      CROSS JOIN haku_v1.schema_identity AS identity
      WHERE namespace.nspname = 'haku_v1' AND identity.singleton
    `)
    if (!role?.allowed) throw new V1StartupError('Reset restored Haku v1 access with the schema migration login.')

    await client.query(`
      DELETE FROM haku_v1.human_sessions;
      DELETE FROM haku_v1.editor_invitations;
      UPDATE haku_v1.display_pairings SET revoked_at = GREATEST(created_at, statement_timestamp()) WHERE revoked_at IS NULL;
      UPDATE haku_v1.runtime_commands SET status = CASE status WHEN 'dispatching' THEN 'unknown' ELSE 'canceled' END
        WHERE status IN ('accepted', 'dispatching');
      UPDATE haku_v1.integrations SET enabled = false, write_policy_id = NULL, status = 'disabled', last_good_at = NULL,
        connection_generation = NULL, catalog_sequence = 0, secret_envelope = NULL, settings_envelope = NULL, runtime_oauth = NULL,
        configuration_version = configuration_version + 1
        WHERE retired_at IS NULL AND (secret_envelope IS NOT NULL OR write_policy_id IS NOT NULL);
    `)
    // A screen waiting to be added, or approved and not yet collected, starts over with a new code (HAK-405). The
    // tables are missing only on the older schemas the restore rehearsal runs on.
    // So does a computer that sends builds of an extension (HAK-619).
    for (const table of ['haku_v1.display_requests', 'haku_v1.extension_computers']) {
      const { rows: [found] } = await client.query<{ name: string | null }>('SELECT to_regclass($1)::text AS name', [table])
      if (found?.name) await client.query(`DELETE FROM ${table}`)
    }
    await recordAudit(client, { actorType: 'system', actorId: null, requestId: randomUUID() }, 'installation.restore', [])
    await client.query('COMMIT')
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined)
    throw error
  }
}
