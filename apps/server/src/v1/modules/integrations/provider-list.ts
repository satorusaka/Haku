import { apiKeyScheme } from '@haku/contracts'
import type { V1ExtensionManifest, V1IntegrationProvider } from '@haku/contracts'
import type { Pool } from 'pg'
import { providerKinds, providerOf } from './providers.ts'

/** The address that runs an installed extension's code on this server (ADR-041). */
const runtimeEndpoint = (extensionKey: string) => `haku-runtime://${extensionKey}`

/** The extension's API key, and the page that creates one with the scheme for an address typed without it (HAK-540). */
function apiKeyOf({ connection, runtime }: V1ExtensionManifest): V1IntegrationProvider['apiKey'] {
  if (!connection?.apiKey) return null
  const { setting, create } = connection.apiKey
  return { setting, create: !create ? null : 'url' in create ? create : { ...create, scheme: apiKeyScheme(runtime?.local ?? [], create.setting) ?? 'http' } }
}

/**
 * Everything the Owner can connect (HAK-517): built-in providers first, then the extensions that come with Haku, then
 * installed extensions that run code, by name.
 */
export async function listProviders(pool: Pool): Promise<V1IntegrationProvider[]> {
  const { rows: connected } = await pool.query<{ kind: string; extensionId: string | null; count: number }>(`
    SELECT kind, extension_id AS "extensionId", count(*)::int AS count FROM haku_v1.integrations WHERE retired_at IS NULL GROUP BY 1, 2
  `)
  const { rows: extensions } = await pool.query<{ id: string; bundled: boolean; manifest: V1ExtensionManifest }>(`
    SELECT extension.id, extension.bundled, release.manifest FROM haku_v1.extensions AS extension
    JOIN haku_v1.extension_releases AS release ON release.extension_id = extension.id AND release.version = extension.active_version
    WHERE release.manifest -> 'runtime' IS NOT NULL ORDER BY extension.bundled DESC, lower(release.manifest ->> 'title'), extension.id
  `)
  const connections = (kind: string, extensionId?: string) =>
    connected.filter(row => row.kind === kind && (extensionId === undefined || row.extensionId === extensionId)).reduce((total, row) => total + row.count, 0)
  const builtIn = providerKinds.map(providerOf).filter(provider => provider.execution === 'native').map(provider => ({
    id: provider.kind, kind: provider.kind, extensionId: null, title: provider.title, description: provider.description, icon: provider.icon,
    builtIn: true, connections: connections(provider.kind), credit: null, endpoint: null,
    address: provider.address && { placeholder: provider.address.placeholder },
    signsInAtAddress: provider.signIn.includes('oauth-at-address'), token: provider.token, apiKey: null,
    settings: Array.isArray(provider.settings) ? provider.settings : [], testableSettings: [], controls: true, household: false,
  }))
  return [...builtIn, ...extensions.map(({ id, bundled, manifest }) => ({
    id, kind: 'extension' as const, extensionId: id, title: manifest.title, description: manifest.description ?? null, icon: manifest.icon ?? null,
    builtIn: bundled, connections: connections('extension', id), credit: manifest.credit ?? null, endpoint: runtimeEndpoint(manifest.id), address: null,
    signsInAtAddress: false, token: null, apiKey: apiKeyOf(manifest), settings: manifest.connection?.settings ?? [],
    // An address its code reaches as a local device can be tried before it is saved.
    testableSettings: (manifest.runtime?.local ?? []).flatMap(device => device.setting ? [device.setting] : []),
    // A module that declares no actions has no controls.
    controls: manifest.runtime?.actions !== false, household: Boolean(manifest.connection?.household),
  }))]
}
