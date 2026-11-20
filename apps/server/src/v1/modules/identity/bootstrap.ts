import { randomUUID } from 'node:crypto'
import type { Pool } from 'pg'
import { createDefaultSpace } from '../spaces/store.ts'

// The caller verifies bootstrap authorization and hashes the password before calling this operation.
export async function initializeHousehold(pool: Pool, username: string, passwordHash: string) {
  const displayName = username.trim()
  const usernameKey = displayName.normalize('NFKC').toLowerCase()
  const ownerId = randomUUID()
  const connection = await pool.connect()
  try {
    await connection.query('BEGIN')
    const { rows: [installation] } = await connection.query<{ owner_user_id: string | null }>(
      'SELECT owner_user_id FROM haku_v1.installation WHERE singleton FOR UPDATE',
    )
    if (installation.owner_user_id !== null) {
      await connection.query('ROLLBACK')
      return null
    }
    await connection.query(
      'INSERT INTO haku_v1.accounts (id, username, username_key, password_hash) VALUES ($1, $2, $3, $4)',
      [ownerId, displayName, usernameKey, passwordHash],
    )
    const defaultSpaceId = await createDefaultSpace(connection)
    await connection.query(
      'UPDATE haku_v1.installation SET owner_user_id = $1, default_space_id = $2 WHERE singleton',
      [ownerId, defaultSpaceId],
    )
    await connection.query('COMMIT')
    return { ownerId, defaultSpaceId }
  } catch (error) {
    await connection.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    connection.release()
  }
}
