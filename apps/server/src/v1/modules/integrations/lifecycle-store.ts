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

export async function createIntegration(db: PoolClient, cipher: Parameters<typeof registerIntegration>[1], input: IntegrationConfiguration, providerInstanceId: string) {
  await db.query('SELECT pg_advisory_xact_lock(68426712::bigint)')
  const { rows: [capacity] } = await db.query<{ count: number }>('SELECT count(*)::int AS count FROM haku_v1.integrations')
  if (capacity.count >= maxIntegrations) throw new V1Problem(409, 'INTEGRATION_LIMIT', 'Conflict')
  return readIntegration(db, (await registerIntegration(db, cipher, input, providerInstanceId)).id)
}

export async function readIntegrationConfiguration(pool: Pool, id: string) {
  const { rows: [configuration] } = await pool.query<{
    kind: IntegrationConfiguration['kind']; name: string; endpoint: string; providerInstanceId: string | null; version: string
  }>(`
    SELECT kind, name, endpoint, provider_instance_id AS "providerInstanceId", configuration_version AS version
    FROM haku_v1.integrations WHERE id = $1
  `, [id])
  if (!configuration) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  return configuration
}

export async function replaceIntegrationConfiguration(
  db: PoolClient, id: string, version: string, providerInstanceId: string, name: string, endpoint: string, envelope: string,
) {
  const { rows: [integration] } = await db.query<Integration>(`
    UPDATE haku_v1.integrations SET name = $4, endpoint = $5, secret_envelope = $6,
      configuration_version = configuration_version + 1, connection_generation = NULL, catalog_sequence = 0,
      status = CASE WHEN enabled THEN 'connecting' ELSE 'disabled' END
    WHERE id = $1 AND configuration_version = $2 AND provider_instance_id = $3 RETURNING ${summary}
  `, [id, version, providerInstanceId, name, endpoint, envelope])
  if (!integration) throw new V1Problem(409, 'INTEGRATION_CHANGED', 'Conflict')
  return integration
}

export async function requestIntegrationReconnect(db: PoolClient, id: string) {
  const result = await db.query(`
    UPDATE haku_v1.integrations SET status = 'connecting', connection_generation = NULL, catalog_sequence = 0
    WHERE id = $1 AND enabled AND kind = 'external'
  `, [id])
  if (result.rowCount) return
  await readIntegration(db, id)
  throw new V1Problem(409, 'INTEGRATION_UNAVAILABLE', 'Conflict')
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
