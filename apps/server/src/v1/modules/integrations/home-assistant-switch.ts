// Moves Home Assistant connections between the built-in connection and the bundled extension that replaces it
// (HAK-573). A connection keeps its row, so its resources, widgets, settings and controls stay as they are.
import type { Pool, PoolClient } from 'pg'
import { v1ExtensionRuntimeSchema } from '@haku/contracts'
import type { OAuthState } from '@haku/extension-host/broker'
import { runtimeEndpointProtocol } from '@haku/extension-host/registry'
import { inV1Transaction } from '../../database.ts'
import { recordGrant } from '../extensions/grants.ts'
import { getExtension, getExtensionRelease, lockExtensions, retireBundledExtension } from '../extensions/store.ts'
import { addressSettings } from './connection-context.ts'
import { integrationCredentialCipher } from './credentials.ts'
import { homeAssistantExtension, runtimeCredential } from './providers.ts'
import { homeAssistantOAuthCredential, readHomeAssistantCredential } from './providers/home-assistant/oauth.ts'
import { providerInstanceFor } from './runtime/session.ts'
import { createRuntimeStore } from './runtime/store.ts'

/** HAKU_HOME_ASSISTANT_EXTENSION=off goes back to the built-in connection, as does running no extension code at all. */
export const homeAssistantExtensionOn = (env: NodeJS.ProcessEnv) =>
  env.HAKU_HOME_ASSISTANT_EXTENSION !== 'off' && env.HAKU_V1_EXTENSION_RUNTIME !== 'off'

type Row = { id: string; endpoint: string; secret: string | null; settings: string | null }

async function readRows(db: PoolClient, kind: string, extensionId: string | null) {
  return (await db.query<Row>(`
    SELECT id, endpoint, secret_envelope AS secret, settings_envelope AS settings FROM haku_v1.integrations
    WHERE kind = $1 AND extension_id IS NOT DISTINCT FROM $2 AND retired_at IS NULL ORDER BY id FOR UPDATE
  `, [kind, extensionId])).rows
}

/** Moves every connection that isn't there yet. One whose secrets can't be opened is reported and left as it is. */
export async function switchHomeAssistant(pool: Pool, primaryKey: Buffer, to: 'extension' | 'built-in', report: (id: string, error: unknown) => void) {
  const cipher = integrationCredentialCipher(primaryKey)
  const store = createRuntimeStore(pool, primaryKey)
  const openSettings = (row: Row) => row.settings ? JSON.parse(cipher.open(row.id, row.settings, 'settings')) as Record<string, string> : {}

  await inV1Transaction(pool, async db => {
    await lockExtensions(db)
    const { rows: [found] } = await db.query<{ id: string }>('SELECT id FROM haku_v1.extensions WHERE package_key = $1 AND bundled AND active_version IS NOT NULL', [homeAssistantExtension])
    if (!found) return
    const extension = await getExtension(db, found.id)
    const manifest = (await getExtensionRelease(db, extension.id, extension.activeVersion!))!.manifest
    const { address, token } = addressSettings(manifest)! as { address: string; token: string }

    if (to === 'extension') {
      for (const row of await readRows(db, 'home-assistant', null)) {
        let settings: Record<string, string>, signIn: OAuthState | null = null
        try {
          settings = { ...openSettings(row), [address]: row.endpoint }
          const credential = row.secret ? readHomeAssistantCredential(cipher.open(row.id, row.secret)) : undefined
          if (credential?.type === 'token') settings[token] = credential.token
          else if (credential) signIn = { refreshToken: credential.refreshToken, clientId: credential.clientId, signedInAt: new Date().toISOString() }
        } catch (error) { report(row.id, error); continue }
        await db.query(`
          UPDATE haku_v1.integrations SET kind = 'extension', extension_id = $2, endpoint = $3, provider_instance_id = $4,
            secret_envelope = $5, settings_envelope = $6, configuration_version = configuration_version + 1,
            connection_generation = NULL, catalog_sequence = 0
          WHERE id = $1
        `, [row.id, extension.id, `${runtimeEndpointProtocol}//${manifest.id}`, providerInstanceFor(manifest.id),
          row.secret && cipher.seal(row.id, runtimeCredential), cipher.seal(row.id, JSON.stringify(settings), 'settings')])
        await store.saveOAuth(row.id, signIn, db)
        await recordGrant(db, row.id, extension.repository, extension.activeVersion!, v1ExtensionRuntimeSchema.parse(manifest.runtime))
      }
      return
    }

    let left = 0
    for (const row of await readRows(db, 'extension', extension.id)) {
      let endpoint: string, credential: string | undefined, settings: Record<string, string>
      try {
        const { [address]: url, [token]: saved, ...rest } = openSettings(row)
        if (!url) throw new Error('The connection has no address.')
        settings = rest
        endpoint = url.includes('://') ? url : `http://${url}`
        const signIn = await store.loadOAuth(row.id, db)
        credential = signIn && !signIn.ended ? homeAssistantOAuthCredential(signIn.clientId!, signIn.refreshToken) : saved
      } catch (error) { report(row.id, error); left++; continue }
      // The built-in connection learns which Home Assistant it is when it next connects. Without a credential it can't.
      const secret = row.secret && credential ? cipher.seal(row.id, credential) : null
      await db.query(`
        UPDATE haku_v1.integrations SET kind = 'home-assistant', extension_id = NULL, endpoint = $2, provider_instance_id = NULL,
          secret_envelope = $3, settings_envelope = $4, runtime_oauth = NULL, configuration_version = configuration_version + 1,
          connection_generation = NULL, catalog_sequence = 0, enabled = enabled AND $3::text IS NOT NULL,
          status = CASE WHEN enabled AND $3::text IS NOT NULL THEN status ELSE 'disabled' END
        WHERE id = $1
      `, [row.id, endpoint, secret, Object.keys(settings).length ? cipher.seal(row.id, JSON.stringify(settings), 'settings') : null])
      await db.query('DELETE FROM haku_v1.integration_grants WHERE integration_id = $1', [row.id])
      await db.query('DELETE FROM haku_v1.runtime_module_store WHERE integration_id = $1', [row.id])
    }
    // Nothing uses it any more, so Studio offers the built-in connection again.
    if (!left) await retireBundledExtension(db, extension)
  })
}
