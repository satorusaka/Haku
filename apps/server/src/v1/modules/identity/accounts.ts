import type { Pool, PoolClient } from 'pg'
import { V1Problem } from '../../problem.ts'
import { lockAccount } from './sessions.ts'
import type { Account } from './sessions.ts'

export async function listAccounts(pool: Pool, after: string | null, limit: number) {
  const { rows } = await pool.query<Account & { spaceIds: string[]; lastSeenAt: Date | null }>(`
    SELECT account.id, account.username, account.enabled AS active,
      EXISTS (SELECT FROM haku_v1.oidc_identities AS identity WHERE identity.account_id = account.id) AS "oidcLinked",
      CASE WHEN account.id = installation.owner_user_id THEN 'owner' ELSE 'editor' END AS role,
      ARRAY(
        SELECT membership.space_id
        FROM haku_v1.space_memberships AS membership
        JOIN haku_v1.spaces AS space ON space.id = membership.space_id AND NOT space.archived
        WHERE membership.account_id = account.id
        ORDER BY membership.space_id
      ) AS "spaceIds",
      (SELECT max(session.last_seen_at) FROM haku_v1.human_sessions AS session
        WHERE session.account_id = account.id) AS "lastSeenAt"
    FROM haku_v1.accounts AS account JOIN haku_v1.installation AS installation ON installation.singleton
    WHERE $1::uuid IS NULL OR account.id > $1
    ORDER BY account.id LIMIT $2
  `, [after, limit])
  return rows
}

export async function requireEditorAccount(connection: PoolClient, accountId: string) {
  await lockAccount(connection, accountId)
  const { rows: [account] } = await connection.query<{ owner: boolean; enabled: boolean }>(`
    SELECT account.id = installation.owner_user_id AS owner, account.enabled
    FROM haku_v1.accounts AS account JOIN haku_v1.installation AS installation ON installation.singleton
    WHERE account.id = $1`, [accountId])
  if (!account) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  if (account.owner) throw new V1Problem(409, 'OWNER_PROTECTED', 'Conflict')
  return account
}

export async function disableEditor(connection: PoolClient, accountId: string) {
  await requireEditorAccount(connection, accountId)
  await connection.query('UPDATE haku_v1.accounts SET enabled = false WHERE id = $1', [accountId])
  await connection.query('DELETE FROM haku_v1.human_sessions WHERE account_id = $1', [accountId])
}

export async function enableEditor(connection: PoolClient, accountId: string) {
  const account = await requireEditorAccount(connection, accountId)
  if (account.enabled) return false
  await connection.query('UPDATE haku_v1.accounts SET enabled = true WHERE id = $1', [accountId])
  return true
}
