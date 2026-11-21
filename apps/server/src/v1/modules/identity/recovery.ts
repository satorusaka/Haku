import { randomUUID } from 'node:crypto'
import type { Client, Pool, PoolClient } from 'pg'
import { V1StartupError } from '../../database.ts'
import { recordAudit } from '../operations/audit.ts'
import { lockAccount } from './sessions.ts'

export async function accountPassword(pool: Pool | PoolClient, accountId: string) {
  const { rows: [account] } = await pool.query<{ password_hash: string }>(
    'SELECT password_hash FROM haku_v1.accounts WHERE id = $1 AND enabled', [accountId],
  )
  return account?.password_hash
}

export async function changePassword(db: PoolClient | Client, accountId: string, passwordHash: string, previousHash: string | null) {
  await lockAccount(db, accountId)
  const { rowCount } = await db.query(`
    UPDATE haku_v1.accounts SET password_hash = $2
    WHERE id = $1 AND enabled AND ($3::text IS NULL OR password_hash = $3)
  `, [accountId, passwordHash, previousHash])
  if (rowCount !== 1) return false
  await db.query('DELETE FROM haku_v1.human_sessions WHERE account_id = $1', [accountId])
  return true
}

export async function recoverOwnerPassword(db: Client, passwordHash: string) {
  await db.query('BEGIN')
  try {
    const { rows: [installation] } = await db.query<{ owner_user_id: string | null }>(
      'SELECT owner_user_id FROM haku_v1.installation WHERE singleton',
    )
    if (!installation?.owner_user_id || !await changePassword(db, installation.owner_user_id, passwordHash, null)) {
      throw new V1StartupError('Set up the Haku v1 Owner before recovering the password.')
    }
    await recordAudit(db, { actorType: 'system', actorId: null, requestId: randomUUID() }, 'owner.recover', [installation.owner_user_id])
    await db.query('COMMIT')
  } catch (error) {
    await db.query('ROLLBACK').catch(() => undefined)
    throw error
  }
}

export async function recoveryPasswordFromStdin(input: NodeJS.ReadStream) {
  if (input.isTTY) throw new V1StartupError('Supply the new Owner password securely on standard input.')
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of input) {
    const bytes = Buffer.from(chunk)
    size += bytes.length
    if (size > 1026) throw new V1StartupError('The recovery password is too long.')
    chunks.push(bytes)
  }
  const password = Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '')
  if (password.length < 12 || password.length > 256 || /[\r\n\0]/.test(password)) {
    throw new V1StartupError('Supply one recovery password of 12 to 256 characters on standard input.')
  }
  return password
}
