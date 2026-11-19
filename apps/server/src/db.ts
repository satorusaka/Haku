import { readdir, readFile } from 'node:fs/promises'
import pg from 'pg'
import type { PoolClient, PoolConfig } from 'pg'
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

export function connectDatabase(connection: string | PoolConfig) {
  const config = typeof connection === 'string' ? { connectionString: connection } : connection
  return new pg.Pool({ ...config, connectionTimeoutMillis: 5000, idleTimeoutMillis: 10000 })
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

const migrationDirectory = new URL('../migrations/', import.meta.url)

async function migrationFiles() {
  return (await readdir(migrationDirectory)).filter((file) => file.endsWith('.sql')).sort()
}

async function appliedMigrations(db: Connection) {
  const { rows } = await db.query<{ name: string }>('SELECT name FROM haku_migration')
  return new Set(rows.map(({ name }) => name))
}

export async function checkMigrations(db: Connection) {
  const expected = await migrationFiles()
  const applied = await appliedMigrations(db)
  if (applied.size !== expected.length || expected.some((name) => !applied.has(name))) {
    throw new Error('The database schema does not match this Haku image.')
  }
}

export async function migrate(pool: pg.Pool) {
  const files = await migrationFiles()
  await transaction(pool, async (client) => {
    await client.query('SELECT pg_advisory_xact_lock($1)', [68426710])
    await client.query('CREATE TABLE IF NOT EXISTS haku_migration (name text PRIMARY KEY)')
    const applied = await appliedMigrations(client)
    if ([...applied].some((name) => !files.includes(name))) {
      throw new Error('The database has migrations unknown to this Haku image.')
    }
    for (const name of files) {
      if (applied.has(name)) continue
      await client.query(await readFile(new URL(name, migrationDirectory), 'utf8'))
      await client.query('INSERT INTO haku_migration(name) VALUES($1)', [name])
    }
  })
}

export async function invalidateRestoredAccess(pool: pg.Pool) {
  await transaction(pool, async (client) => {
    await checkMigrations(client)
    await client.query('DELETE FROM haku_owner_session')
    await client.query('DELETE FROM haku_pairing_link')
    await client.query('UPDATE haku_pairing SET revoked_at=now() WHERE revoked_at IS NULL')
    await client.query('DELETE FROM haku_control_grant')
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
