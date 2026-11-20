import type { V1WidgetPackage } from '@haku/contracts'
import type { PoolClient } from 'pg'
import { V1Problem } from '../../problem.ts'
import { declaresPowerControl, powerControl } from './control-contract.ts'
import type { ControlReference, ControlTarget } from './control-contract.ts'
import { readDisplay } from './store.ts'

export async function listControlGrants(db: PoolClient, accountId: string, displayId: string, after: string | null, limit: number) {
  await readDisplay(db, accountId, displayId)
  const { rows } = await db.query<ControlTarget & { id: string }>(`
    SELECT id, instance_id AS "instanceId", input_key AS "inputKey", resource_id AS "resourceId", capability, action
    FROM haku_v1.control_grants WHERE display_id = $1 AND ($2::uuid IS NULL OR id > $2)
    ORDER BY id LIMIT $3
  `, [displayId, after, limit])
  return rows
}

export async function setControlGrant(
  db: PoolClient, ownerId: string, displayId: string, expectedRevisionId: string, grant: ControlTarget, enabled: boolean,
) {
  const { activeRevisionId, spaceId } = await readDisplay(db, ownerId, displayId)
  if (activeRevisionId !== expectedRevisionId) {
    throw new V1Problem(409, 'REVISION_CHANGED', 'Conflict', undefined, { currentRevisionId: activeRevisionId })
  }
  const { instanceId, inputKey, resourceId, capability, action } = grant
  if (!enabled) {
    await db.query(`
      DELETE FROM haku_v1.control_grants WHERE display_id = $1 AND instance_id = $2 AND input_key = $3
      AND resource_id = $4 AND capability = $5 AND action = $6
    `, [displayId, instanceId, inputKey, resourceId, capability, action])
    return
  }
  const invalid = () => new V1Problem(422, 'INVALID_CONTROL_TARGET', 'Unprocessable Content')
  if (capability !== powerControl.capability || action !== powerControl.action) throw invalid()
  await db.query(`
    SELECT integration.id FROM haku_v1.integrations AS integration
    JOIN haku_v1.resources AS resource ON resource.integration_id = integration.id
    WHERE resource.id = $1 FOR SHARE OF integration
  `, [resourceId])
  const { rows: [target] } = await db.query<{ share_id: string; artifact: V1WidgetPackage }>(`
    SELECT share.id AS share_id, version.artifact FROM haku_v1.display_revision_bindings AS binding
    JOIN haku_v1.display_revision_widgets AS widget USING (display_id, revision_id, instance_id)
    JOIN haku_v1.widget_versions AS version ON version.definition_id = widget.definition_id AND version.id = widget.version_id
    JOIN haku_v1.resource_shares AS share ON share.space_id = $2 AND share.resource_id = binding.resource_id
    JOIN haku_v1.resources AS resource ON resource.id = binding.resource_id AND resource.retired_at IS NULL
    WHERE binding.display_id = $1 AND binding.revision_id = $3 AND binding.instance_id = $4 AND binding.input_key = $5
      AND binding.resource_id = $6 AND $7 = ANY(resource.capabilities)
  `, [displayId, spaceId, activeRevisionId, instanceId, inputKey, resourceId, capability])
  if (!target || !declaresPowerControl(target.artifact, inputKey)) throw invalid()
  await db.query(`
    INSERT INTO haku_v1.control_grants (
      display_id, space_id, instance_id, input_key, resource_id, share_id, capability, action, action_contract, approved_by
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
    ON CONFLICT (display_id, instance_id, input_key, resource_id, capability, action) DO NOTHING
  `, [displayId, spaceId, instanceId, inputKey, resourceId, target.share_id, capability, action, powerControl.contract, ownerId])
}

export async function reconcileControlGrants(db: PoolClient, displayId: string, controls: ControlReference[]) {
  await db.query(`
    DELETE FROM haku_v1.control_grants AS existing WHERE existing.display_id = $1 AND NOT EXISTS (
      SELECT 1 FROM jsonb_to_recordset($2::jsonb) AS active(
        instance_id uuid, input_key text, resource_id uuid, capability text, action text, action_contract text
      ) WHERE active.instance_id = existing.instance_id AND active.input_key = existing.input_key
        AND active.resource_id = existing.resource_id AND active.capability = existing.capability AND active.action = existing.action
        AND active.action_contract = existing.action_contract
    )
  `, [displayId, JSON.stringify(controls)])
}
