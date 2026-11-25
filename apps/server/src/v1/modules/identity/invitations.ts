import { randomUUID } from 'node:crypto'
import type { Pool, PoolClient } from 'pg'
import { V1Problem } from '../../problem.ts'
import { ensureActiveSpaces } from '../spaces/store.ts'
import { normalizeUsername } from './bootstrap.ts'
import { digestToken, opaqueToken, replaceSession } from './sessions.ts'

export async function listEditorInvitations(db: Pool, after: string | null, limit: number) {
  const { rows } = await db.query<{ id: string; expiresAt: Date; spaceIds: string[] }>(`
    SELECT invitation.id, invitation.expires_at AS "expiresAt",
      ARRAY(
        SELECT assignment.space_id FROM haku_v1.editor_invitation_spaces AS assignment
        WHERE assignment.invitation_id = invitation.id
        ORDER BY assignment.space_id
      ) AS "spaceIds"
    FROM haku_v1.editor_invitations AS invitation
    WHERE invitation.expires_at > statement_timestamp()
      AND ($1::uuid IS NULL OR invitation.id > $1)
    ORDER BY invitation.id LIMIT $2
  `, [after, limit])
  return rows
}

export async function createEditorInvitation(connection: PoolClient, spaceIds: string[]) {
  await connection.query('SELECT singleton FROM haku_v1.installation WHERE singleton FOR UPDATE')
  await connection.query('DELETE FROM haku_v1.editor_invitations WHERE expires_at <= statement_timestamp()')
  const { rows: [capacity] } = await connection.query<{ full: boolean }>(
    'SELECT count(*) >= 128 AS full FROM haku_v1.editor_invitations',
  )
  if (capacity.full) throw new V1Problem(429, 'INVITATION_LIMIT', 'Too Many Requests')
  await ensureActiveSpaces(connection, spaceIds)
  const id = randomUUID()
  const code = opaqueToken()
  const { rows: [invitation] } = await connection.query<{ expiresAt: Date }>(`
    INSERT INTO haku_v1.editor_invitations (id, token_digest) VALUES ($1, $2)
    RETURNING expires_at AS "expiresAt"
  `, [id, digestToken(code)])
  await connection.query(`
    INSERT INTO haku_v1.editor_invitation_spaces (invitation_id, space_id)
    SELECT $1, unnest($2::uuid[])`, [id, spaceIds])
  return { id, expiresAt: invitation.expiresAt, code }
}

export async function revokeEditorInvitation(db: PoolClient, id: string) {
  const { rowCount } = await db.query('DELETE FROM haku_v1.editor_invitations WHERE id = $1', [id])
  return rowCount === 1
}

export async function redeemEditorInvitation(
  connection: PoolClient,
  code: string,
  username: string,
  passwordHash: string,
  previousToken?: string,
) {
  const { rows: [invitation] } = await connection.query<{ id: string }>(`
    SELECT id FROM haku_v1.editor_invitations
    WHERE token_digest = $1 AND expires_at > clock_timestamp()
    FOR UPDATE
  `, [digestToken(code)])
  if (!invitation) throw new V1Problem(422, 'INVALID_INVITATION', 'Unprocessable Content')
  const { rows: assignments } = await connection.query<{ space_id: string }>(
    'SELECT space_id FROM haku_v1.editor_invitation_spaces WHERE invitation_id = $1', [invitation.id],
  )
  const spaceIds = assignments.map(space => space.space_id)
  await ensureActiveSpaces(connection, spaceIds)
  const accountId = randomUUID()
  const { rowCount } = await connection.query(`
    INSERT INTO haku_v1.accounts (id, username, username_key, password_hash) VALUES ($1, $2, $3, $4)
    ON CONFLICT (username_key) DO NOTHING
  `, [accountId, username, normalizeUsername(username), passwordHash])
  if (rowCount !== 1) throw new V1Problem(409, 'USERNAME_IN_USE', 'Conflict')
  await connection.query(`
    INSERT INTO haku_v1.space_memberships (account_id, space_id)
    SELECT $1, unnest($2::uuid[])`, [accountId, spaceIds])
  const token = await replaceSession(connection, accountId, passwordHash, previousToken)
  if (!token) throw new Error('Invited account session could not be stored.')
  const consumed = await connection.query(
    'DELETE FROM haku_v1.editor_invitations WHERE id = $1 AND expires_at > clock_timestamp()', [invitation.id],
  )
  if (consumed.rowCount !== 1) throw new V1Problem(422, 'INVALID_INVITATION', 'Unprocessable Content')
  return { accountId, token }
}
