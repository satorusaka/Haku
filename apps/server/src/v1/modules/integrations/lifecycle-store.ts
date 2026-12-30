import { displayLosses, planRemoval } from '../displays/extension-removal.ts'
import { refreshHouseholdFollowersLater } from '../displays/household-followers.ts'
import { randomUUID } from 'node:crypto'
import type { V1IntegrationImpact } from '@haku/contracts'
import type { Pool, PoolClient } from 'pg'
import { inV1Transaction } from '../../database.ts'
import { displaysShowingPhotosSql } from '../photos/playlists.ts'
import { blockedSql } from '../extensions/blocked.ts'
import { V1Problem } from '../../problem.ts'
import { registerIntegration } from './catalog.ts'
import type { IntegrationEnrollment, IntegrationKind } from './catalog.ts'
import { hakuProvider, managedIntegrationSql } from './providers.ts'
import { hakuInstanceId, hakuStatusEndpoint } from './providers/haku/session.ts'

export type Status = 'connecting' | 'ready' | 'offline' | 'invalidCredentials' | 'incompatible' | 'disabled'
type Integration = {
  id: string; name: string; kind: IntegrationKind; enabled: boolean; allowDeviceControl: boolean; status: Status; lastGoodAt: Date | null
  extensionId: string | null
  /** Why its extension was blocked (HAK-764). */
  blocked: string | null
}
const summary = `id, name, kind, enabled, write_policy_id IS NOT NULL AS "allowDeviceControl", status, last_good_at AS "lastGoodAt",
  extension_id AS "extensionId", (SELECT extension.blocked_reason FROM haku_v1.extensions AS extension WHERE extension.id = extension_id AND ${blockedSql}) AS blocked`
const maxIntegrations = 16
/** Haku's own connection is never listed, counted or changed here: to the Owner it doesn't exist. */
const managed = managedIntegrationSql()

export async function listIntegrations(pool: Pool, after: string | null, limit: number) {
  const { rows } = await pool.query<Integration>(`
    SELECT ${summary} FROM haku_v1.integrations
    WHERE retired_at IS NULL AND ${managed} AND ($1::uuid IS NULL OR id > $1) ORDER BY id LIMIT $2
  `, [after, limit])
  return rows
}

export async function readIntegration(db: Pool | PoolClient, id: string) {
  const { rows: [integration] } = await db.query<Integration>(`
    SELECT ${summary} FROM haku_v1.integrations WHERE id = $1 AND retired_at IS NULL AND ${managed}
  `, [id])
  if (!integration) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  return integration
}

export async function createIntegration(db: PoolClient, cipher: Parameters<typeof registerIntegration>[1], input: IntegrationEnrollment, providerInstanceId: string) {
  await db.query('SELECT pg_advisory_xact_lock(68426712::bigint)')
  const { rows: [capacity] } = await db.query<{ count: number }>(`
    SELECT count(*)::int AS count FROM haku_v1.integrations WHERE retired_at IS NULL AND ${managed}
  `)
  if (capacity.count >= maxIntegrations) throw new V1Problem(409, 'INTEGRATION_LIMIT', 'Conflict')
  return readIntegration(db, (await registerIntegration(db, cipher, input, providerInstanceId)).id)
}

export async function readIntegrationConfiguration(pool: Pool, id: string) {
  const { rows: [configuration] } = await pool.query<{
    kind: IntegrationKind; name: string; endpoint: string; providerInstanceId: string | null; version: string; extensionId: string | null
    secretEnvelope: string | null; settingsEnvelope: string | null
  }>(`
    SELECT kind, name, endpoint, provider_instance_id AS "providerInstanceId", configuration_version AS version,
      extension_id AS "extensionId", secret_envelope AS "secretEnvelope",
      settings_envelope AS "settingsEnvelope"
    FROM haku_v1.integrations WHERE id = $1 AND retired_at IS NULL AND ${managed}
  `, [id])
  if (!configuration) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  return configuration
}

