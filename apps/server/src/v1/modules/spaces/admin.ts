import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { V1Problem } from '../../problem.ts'
import { requireEditorAccount } from '../identity/accounts.ts'
import { lockSpace } from './store.ts'

type Space = { id: string; name: string; archived: boolean }

export async function createSpace(db: PoolClient, name: string) {
  const { rows: [space] } = await db.query<Space>('INSERT INTO haku_v1.spaces (id, name) VALUES ($1, $2) RETURNING id, name, archived', [randomUUID(), name])
  return { ...space, isDefault: false }
}

async function activeSpace(db: PoolClient, id: string) {
  await lockSpace(db, id)
  const { rows: [space] } = await db.query<{ isDefault: boolean }>(`
    SELECT space.id = installation.default_space_id AS "isDefault"
    FROM haku_v1.spaces AS space JOIN haku_v1.installation AS installation ON installation.singleton
    WHERE space.id = $1 AND NOT space.archived`, [id])
  if (!space) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  return space
}

export async function renameSpace(db: PoolClient, id: string, name: string) {
  const { isDefault } = await activeSpace(db, id)
  const { rows: [space] } = await db.query<Space>(
    'UPDATE haku_v1.spaces SET name = $2 WHERE id = $1 RETURNING id, name, archived', [id, name],
  )
  return { ...space, isDefault }
}

export async function archiveSpace(db: PoolClient, id: string) {
  if ((await activeSpace(db, id)).isDefault) throw new V1Problem(409, 'DEFAULT_SPACE_PROTECTED', 'Conflict')
  const displays = await db.query('SELECT 1 FROM haku_v1.displays WHERE space_id = $1 AND NOT archived LIMIT 1', [id])
  if (displays.rowCount) throw new V1Problem(409, 'SPACE_HAS_DISPLAYS', 'Conflict')
  await db.query('UPDATE haku_v1.spaces SET archived = true WHERE id = $1', [id])
  await db.query('DELETE FROM haku_v1.resource_shares WHERE space_id = $1', [id])
}

export async function listMemberships(db: PoolClient, spaceId: string, after: string | null, limit: number) {
  await activeSpace(db, spaceId)
  const { rows } = await db.query<{ id: string; joinedAt: Date | null }>(`
    SELECT membership.account_id AS id, membership.joined_at AS "joinedAt"
    FROM haku_v1.space_memberships AS membership
    JOIN haku_v1.accounts AS account ON account.id = membership.account_id AND account.enabled
    WHERE membership.space_id = $1 AND ($2::uuid IS NULL OR membership.account_id > $2)
    ORDER BY membership.account_id LIMIT $3`, [spaceId, after, limit])
  return rows
}

export async function assignMember(db: PoolClient, spaceId: string, accountId: string) {
  await activeSpace(db, spaceId)
  if (!(await requireEditorAccount(db, accountId)).enabled) throw new V1Problem(409, 'ACCOUNT_DISABLED', 'Conflict')
  await db.query(`
    INSERT INTO haku_v1.space_memberships (account_id, space_id) VALUES ($1, $2)
    ON CONFLICT (account_id, space_id) DO NOTHING`, [accountId, spaceId])
}

export async function removeMember(db: PoolClient, spaceId: string, accountId: string) {
  await activeSpace(db, spaceId)
  const { rowCount } = await db.query(
    'DELETE FROM haku_v1.space_memberships WHERE account_id = $1 AND space_id = $2', [accountId, spaceId],
  )
  if (rowCount !== 1) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
}
