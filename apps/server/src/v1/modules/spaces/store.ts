import { randomUUID } from 'node:crypto'
import type { Pool, PoolClient } from 'pg'
import { V1Problem } from '../../problem.ts'

export async function createDefaultSpace(connection: PoolClient) {
  const spaceId = randomUUID()
  await connection.query(
    "INSERT INTO haku_v1.spaces (id, name) VALUES ($1, 'Home')",
    [spaceId],
  )
  return spaceId
}

type Space = { id: string; name: string; isDefault: boolean }

export async function lockSpace(db: PoolClient, id: string) {
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended('haku:space:' || $1::uuid::text, 0))", [id])
}

// Linearize access with membership changes and Space archive.
export async function requireSpaceAccess(db: PoolClient, accountId: string, spaceId: string) {
  await lockSpace(db, spaceId)
  const result = await db.query(`
    SELECT 1 FROM haku_v1.spaces AS space
    JOIN haku_v1.accounts AS account ON account.id = $1 AND account.enabled
    JOIN haku_v1.installation AS installation ON installation.singleton
    WHERE space.id = $2 AND NOT space.archived AND (
      installation.owner_user_id = account.id OR EXISTS (
        SELECT FROM haku_v1.space_memberships AS membership
        WHERE membership.account_id = account.id AND membership.space_id = space.id
      )
    )`, [accountId, spaceId])
  if (!result.rowCount) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
}

export async function ensureActiveSpaces(db: PoolClient, spaceIds: string[]) {
  // Space writes use the same per-Space lock. Sort when an operation covers multiple Spaces.
  for (const id of [...spaceIds].sort()) {
    await lockSpace(db, id)
  }
  const { rows } = await db.query<{ id: string }>(
    'SELECT id FROM haku_v1.spaces WHERE NOT archived AND id = ANY($1::uuid[])', [spaceIds],
  )
  if (!spaceIds.length || rows.length !== spaceIds.length) throw new V1Problem(422, 'SPACE_UNAVAILABLE', 'Unprocessable Content')
}

export async function listAccessibleSpaces(db: Pool | PoolClient, accountId: string, after: string | null = null, limit = 50) {
  const { rows } = await db.query<Space>(`
    SELECT space.id, space.name, space.id = installation.default_space_id AS "isDefault"
    FROM haku_v1.spaces AS space
    JOIN haku_v1.accounts AS account ON account.id = $1 AND account.enabled
    JOIN haku_v1.installation AS installation ON installation.singleton
    WHERE NOT space.archived
      AND ($2::uuid IS NULL OR space.id > $2)
      AND (
        installation.owner_user_id = account.id
        OR EXISTS (
          SELECT FROM haku_v1.space_memberships AS membership
          WHERE membership.account_id = account.id AND membership.space_id = space.id
        )
      )
    ORDER BY space.id
    LIMIT $3
  `, [accountId, after, limit])
  return rows
}