export async function replaceIntegrationConfiguration(
  db: PoolClient, id: string, version: string, providerInstanceId: string, name: string, endpoint: string, envelope: string,
  settingsEnvelope: string | null = null,
) {
  const { rows: [integration] } = await db.query<Integration>(`
    UPDATE haku_v1.integrations SET name = $4, endpoint = $5, secret_envelope = $6, settings_envelope = $7,
      configuration_version = configuration_version + 1, connection_generation = NULL, catalog_sequence = 0,
      status = CASE WHEN enabled THEN 'connecting' ELSE 'disabled' END
    WHERE id = $1 AND configuration_version = $2 AND provider_instance_id = $3 AND retired_at IS NULL RETURNING ${summary}
  `, [id, version, providerInstanceId, name, endpoint, envelope, settingsEnvelope])
  if (!integration) throw new V1Problem(409, 'INTEGRATION_CHANGED', 'Conflict')
  return integration
}

/** Replaces a connection's settings without touching its endpoint, credential or live session (doc 12). */
export async function replaceIntegrationSettings(db: PoolClient, id: string, version: string, settingsEnvelope: string | null) {
  const { rows: [integration] } = await db.query<Integration>(`
    UPDATE haku_v1.integrations SET settings_envelope = $3, configuration_version = configuration_version + 1
    WHERE id = $1 AND configuration_version = $2 AND retired_at IS NULL RETURNING ${summary}
  `, [id, version, settingsEnvelope])
  if (!integration) throw new V1Problem(409, 'INTEGRATION_CHANGED', 'Conflict')
  return integration
}

/** Renames a connection without touching its endpoint, credential or live session. */
export async function renameIntegration(db: PoolClient, id: string, version: string, name: string) {
  const { rows: [integration] } = await db.query<Integration>(`
    UPDATE haku_v1.integrations SET name = $3, configuration_version = configuration_version + 1
    WHERE id = $1 AND configuration_version = $2 AND retired_at IS NULL RETURNING ${summary}
  `, [id, version, name])
  if (!integration) throw new V1Problem(409, 'INTEGRATION_CHANGED', 'Conflict')
  return integration
}

export async function requestIntegrationReconnect(db: PoolClient, id: string) {
  const result = await db.query(`
    UPDATE haku_v1.integrations SET status = 'connecting', connection_generation = NULL, catalog_sequence = 0
    WHERE id = $1 AND enabled AND retired_at IS NULL AND ${managed}
  `, [id])
  if (result.rowCount) return
  await readIntegration(db, id)
  throw new V1Problem(409, 'INTEGRATION_UNAVAILABLE', 'Conflict')
}

export async function setIntegrationEnabled(db: PoolClient, id: string, enabled: boolean) {
  const { rows: [current] } = await db.query<Integration & { hasCredential: boolean }>(`
    SELECT ${summary}, secret_envelope IS NOT NULL AS "hasCredential"
    FROM haku_v1.integrations WHERE id = $1 AND retired_at IS NULL AND ${managed} FOR UPDATE
  `, [id])
  if (!current) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  const { hasCredential, ...integration } = current
  if (enabled && !hasCredential) throw new V1Problem(409, 'INTEGRATION_CREDENTIAL_REQUIRED', 'Conflict')
  if (integration.enabled === enabled) return { integration, changed: false }
  const { rows: [changed] } = await db.query<Integration>(`
    UPDATE haku_v1.integrations SET enabled = $2, status = CASE WHEN $2 THEN 'connecting' ELSE 'disabled' END,
      connection_generation = NULL, catalog_sequence = 0
    WHERE id = $1 RETURNING ${summary}
  `, [id, enabled])
  // The household's defaults use only resources of enabled connections (P-HAK-17).
  refreshHouseholdFollowersLater(db)
  return { integration: changed, changed: true }
}

export async function recordIntegrationStatus(db: Pool | PoolClient, id: string, generation: string, status: Status) {
  const result = await db.query(`
    UPDATE haku_v1.integrations SET status = $3,
      last_good_at = CASE WHEN $3 = 'ready' THEN statement_timestamp() ELSE last_good_at END
    WHERE id = $1 AND enabled AND connection_generation = $2 AND retired_at IS NULL
  `, [id, generation, status])
  return result.rowCount === 1
}

export async function resetIntegrations(pool: Pool) {
  const { rows } = await pool.query<{ id: string }>(`
    UPDATE haku_v1.integrations SET status = 'offline', connection_generation = NULL, catalog_sequence = 0
    WHERE enabled AND retired_at IS NULL RETURNING id
  `)
  return rows.map(row => row.id)
}

