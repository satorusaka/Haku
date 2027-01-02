import { execFile } from 'node:child_process'
import { chown, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { Client } from 'pg'
import { V1StartupError } from './database.ts'

const kept = 3
// Only these are ever removed. Backups a person makes, and the ones a restore makes, have other names.
const automatic = /^haku-\d{4}-\d{2}-\d{2}T\d{6}Z-before-update\.dump$/

/** Writes the client's database to a file, in the format the restore service reads. */
export async function dumpDatabase(client: Client, file: string) {
  // The password goes in the environment, because other processes can read arguments.
  await promisify(execFile)('pg_dump', ['-Fc', '-f', file], {
    env: {
      PATH: process.env.PATH, PGHOST: client.host, PGPORT: String(client.port), PGUSER: client.user,
      PGPASSWORD: client.password ?? '', PGDATABASE: client.database,
    },
  })
}

/** Backs up the database before its migrations run. If that fails, so does the update, with nothing changed. */
export async function backUpBeforeUpdate(directory: string, dump: (file: string) => Promise<void>, now = new Date()) {
  const name = 'haku-' + now.toISOString().replace(/\.\d+/, '').replaceAll(':', '') + '-before-update.dump'
  const part = join(directory, name + '.part')
  try {
    const { uid, gid } = await stat(directory)
    await writeFile(part, '', { mode: 0o600 })
    await dump(part)
    // The job runs as root, and the backup belongs to whoever owns the folder.
    await chown(part, uid, gid)
    await rename(part, join(directory, name))
  } catch (error) {
    await rm(part, { force: true }).catch(() => undefined)
    const reason = (error as { stderr?: string }).stderr?.trim() || (error as Error).message
    throw new V1StartupError('Haku couldn’t back up the database, so it didn’t update it. Your data is unchanged. ' + reason)
  }
  return name
}

/** Keeps the newest automatic backups. Called once an update worked, so repeated failures can't push out good ones. */
export async function pruneUpdateBackups(directory: string) {
  const old = (await readdir(directory)).filter(name => automatic.test(name)).sort().slice(0, -kept)
  for (const name of old) await rm(join(directory, name), { force: true })
}
