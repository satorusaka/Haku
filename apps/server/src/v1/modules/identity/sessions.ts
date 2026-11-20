import { createHash, randomBytes, randomUUID } from 'node:crypto'
import type { Client, Pool, PoolClient } from 'pg'

type Db = Pool | PoolClient
export type Account = { id: string; username: string; role: 'owner' | 'editor'; active: boolean; oidcLinked: boolean }
type Authenticated = Account & { sessionId: string }
const tokenFormat = /^[A-Za-z0-9_-]{43}$/

export const opaqueToken = () => randomBytes(32).toString('base64url')
export const digestToken = (token: string) => createHash('sha256').update(token).digest()

export async function lockAccount(db: PoolClient | Client, accountId: string) {
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended('haku:human-session:' || $1::uuid::text, 0))", [accountId])
}

export function isOpaqueToken(token: unknown): token is string {
  return typeof token === 'string' && tokenFormat.test(token)
}

export async function bootstrapRequired(db: Db | Client) {
  const { rows: [row] } = await db.query<{ needed: boolean }>('SELECT owner_user_id IS NULL AS needed FROM haku_v1.installation WHERE singleton')
  return row.needed
}

export async function loginCandidate(db: Db, usernameKey: string) {
  const { rows: [row] } = await db.query<{ id: string; username: string; password_hash: string; enabled: boolean; role: Account['role']; oidcLinked: boolean }>(`
    SELECT account.id, account.username, account.password_hash, account.enabled,
      EXISTS (SELECT FROM haku_v1.oidc_identities AS identity WHERE identity.account_id = account.id) AS "oidcLinked",
      CASE WHEN account.id = installation.owner_user_id THEN 'owner' ELSE 'editor' END AS role
    FROM haku_v1.accounts AS account JOIN haku_v1.installation AS installation ON installation.singleton
    WHERE account.username_key = $1`, [usernameKey])
  return row
}

export async function replaceSession(db: PoolClient, accountId: string, passwordHash: string, previousToken?: string) {
  const token = opaqueToken()
  const sessionId = randomUUID()
  await lockAccount(db, accountId)
  const { rowCount } = await db.query(`
    INSERT INTO haku_v1.human_sessions (id, account_id, token_digest)
    SELECT $1, id, $2 FROM haku_v1.accounts WHERE id = $3 AND enabled AND password_hash = $4
  `, [sessionId, digestToken(token), accountId, passwordHash])
  if (rowCount !== 1) return null
  if (isOpaqueToken(previousToken)) {
    await db.query('DELETE FROM haku_v1.human_sessions WHERE token_digest = $1', [digestToken(previousToken)])
  }
  await db.query(`
    DELETE FROM haku_v1.human_sessions WHERE account_id = $1 AND (
      expires_at <= now() OR last_seen_at <= now() - interval '12 hours'
      OR id IN (
        SELECT id FROM haku_v1.human_sessions WHERE account_id = $1 AND id <> $2
          AND expires_at > now() AND last_seen_at > now() - interval '12 hours'
        ORDER BY created_at DESC, id OFFSET 49
      )
    )
  `, [accountId, sessionId])
  return token
}

export async function currentSession(db: Db, token: string | undefined): Promise<Authenticated | null> {
  if (!isOpaqueToken(token)) return null
  const { rows: [row] } = await db.query<Authenticated>(`
    UPDATE haku_v1.human_sessions AS session SET last_seen_at = GREATEST(session.last_seen_at, statement_timestamp())
    FROM haku_v1.accounts AS account, haku_v1.installation AS installation
    WHERE session.token_digest = $1 AND account.id = session.account_id AND account.enabled AND installation.singleton
      AND session.expires_at > statement_timestamp() AND session.last_seen_at > statement_timestamp() - interval '12 hours'
    RETURNING session.id AS "sessionId", account.id, account.username, account.enabled AS active,
      EXISTS (SELECT FROM haku_v1.oidc_identities AS identity WHERE identity.account_id = account.id) AS "oidcLinked",
      CASE WHEN account.id = installation.owner_user_id THEN 'owner' ELSE 'editor' END AS role
  `, [digestToken(token)])
  return row ?? null
}

export async function listSessions(db: Db, actor: Authenticated) {
  const { rows } = await db.query<{ id: string; current: boolean; createdAt: Date; expiresAt: Date }>(`
    SELECT id, id = $2 AS current, created_at AS "createdAt",
      LEAST(expires_at, last_seen_at + interval '12 hours') AS "expiresAt"
    FROM haku_v1.human_sessions WHERE account_id = $1
      AND expires_at > now() AND last_seen_at > now() - interval '12 hours'
    ORDER BY created_at DESC, id LIMIT 50
  `, [actor.id, actor.sessionId])
  return rows
}

export async function revokeSession(db: Db, actor: Authenticated, sessionId: string) {
  const { rowCount } = await db.query('DELETE FROM haku_v1.human_sessions WHERE account_id = $1 AND id = $2', [actor.id, sessionId])
  return rowCount === 1
}
