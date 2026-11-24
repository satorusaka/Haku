import type { Pool, PoolClient } from 'pg'
import { V1Problem } from '../../problem.ts'
import { powerControl } from '../displays/control-contract.ts'
import { readIntegration } from './lifecycle-store.ts'

export async function setIntegrationWritePolicy(db: PoolClient, id: string, allowDeviceControl: boolean) {
  if (allowDeviceControl && (await readIntegration(db, id)).kind === 'http-json') {
    throw new V1Problem(409, 'INTEGRATION_READ_ONLY', 'Conflict')
  }
  const result = await db.query(`
    UPDATE haku_v1.integrations
    SET write_policy_id = CASE WHEN $2 THEN COALESCE(write_policy_id, gen_random_uuid()) ELSE NULL END
    WHERE id = $1 AND retired_at IS NULL
  `, [id, allowDeviceControl])
  if (!result.rowCount) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  return readIntegration(db, id)
}

export async function listIntegrationWriteImpact(pool: Pool, id: string, after: string | null, count: number) {
  await readIntegration(pool, id)
  const { rows } = await pool.query<{
    id: string; displayName: string; spaceName: string
    controls: Array<{ instanceId: string; inputKey: string; resourceId: string; resourceLabel: string; action: 'setPower' }>
  }>(`
    WITH eligible AS (
      SELECT display.id, display.name AS "displayName", space.name AS "spaceName",
        binding.instance_id AS "instanceId", binding.input_key AS "inputKey", resource.id AS "resourceId", resource.label AS "resourceLabel"
      FROM haku_v1.resources AS resource
      JOIN haku_v1.display_revision_bindings AS binding ON binding.resource_id = resource.id AND binding.power_control
      JOIN haku_v1.displays AS display ON display.id = binding.display_id AND display.active_revision_id = binding.revision_id
      JOIN haku_v1.spaces AS space ON space.id = display.space_id AND NOT space.archived
      JOIN haku_v1.resource_shares AS share ON share.space_id = space.id AND share.resource_id = resource.id
      WHERE resource.integration_id = $1 AND resource.retired_at IS NULL AND $4 = ANY(resource.capabilities)
        AND NOT display.archived AND ($2::uuid IS NULL OR display.id > $2)
    ), selected_displays AS (
      SELECT DISTINCT id, "displayName", "spaceName" FROM eligible ORDER BY id LIMIT $3
    )
    SELECT selected.*, jsonb_agg(jsonb_build_object('instanceId', eligible."instanceId", 'inputKey', eligible."inputKey",
      'resourceId', eligible."resourceId", 'resourceLabel', eligible."resourceLabel", 'action', $5::text)
      ORDER BY eligible."instanceId", eligible."inputKey") AS controls
    FROM selected_displays AS selected JOIN eligible USING (id)
    GROUP BY selected.id, selected."displayName", selected."spaceName" ORDER BY selected.id
  `, [id, after, count, powerControl.capability, powerControl.action])
  return rows
}
