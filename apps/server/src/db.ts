import { readdir, readFile } from 'node:fs/promises'
import pg from 'pg'
import type { PoolClient } from 'pg'
import type { DraftConfig, PublishedDisplay } from '@haku/contracts'
import { ApiError } from './http.ts'

export type Connection = pg.Pool | PoolClient
export type DisplayRow = {
  id: string
  name: string
  draft: DraftConfig
  draft_version: number
  active_revision_id: string | null
}
export type PairingRow = { id: string; display_id: string; revoked_at: Date | null; active_revision_id: string | null }

export function connectDatabase(connectionString: string) {
  return new pg.Pool({ connectionString, connectionTimeoutMillis: 5000, idleTimeoutMillis: 10000 })
}

export async function transaction<T>(pool: pg.Pool, work: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query('BEGIN')
    const result = await work(client)
    await client.query('COMMIT')
    return result
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    client.release()
  }
}

export async function migrate(pool: pg.Pool) {
  const directory = new URL('../migrations/', import.meta.url)
  await transaction(pool, async (client) => {
    await client.query('SELECT pg_advisory_xact_lock($1)', [68426710])
    await client.query('CREATE TABLE IF NOT EXISTS haku_migration (name text PRIMARY KEY)')
    for (const name of (await readdir(directory)).filter((file) => file.endsWith('.sql')).sort()) {
      if ((await client.query('SELECT 1 FROM haku_migration WHERE name=$1', [name])).rowCount) continue
      await client.query(await readFile(new URL(name, directory), 'utf8'))
      await client.query('INSERT INTO haku_migration(name) VALUES($1)', [name])
    }
  })
}

export async function displayRow(db: Connection, id: string, lock = false): Promise<DisplayRow> {
  const { rows: [row] } = await db.query<DisplayRow>(`SELECT * FROM haku_display WHERE id=$1${lock ? ' FOR UPDATE' : ''}`, [id])
  if (!row) throw new ApiError(404, 'DISPLAY_NOT_FOUND', 'This display does not exist.')
  return row
}

export async function revision(db: Connection, displayId: string, revisionId: string) {
  const { rows: [row] } = await db.query<{ document: PublishedDisplay }>(
    'SELECT document FROM haku_revision WHERE display_id=$1 AND id=$2', [displayId, revisionId],
  )
  return row?.document
}
