import pg from 'pg'
import type { Client, ClientConfig, Pool, PoolClient, PoolConfig } from 'pg'

const serverLock = 68426711

export class V1StartupError extends Error {}
export class V1DatabaseBusyError extends V1StartupError {}

// Work queued with afterCommit runs once its transaction commits, and is dropped if it rolls back, so listeners
// (the Studio live connection) never hear about a change that didn't happen.
const commitQueues = new WeakMap<object, (() => void)[]>()

/** Runs `then` after `db`'s transaction commits; straight away when `db` isn't in one that inV1Transaction started. */
export function afterCommit(db: object, then: () => void) {
  const queue = commitQueues.get(db)
  if (queue) queue.push(then)
  else then()
}

export async function inV1Transaction<T>(pool: Pool, work: (connection: PoolClient) => Promise<T>) {
  const connection = await pool.connect()
  const queue: (() => void)[] = []
  try {
    await connection.query('BEGIN')
    commitQueues.set(connection, queue)
    const result = await work(connection)
    await connection.query('COMMIT')
    commitQueues.delete(connection)
    for (const then of queue) {
      try { then() } catch { /* a listener's failure isn't the request's */ }
    }
    return result
  } catch (error) {
    commitQueues.delete(connection)
    await connection.query('ROLLBACK').catch(() => undefined)
    throw error
  } finally {
    connection.release()
  }
}

export async function acquireV1Database(
  connection: string | PoolConfig,
  mode: 'serve' | 'migrate',
  onLoss: () => void,
) {
  const config: ClientConfig = typeof connection === 'string' ? { connectionString: connection } : connection
  const migration = mode === 'migrate'
  const client = new pg.Client({
    ...config,
    application_name: migration ? 'haku-v1-migrate' : 'haku-v1-serve',
    connectionTimeoutMillis: 5000,
    query_timeout: migration ? 30000 : 2000,
    statement_timeout: migration ? 25000 : 1500,
    keepAlive: true,
  })
  let held = false
  let closing: Promise<void> | undefined

  function lost() {
    if (!held) return
    held = false
    onLoss()
  }

  async function close() {
    held = false
    closing ??= client.end()
    await closing
  }

  client.on('error', lost)
  client.on('end', lost)
  try {
    await client.connect()
    const { rows: [row] } = await client.query<{ locked: boolean }>('SELECT pg_try_advisory_lock($1::bigint) AS locked', [serverLock])
    if (!row.locked) throw new V1DatabaseBusyError('Another Haku v1 server or migration owns this database.')
    held = true
    return { client, isHeld: () => held, close }
  } catch (error) {
    await close()
    throw error
  }
}

export async function verifyV1Lock(client: Client) {
  const { rows: [row] } = await client.query<{ locked: boolean }>(`
    SELECT EXISTS (
      SELECT FROM pg_catalog.pg_locks
      WHERE locktype = 'advisory' AND pid = pg_backend_pid() AND granted
        AND classid = 0 AND objid = $1::oid AND objsubid = 1
    ) AS locked`, [serverLock])
  if (!row.locked) throw new V1StartupError('Haku v1 lost its database ownership.')
}
