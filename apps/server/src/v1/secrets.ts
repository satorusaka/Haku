import { randomBytes } from 'node:crypto'
import { chmod, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { V1StartupError } from './database.ts'

// One folder per secret, so Compose can mount only the ones each service needs. A file mount wouldn't do: Compose
// needs a mounted file to exist before the job that makes it has run.
const passwords = ['db-admin/password', 'db-migration/password', 'db-app/password']
const encryptionKey = 'encryption/key'

async function present(directory: string, file: string) {
  try {
    if (!(await readFile(join(directory, file), 'utf8')).trim()) throw new V1StartupError('secrets/' + file + ' is empty. Put back your copy of it.')
    return true
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return false
    throw error
  }
}

async function create(directory: string, file: string, value: string) {
  const path = join(directory, file)
  await mkdir(join(path, '..'), { recursive: true })
  await chmod(join(path, '..'), 0o755)
  await rm(path + '.new', { force: true })
  await writeFile(path + '.new', value + '\n', { flag: 'wx' })
  // PostgreSQL and Haku run as different users. The folder around all of them is what keeps others on the host out.
  await chmod(path + '.new', 0o444)
  await rename(path + '.new', path)
}

/**
 * Makes the database passwords and encryption key a new installation needs, and leaves existing ones alone. With only
 * the encryption key there, it makes the passwords, for restoring a backup on a new server.
 */
export async function createSecrets(directory: string) {
  await chmod(directory, 0o700)
  const found = await Promise.all(passwords.map(file => present(directory, file)))
  const hasKey = await present(directory, encryptionKey)
  if (hasKey && found.every(Boolean)) return []
  if (found.some(Boolean)) {
    const missing = [...passwords, encryptionKey].filter((_, index) => ![...found, hasKey][index])
    throw new V1StartupError('Missing from the secrets folder: ' + missing.join(', ')
      + '. Put back your copies. For a new installation, delete the secrets folder and start again.')
  }
  if (!hasKey) await create(directory, encryptionKey, randomBytes(32).toString('base64'))
  for (const file of passwords) await create(directory, file, randomBytes(32).toString('hex'))
  return hasKey ? passwords : [encryptionKey, ...passwords]
}
