import type { Pool } from 'pg'

/** SQL: the community catalog blocked the installed release (HAK-764). Another release takes the mark away. */
export const blockedSql = '(extension.blocked_version IS NOT DISTINCT FROM extension.active_version AND extension.active_version IS NOT NULL)'

export type CatalogBlock = { repository: string; versions?: string[]; reason: string }

/** Why a catalog's blocks cover this release, if they do. */
export const blockReason = (blocks: CatalogBlock[], repository: string, version: string) =>
  blocks.find(block => block.repository === repository && (!block.versions || block.versions.includes(version)))?.reason

/**
 * Marks installed community releases that are blocked now, and takes the mark off those that no longer are. An update
 * found earlier goes too when it is blocked. Test builds and the Owner's own repositories are the Owner's call.
 */
export async function markBlockedExtensions(pool: Pick<Pool, 'query'>, blocks: CatalogBlock[]) {
  const { rows } = await pool.query<{ id: string; repository: string; version: string; candidate: string | null; reason: string | null }>(`
    SELECT id, repository, active_version AS version, candidate_version AS candidate, CASE WHEN ${blockedSql} THEN blocked_reason END AS reason
    FROM haku_v1.extensions AS extension
    WHERE origin = 'community' AND NOT bundled AND active_version IS NOT NULL AND active_version NOT LIKE '%+%' ORDER BY id
  `)
  const blocked: string[] = [], unblocked: string[] = []
  for (const { id, repository, version, candidate, reason } of rows) {
    if (candidate && blockReason(blocks, repository, candidate)) {
      await pool.query(`
        UPDATE haku_v1.extensions SET candidate_version = NULL, candidate_commit = NULL, candidate_digest = NULL, candidate_seen_at = NULL,
          candidate_waiting = NULL WHERE id = $1
      `, [id])
    }
    const now = blockReason(blocks, repository, version) ?? null
    if (now === reason) continue
    // No longer watched after an update: it stopped because it was blocked, so there is nothing to judge.
    await pool.query(`
      UPDATE haku_v1.extensions AS extension SET blocked_since = CASE WHEN $2::text IS NULL THEN NULL WHEN ${blockedSql} THEN blocked_since ELSE statement_timestamp() END,
        blocked_version = CASE WHEN $2::text IS NOT NULL THEN $3 END, blocked_reason = $2,
        watch_until = CASE WHEN $2::text IS NULL THEN watch_until END
      WHERE id = $1 AND active_version = $3
    `, [id, now, version])
    if (!reason) blocked.push(id)
    else if (!now) unblocked.push(id)
  }
  return { blocked, unblocked }
}

/** Why an installed extension is blocked, or undefined while it may run. */
export async function readBlock(pool: Pick<Pool, 'query'>, extensionId: string) {
  const { rows: [row] } = await pool.query<{ reason: string }>(`
    SELECT extension.blocked_reason AS reason FROM haku_v1.extensions AS extension WHERE extension.id = $1 AND ${blockedSql}
  `, [extensionId])
  return row?.reason
}
