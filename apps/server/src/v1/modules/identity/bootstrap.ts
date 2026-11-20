import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { createDefaultSpace } from '../spaces/store.ts'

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