/** What retiring a connection takes with it: its resources, and what each display loses, published or in its draft. */
export async function readIntegrationImpact(db: PoolClient, id: string): Promise<V1IntegrationImpact> {
  const { rows: [found] } = await db.query<{ resourceCount: number }>(`
    SELECT (
      SELECT count(*)::int FROM haku_v1.resources AS resource
      WHERE resource.integration_id = integration.id AND resource.retired_at IS NULL
    ) AS "resourceCount"
    FROM haku_v1.integrations AS integration WHERE integration.id = $1 AND integration.retired_at IS NULL AND ${managedIntegrationSql('integration')}
  `, [id])
  if (!found) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  return { resourceCount: found.resourceCount, displays: displayLosses(await planRemoval(db, null, [id])) }
}

/** The displays that show something of a connection now. */
async function displaysUsing(db: PoolClient, id: string) {
  const { rows } = await db.query<{ id: string }>(`
    SELECT display.id FROM haku_v1.display_revision_bindings AS binding
    JOIN haku_v1.resources AS resource ON resource.id = binding.resource_id
    JOIN haku_v1.displays AS display ON display.id = binding.display_id AND display.active_revision_id = binding.revision_id
    WHERE resource.integration_id = $1 AND NOT display.archived
    UNION ${displaysShowingPhotosSql('ARRAY[$1::uuid]')} ORDER BY id LIMIT 500
  `, [id])
  return rows.map(row => row.id)
}

/** Refuses while a display shows something of it. What removes it from displays first is `clearFromDisplays`. */
export async function retireIntegration(db: PoolClient, id: string) {
  // Publication locks these same provider rows before validating bindings.
  const { rowCount } = await db.query(`SELECT 1 FROM haku_v1.integrations WHERE id = $1 AND retired_at IS NULL AND ${managed} FOR UPDATE`, [id])
  if (!rowCount) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  const displayIds = await displaysUsing(db, id)
  if (displayIds.length) {
    throw new V1Problem(409, 'INTEGRATION_IN_USE', 'Conflict', undefined, { affectedDisplayIds: displayIds })
  }
  await db.query(`
    UPDATE haku_v1.integrations SET enabled = false, write_policy_id = NULL, status = 'disabled', retired_at = statement_timestamp(),
      secret_envelope = NULL, settings_envelope = NULL, runtime_oauth = NULL, connection_generation = NULL, catalog_sequence = 0
    WHERE id = $1
  `, [id])
  await db.query(`
    UPDATE haku_v1.resources SET retired_at = statement_timestamp() WHERE integration_id = $1 AND retired_at IS NULL
  `, [id])
  // A runtime module's store goes with its connection (ADR-041).
  await db.query('DELETE FROM haku_v1.runtime_module_store WHERE integration_id = $1', [id])
}

/**
 * Haku's own connection (HAK-607), made at the first start and put back after a restore turned every connection off.
 * It has nothing to sign in to, so the credential is a stand-in.
 */
export async function ensureHakuIntegration(pool: Pool, cipher: Parameters<typeof registerIntegration>[1]) {
  await inV1Transaction(pool, async db => {
    await db.query('SELECT pg_advisory_xact_lock(68426712::bigint)')
    const { rows: [found] } = await db.query<{ id: string; enabled: boolean }>(
      'SELECT id, enabled FROM haku_v1.integrations WHERE kind = $1 AND retired_at IS NULL', [hakuProvider])
    const id = found?.id ?? randomUUID()
    if (!found) {
      await db.query(`
        INSERT INTO haku_v1.integrations (id, name, kind, endpoint, secret_envelope, provider_instance_id) VALUES ($1, 'Haku', $2, $3, $4, $5)
      `, [id, hakuProvider, hakuStatusEndpoint, cipher.seal(id, hakuProvider), hakuInstanceId])
    } else if (!found.enabled) {
      await db.query(`UPDATE haku_v1.integrations SET enabled = true, status = 'connecting', secret_envelope = $2 WHERE id = $1`,
        [id, cipher.seal(id, hakuProvider)])
    }
  })
}
