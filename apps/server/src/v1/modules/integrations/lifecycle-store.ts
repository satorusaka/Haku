import type { Pool, PoolClient } from 'pg'
import { V1Problem } from '../../problem.ts'
import { registerIntegration } from './catalog.ts'
import type { IntegrationConfiguration } from './catalog.ts'

export type Status = 'connecting' | 'ready' | 'offline' | 'invalidCredentials' | 'incompatible' | 'disabled'
type Integration = { id: string; name: string; kind: IntegrationConfiguration['kind']; enabled: boolean; status: Status; lastGoodAt: Date | null }
const summary = 'id, name, kind, enabled, status, last_good_at AS "lastGoodAt"'
const maxIntegrations = 16

export async function listIntegrations(pool: Pool, after: string | null, limit: number) {
  const { rows } = await pool.query<Integration>(`
    SELECT ${summary} FROM haku_v1.integrations WHERE ($1::uuid IS NULL OR id > $1) ORDER BY id LIMIT $2
  `, [after, limit])
  return rows
}

export async function readIntegration(db: Pool | PoolClient, id: string) {
  const { rows: [integration] } = await db.query<Integration>(`SELECT ${summary} FROM haku_v1.integrations WHERE id = $1`, [id])
  if (!integration) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  return integration
}

export async function createIntegration(db: PoolClient, cipher: Parameters<typeof registerIntegration>[1], input: IntegrationConfiguration) {
  await db.query('SELECT pg_advisory_xact_lock(68426712::bigint)')
  const { rows: [capacity] } = await db.query<{ count: number }>('SELECT count(*)::int AS count FROM haku_v1.integrations')
  if (capacity.count >= maxIntegrations) throw new V1Problem(409, 'INTEGRATION_LIMIT', 'Conflict')
  return readIntegration(db, (await registerIntegration(db, cipher, input)).id)
}

export async function setIntegrationEnabled(db: PoolClient, id: string, enabled: boolean) {
  const { rows: [changed] } = await db.query<Integration>(`
    UPDATE haku_v1.integrations SET enabled = $2, status = CASE WHEN $2 THEN 'connecting' ELSE 'disabled' END,
      connection_generation = NULL, catalog_sequence = 0
    WHERE id = $1 AND enabled <> $2 RETURNING ${summary}
  `, [id, enabled])
  return changed ? { integration: changed, changed: true } : { integration: await readIntegration(db, id), changed: false }
}

export async function recordIntegrationStatus(db: Pool | PoolClient, id: string, generation: string, status: Status) {
  const result = await db.query(`
    UPDATE haku_v1.integrations SET status = $3,
      last_good_at = CASE WHEN $3 = 'ready' THEN statement_timestamp() ELSE last_good_at END
    WHERE id = $1 AND enabled AND connection_generation = $2
  `, [id, generation, status])
  return result.rowCount === 1
}

export async function resetExternalIntegrations(pool: Pool) {
  const { rows } = await pool.query<{ id: string }>(`
    UPDATE haku_v1.integrations SET status = 'offline', connection_generation = NULL, catalog_sequence = 0
    WHERE enabled AND kind = 'external' RETURNING id
  `)
  return rows.map(row => row.id)
}
