// Independent of the Compose stack. No DATABASE_URL, host socket discovery or existing cluster paths.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import pg from 'pg'
import { checkEnvironment } from './stack.mjs'

export function startDatabase() {
  checkEnvironment(process.env)
  const host = mkdtempSync('/tmp/haku-lab-')
  const data = join(host, 'data')
  const database = 'haku_lab'
  const run = (exe, ...args) => execFileSync(exe, args, {
    cwd: host, encoding: 'utf8', env: { PATH: process.env.PATH, LC_ALL: 'C' },
  })
  run('initdb', '-D', data, '--encoding=UTF8', '--username=haku_bootstrap', '--auth-local=trust', '--auth-host=reject')
  // No IP listener. The socket lives inside the fresh 0700 directory.
  run('pg_ctl', '-D', data, '-l', join(host, 'pg.log'), '-o', "-h '' -k " + host, '-w', 'start')
  const stop = () => run('pg_ctl', '-D', data, '-m', 'fast', '-w', 'stop')
  const psql = (user, db, sql) => run('psql', '-X', '-w', '-v', 'ON_ERROR_STOP=1', '-h', host, '-U', user, '-d', db, '-c', sql)
  try {
    psql('haku_bootstrap', 'postgres', 'CREATE ROLE haku_migrator LOGIN; CREATE ROLE haku_app LOGIN')
    psql('haku_bootstrap', 'postgres', 'CREATE DATABASE haku_lab OWNER haku_migrator')
    psql('haku_migrator', database, readFileSync(new URL('../../apps/server/dev/widgets/schema.sql', import.meta.url), 'utf8'))
    const pool = new pg.Pool({ host, user: 'haku_app', database, port: 5432, ssl: false })
    return { pool, host, async close() { try { await pool.end() } finally { stop() } } }
  } catch (error) {
    stop()
    throw error
  }
}
