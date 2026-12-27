import { randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import type { Pool, PoolClient } from 'pg'
import { inV1Transaction } from '../../database.ts'
import { createPaging } from '../../http.ts'
import { requireOwner } from '../identity/http.ts'
import { auditNotices, changesAccess, noticeStudio, recheckStudioAccess } from '../studio/changes.ts'

type ActorType = 'owner' | 'editor' | 'pairing' | 'rule' | 'integration' | 'system'
type Action =
  | 'owner.bootstrap' | 'setup.finish' | 'owner.recover' | 'installation.restore'
  | 'account.disable' | 'account.enable' | 'account.password' | 'account.oidc.link' | 'account.oidc.unlink'
  | 'invitation.issue' | 'invitation.redeem' | 'invitation.revoke'
  | 'space.create' | 'space.rename' | 'space.archive' | 'membership.assign' | 'membership.remove'
  | 'resource.share' | 'resource.unshare' | 'resource.enable' | 'resource.disable' | 'resource.color'
  | 'display.create' | 'display.rename' | 'display.move' | 'display.reload' | 'display.archive' | 'display.publish'
  | 'display.settings' | 'display.settings.import' | 'display.calibrate'
  | 'household.location.set' | 'household.location.clear' | 'household.timezone.set' | 'household.formats.set' | 'household.defaults.set' | 'household.pin.set' | 'household.pin.clear' | 'background.upload' | 'background.delete'
  | 'display.request' | 'display.request.approve' | 'display.request.deny'
  | 'pairing.claim' | 'pairing.revoke' | 'pairing.unpair' | 'control.grant' | 'control.revoke'
  | 'integration.create' | 'integration.update' | 'integration.credential' | 'integration.enable'
  | 'integration.write.enable' | 'integration.write.disable'
  | 'integration.disable' | 'integration.runtime-location' | 'integration.certificate-trust' | 'integration.certificate-forget' | 'integration.oauth-sign-in' | 'integration.oauth-sign-out' | 'integration.reconnect' | 'integration.replace' | 'integration.retire'
  | 'extension.source.add' | 'extension.source.remove' | 'extension.github.connect' | 'extension.github.disconnect' | 'extension.install' | 'extension.update' | 'extension.rollback' | 'extension.remove'
  | 'extension.update-policy' | 'extension.skip' | 'extension.developer-mode' | 'extension.community' | 'extension.block' | 'extension.unblock' | 'extension.test-build'
  | 'extension.computer.add' | 'extension.computer.remove' | 'extension.live.start' | 'extension.live.end'
  | 'widget.stage' | 'widget.activate' | 'widget.retire'

export type AuditActor = { actorType: ActorType; actorId: string | null; requestId: string }

/** A change Haku makes on its own, such as an automatic extension update. */
export function systemAudit(): AuditActor {
  return { actorType: 'system', actorId: null, requestId: randomUUID() }
}

export function humanAudit(actor: { id: string; role: 'owner' | 'editor' }, requestId: string): AuditActor {
  return { actorType: actor.role, actorId: actor.id, requestId }
}

export async function recordAudit(
  db: Pick<PoolClient, 'query'>, actor: AuditActor, action: Action, targetIds: string[],
  /** 'success', or why a change Haku tried on its own didn't happen, such as 'refused'. */
  result = 'success',
) {
  const { rows: [{ sequence }] } = await db.query<{ sequence: string }>(`
    INSERT INTO haku_v1.audit_history (actor_type, actor_id, action, target_ids, result, request_id)
    VALUES ($1, $2, $3, $4, $5, $6) RETURNING sequence
  `, [actor.actorType, actor.actorId, action, targetIds, result, actor.requestId])
  await db.query('DELETE FROM haku_v1.audit_history WHERE sequence <= $1::bigint - 50000', [sequence])
  // Activity and the pages that show this change update live once it commits (HAK-424).
  noticeStudio(db, ...auditNotices(action, targetIds))
  if (changesAccess(action)) recheckStudioAccess(db)
}

export async function pruneExpiredAudit(pool: Pool) {
  await pool.query(`
    DELETE FROM haku_v1.audit_history WHERE sequence IN (
      SELECT sequence FROM haku_v1.audit_history WHERE at <= statement_timestamp() - interval '30 days'
      ORDER BY at, sequence LIMIT 500
    )
  `)
}

export function auditedChange<T>(
  pool: Pool, actor: AuditActor, action: Action, targets: string[],
  change: (db: PoolClient) => Promise<T>,
) {
  return inV1Transaction(pool, async db => {
    const result = await change(db)
    await recordAudit(db, actor, action, targets)
    return result
  })
}

export function registerOwnerAudit(app: FastifyInstance, pool: Pool, cursorKey: Buffer) {
  const { readPage, pageOf } = createPaging(cursorKey)
  app.get('/api/v1/owner/audit', async request => {
    const owner = await requireOwner(pool, request)
    const page = readPage(`audit:${owner.id}`, request)
    const { rows } = await pool.query<{ id: string }>(`
      SELECT id, at, actor_type AS "actorType", actor_id AS "actorId", action, target_ids AS "targetIds", result,
        request_id AS "requestId"
      FROM haku_v1.audit_history
      WHERE at > statement_timestamp() - interval '30 days'
        AND ($1::uuid IS NULL OR sequence < (SELECT sequence FROM haku_v1.audit_history WHERE id = $1))
      ORDER BY sequence DESC LIMIT $2
    `, [page.after, page.count])
    return pageOf(page, rows)
  })
}
