import { setTimeout as sleep } from 'node:timers/promises'

/**
 * Drops a test database and its serving role once the test's connections have gone.
 *
 * pg-pool's end() resolves as soon as it has asked its clients to close, before PostgreSQL has ended their sessions.
 * DROP DATABASE ... WITH (FORCE) then terminates those sessions, and the termination error reaches a client the pool
 * has already stopped listening to, which fails whichever test is running. Waiting for the sessions to end first
 * avoids that; FORCE remains for a session that outlives the wait.
 */
export async function dropTestDatabase(admin, name, role) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const { rows: [row] } = await admin.query('SELECT count(*)::int AS open FROM pg_stat_activity WHERE datname = $1', [name])
    if (!row.open) break
    await sleep(25)
  }
  await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`)
  if (role) await admin.query(`DROP ROLE IF EXISTS ${role}`)
}
