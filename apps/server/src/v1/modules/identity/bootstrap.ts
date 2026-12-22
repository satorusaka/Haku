import { randomUUID } from 'node:crypto'
import type { Pool, PoolClient } from 'pg'
import { createDefaultSpace } from '../spaces/store.ts'
import { digestToken } from './sessions.ts'

/** What the server keeps of a one-time setup code, which works for 10 minutes. */
export const newSetupCode = (code: string) => ({ digest: digestToken(code), expiresAt: Date.now() + 600_000 })

/** Studio's setup page with the code filled in. The code follows the #, so browsers never send it in a request. */
export const setupLink = (origin: string, code: string) => `${origin}/studio/setup#code=${code}`

export async function setupFinished(db: Pool | PoolClient) {
  const { rows: [installation] } = await db.query<{ finished: boolean }>(
    'SELECT setup_finished_at IS NOT NULL AS finished FROM haku_v1.installation WHERE singleton',
  )
  return installation.finished
}

/** False when setup had already finished. */
export async function finishSetup(db: PoolClient) {
  const { rowCount } = await db.query(
    'UPDATE haku_v1.installation SET setup_finished_at = statement_timestamp() WHERE singleton AND setup_finished_at IS NULL',
  )
  return rowCount === 1
}

export function normalizeUsername(username: string) {
  return username.trim().normalize('NFKC').toLowerCase()
}

// The caller verifies the bootstrap code and opens the transaction.
export async function initializeHousehold(connection: PoolClient, username: string, passwordHash: string, expiresAt = Infinity) {
  const displayName = username.trim()
  const usernameKey = normalizeUsername(displayName)
  const ownerId = randomUUID()
  const { rows: [installation] } = await connection.query<{ owner_user_id: string | null }>(
    'SELECT owner_user_id FROM haku_v1.installation WHERE singleton FOR UPDATE',
  )
  if (installation.owner_user_id !== null || Date.now() >= expiresAt) return null
  await connection.query(
    'INSERT INTO haku_v1.accounts (id, username, username_key, password_hash) VALUES ($1, $2, $3, $4)',
    [ownerId, displayName, usernameKey, passwordHash],
  )
  const defaultSpaceId = await createDefaultSpace(connection)
  await connection.query(
    'UPDATE haku_v1.installation SET owner_user_id = $1, default_space_id = $2 WHERE singleton',
    [ownerId, defaultSpaceId],
  )
  return { ownerId, defaultSpaceId }
}
