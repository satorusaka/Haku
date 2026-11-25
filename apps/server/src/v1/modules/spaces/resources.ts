import type { PoolClient } from 'pg'
import { V1Problem } from '../../problem.ts'
import type { ObservationCache } from '../integrations/observations.ts'
import { requireSpaceAccess } from './store.ts'

type ResourceSummary = {
  id: string
  integrationId: string
  label: string
  capabilities: string[]
  allowDeviceControl: boolean
  availability: 'ready' | 'stale' | 'unavailable' | 'retired'
}

type ResourceRow = Omit<ResourceSummary, 'availability'> & { retired: boolean; enabled: boolean; connected: boolean; generation: string | null }
type SharedResourceRow = ResourceRow & { integrationName: string; sharedAt: Date | null; publishedWidgetCount: number }
const resourceSummary = `resource.id, resource.integration_id AS "integrationId", resource.label, resource.capabilities,
  integration.write_policy_id IS NOT NULL AS "allowDeviceControl",
  resource.retired_at IS NOT NULL AS retired, integration.enabled, integration.status = 'ready' AS connected,
  integration.connection_generation AS generation`

function presentResource<Row extends ResourceRow>({ retired, enabled, connected, generation, ...resource }: Row, observations?: ObservationCache) {
  let availability: ResourceSummary['availability'] = retired ? 'retired' : 'unavailable'
  if (observations && enabled && !retired) {
    for (const capability of resource.capabilities) {
      const value = observations.read(resource.integrationId, generation, resource.id, capability, connected)
      if (value.availability === 'ready') return { ...resource, availability: 'ready' as const }
      if (value.availability === 'stale') availability = 'stale'
    }
  }
  return { ...resource, availability }
}

export async function listIntegrationResources(db: PoolClient, integrationId: string, after: string | null, limit: number, observations?: ObservationCache) {
  const integration = await db.query('SELECT 1 FROM haku_v1.integrations WHERE id = $1 AND retired_at IS NULL', [integrationId])
  if (!integration.rowCount) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  const { rows } = await db.query<ResourceRow>(`
    SELECT ${resourceSummary} FROM haku_v1.resources AS resource
    JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id
    WHERE resource.integration_id = $1 AND ($2::uuid IS NULL OR resource.id > $2)
    ORDER BY resource.id LIMIT $3
  `, [integrationId, after, limit])
  return rows.map(row => presentResource(row, observations))
}

export async function listSpaceResources(db: PoolClient, accountId: string, spaceId: string, after: string | null, limit: number, observations?: ObservationCache) {
  await requireSpaceAccess(db, accountId, spaceId)
  const { rows } = await db.query<SharedResourceRow>(`
    SELECT ${resourceSummary}, integration.name AS "integrationName", share.shared_at AS "sharedAt", (
      SELECT count(DISTINCT (binding.display_id, binding.instance_id))::integer
      FROM haku_v1.display_revision_bindings AS binding
      JOIN haku_v1.displays AS display ON display.id = binding.display_id AND display.active_revision_id = binding.revision_id
      WHERE binding.resource_id = share.resource_id AND display.space_id = share.space_id AND NOT display.archived
    ) AS "publishedWidgetCount"
    FROM haku_v1.resource_shares AS share
    JOIN haku_v1.resources AS resource ON resource.id = share.resource_id
    JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id
    WHERE share.space_id = $1 AND ($2::uuid IS NULL OR share.resource_id > $2)
    ORDER BY share.resource_id LIMIT $3
  `, [spaceId, after, limit])
  return rows.map(row => presentResource(row, observations))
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
