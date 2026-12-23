// Persistent storage for runtime modules (ADR-041, HAK-211). Each connection's values are sealed with a key derived
// for this purpose, bound to the connection and the entry's key, so one entry can't stand in for another.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto'
import type { Pool, PoolClient } from 'pg'
import type { OAuthState } from '@haku/extension-host/broker'

const purpose = 'haku:v1:runtime-module-store'

export type RuntimeStore = ReturnType<typeof createRuntimeStore>

export function createRuntimeStore(pool: Pool, primaryKey: Buffer) {
  const key = Buffer.from(hkdfSync('sha256', primaryKey, Buffer.alloc(0), purpose, 32))
  const aad = (integrationId: string, entry: string) => Buffer.from(`${purpose}:${integrationId}:${entry}:v1`)

  function seal(integrationId: string, entry: string, value: string) {
    const nonce = randomBytes(12)
    const cipher = createCipheriv('aes-256-gcm', key, nonce)
    cipher.setAAD(aad(integrationId, entry))
    const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()])
    return 'v1.' + Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString('base64url')
  }

  function open(integrationId: string, entry: string, envelope: string) {
    const raw = Buffer.from(envelope.slice(3), 'base64url')
    const cipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12))
    cipher.setAAD(aad(integrationId, entry))
    cipher.setAuthTag(raw.subarray(12, 28))
    return Buffer.concat([cipher.update(raw.subarray(28)), cipher.final()]).toString('utf8')
  }

  return {
    /** The connection's entries. One that no longer opens, such as after a key change, is left out and deleted. */
    async load(integrationId: string) {
      const { rows } = await pool.query<{ key: string; envelope: string }>(
        'SELECT key, envelope FROM haku_v1.runtime_module_store WHERE integration_id = $1', [integrationId])
      const values = new Map<string, string>()
      const broken: string[] = []
      for (const row of rows) {
        try { values.set(row.key, open(integrationId, row.key, row.envelope)) }
        catch { broken.push(row.key) }
      }
      if (broken.length) await pool.query('DELETE FROM haku_v1.runtime_module_store WHERE integration_id = $1 AND key = ANY($2)', [integrationId, broken])
      return values
    },
    /** Saves an entry, or deletes it when `value` is null. */
    async write(integrationId: string, entry: string, value: string | null) {
      if (value === null) {
        await pool.query('DELETE FROM haku_v1.runtime_module_store WHERE integration_id = $1 AND key = $2', [integrationId, entry])
        return
      }
      await pool.query(`
        INSERT INTO haku_v1.runtime_module_store (integration_id, key, envelope, bytes) VALUES ($1, $2, $3, $4)
        ON CONFLICT (integration_id, key) DO UPDATE SET envelope = excluded.envelope, bytes = excluded.bytes, updated_at = statement_timestamp()
      `, [integrationId, entry, seal(integrationId, entry, value), Buffer.byteLength(value)])
    },
    /**
     * The connection's OAuth tokens (HAK-212), sealed in integrations.runtime_oauth under an entry name a module can't
     * use. Null when not signed in, or when the envelope no longer opens.
     */
    async loadOAuth(integrationId: string, db: Pool | PoolClient = pool): Promise<OAuthState | null> {
      // Read through to_jsonb so an app running on a schema before migration 0095 still works.
      const { rows: [row] } = await db.query<{ envelope: string | null }>(
        `SELECT to_jsonb(integrations) ->> 'runtime_oauth' AS envelope FROM haku_v1.integrations WHERE id = $1`, [integrationId])
      if (!row?.envelope) return null
      try { return JSON.parse(open(integrationId, '#oauth', row.envelope)) as OAuthState }
      catch { return null }
    },
    /** Saves the tokens, or forgets them when `state` is null. */
    async saveOAuth(integrationId: string, state: OAuthState | null, db: Pool | PoolClient = pool) {
      await db.query('UPDATE haku_v1.integrations SET runtime_oauth = $2 WHERE id = $1',
        [integrationId, state ? seal(integrationId, '#oauth', JSON.stringify(state)) : null])
    },
  }
}
