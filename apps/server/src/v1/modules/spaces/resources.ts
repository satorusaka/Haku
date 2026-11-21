import type { PoolClient } from 'pg'
import { V1Problem } from '../../problem.ts'
import { requireSpaceAccess } from './store.ts'

type ResourceSummary = {
  id: string
  integrationId: string
  label: string
  capabilities: string[]
  availability: 'unavailable' | 'retired'
}

// Live availability comes from a validated provider observation, never from catalog membership.
const resourceSummary = `resource.id, resource.integration_id AS "integrationId", resource.label, resource.capabilities,
  CASE WHEN resource.retired_at IS NULL THEN 'unavailable' ELSE 'retired' END AS availability`

export async function listIntegrationResources(db: PoolClient, integrationId: string, after: string | null, limit: number) {
  const integration = await db.query('SELECT 1 FROM haku_v1.integrations WHERE id = $1 AND retired_at IS NULL', [integrationId])
  if (!integration.rowCount) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  const { rows } = await db.query<ResourceSummary>(`
    SELECT ${resourceSummary} FROM haku_v1.resources AS resource
    WHERE resource.integration_id = $1 AND ($2::uuid IS NULL OR resource.id > $2)
    ORDER BY resource.id LIMIT $3
  `, [integrationId, after, limit])
  return rows
}

export async function listSpaceResources(db: PoolClient, accountId: string, spaceId: string, after: string | null, limit: number) {
  await requireSpaceAccess(db, accountId, spaceId)
  const { rows } = await db.query<ResourceSummary>(`
    SELECT ${resourceSummary} FROM haku_v1.resource_shares AS share
    JOIN haku_v1.resources AS resource ON resource.id = share.resource_id
    WHERE share.space_id = $1 AND ($2::uuid IS NULL OR share.resource_id > $2)
    ORDER BY share.resource_id LIMIT $3
  `, [spaceId, after, limit])
  return rows
}

export async function shareResource(db: PoolClient, ownerId: string, spaceId: string, resourceId: string) {
  await requireSpaceAccess(db, ownerId, spaceId)
  const { rows: [resource] } = await db.query<{ retired_at: Date | null }>(
    'SELECT retired_at FROM haku_v1.resources WHERE id = $1 FOR SHARE', [resourceId],
  )
  if (!resource) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  if (resource.retired_at) throw new V1Problem(409, 'RESOURCE_RETIRED', 'Conflict')
  await db.query(`
    INSERT INTO haku_v1.resource_shares (space_id, resource_id) VALUES ($1, $2)
    ON CONFLICT (space_id, resource_id) DO NOTHING
  `, [spaceId, resourceId])
}

export async function revokeResourceShare(db: PoolClient, ownerId: string, spaceId: string, resourceId: string) {
  await requireSpaceAccess(db, ownerId, spaceId)
  await db.query('DELETE FROM haku_v1.resource_shares WHERE space_id = $1 AND resource_id = $2', [spaceId, resourceId])
}
