import type { Pool } from 'pg'

/** Something read from GitHub, and when. */
export type GitHubRead = { time: number; value: unknown }
/** Where what was read from GitHub is kept. Values are plain JSON. */
export type GitHubReadStore = {
  get(key: string): Promise<GitHubRead | undefined>
  set(key: string, read: GitHubRead): Promise<void>
  delete(key: string): Promise<void>
}

/** Rows not read again for this long belong to releases and repositories nobody looks at any more. */
const keptForDays = 30

export function memoryReadStore(): GitHubReadStore {
  const reads = new Map<string, GitHubRead>()
  return {
    async get(key) { return reads.get(key) },
    async set(key, read) { reads.set(key, read) },
    async delete(key) { reads.delete(key) },
  }
}

/** Keeps what was read in the database, so it's there after a restart too. */
export function databaseReadStore(pool: Pool): GitHubReadStore {
  return {
    async get(key) {
      const { rows: [row] } = await pool.query<{ value: unknown; readAt: Date }>('SELECT value, read_at AS "readAt" FROM haku_v1.github_reads WHERE key = $1', [key])
      return row && { time: row.readAt.getTime(), value: row.value }
    },
    async set(key, { time, value }) {
      await pool.query(`
        INSERT INTO haku_v1.github_reads (key, value, read_at) VALUES ($1, $2, $3)
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, read_at = EXCLUDED.read_at
      `, [key, JSON.stringify(value), new Date(time)])
      await pool.query('DELETE FROM haku_v1.github_reads WHERE read_at < $1', [new Date(time - keptForDays * 24 * 60 * 60_000)])
    },
    async delete(key) { await pool.query('DELETE FROM haku_v1.github_reads WHERE key = $1', [key]) },
  }
}
