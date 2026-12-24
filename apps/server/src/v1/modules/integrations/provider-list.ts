import { apiKeyScheme } from '@haku/contracts'
import type { V1ExtensionManifest, V1IntegrationProvider } from '@haku/contracts'
import type { Pool } from 'pg'
import { extensionIconUrl } from '../extensions/icons.ts'
import { addressSettings } from './connection-context.ts'
import { homeAssistantExtension, knownCapabilities, providerKinds, providerOf } from './providers.ts'

/** The address that runs an installed extension's code on this server (ADR-041). */
const runtimeEndpoint = (extensionKey: string) => `haku-runtime://${extensionKey}`

/** The extension's API key, and the page that creates one with the scheme for an address typed without it (HAK-540). */
function apiKeyOf({ connection, runtime }: V1ExtensionManifest): V1IntegrationProvider['apiKey'] {
  if (!connection?.apiKey) return null
  const { setting, create } = connection.apiKey
  return { setting, create: !create ? null : 'url' in create ? create : { ...create, scheme: apiKeyScheme(runtime?.local ?? [], create.setting) ?? 'http' } }
}

/** The README's "Set it up" part. GitHub opens the top of the README when it has none. */
const setupGuide = (repository: string) => `https://github.com/${repository}#set-it-up`

/**
 * Everything the Owner can connect (HAK-517): built-in providers first, then the extensions that come with Haku, then
 * installed extensions that run code, by name.
 */
export async function listProviders(pool: Pool): Promise<V1IntegrationProvider[]> {
  const { rows: connected } = await pool.query<{ kind: string; extensionId: string | null; count: number }>(`
    SELECT kind, extension_id AS "extensionId", count(*)::int AS count FROM haku_v1.integrations WHERE retired_at IS NULL GROUP BY 1, 2
  `)
  const { rows: extensions } = await pool.query<{ id: string; bundled: boolean; test: boolean; manifest: V1ExtensionManifest }>(`
    SELECT extension.id, extension.bundled, release.test_file IS NOT NULL AS test, release.manifest FROM haku_v1.extensions AS extension
    JOIN haku_v1.extension_releases AS release ON release.extension_id = extension.id AND release.version = extension.active_version
    WHERE release.manifest -> 'runtime' IS NOT NULL ORDER BY extension.bundled DESC, lower(release.manifest ->> 'title'), extension.id
  `)
  const connections = (kind: string, extensionId?: string) =>
    connected.filter(row => row.kind === kind && (extensionId === undefined || row.extensionId === extensionId)).reduce((total, row) => total + row.count, 0)
  // The extension takes the built-in connection's place (HAK-524).
  const replaced = extensions.some(({ manifest }) => manifest.id === homeAssistantExtension)
  const builtIn = providerKinds.map(kind => ({ kind, provider: providerOf(kind) }))
    .filter(({ provider }) => provider.execution === 'native' && !replaced).map(({ kind, provider }) => ({
    id: provider.kind, kind, extensionId: null, title: provider.title, description: provider.description, icon: provider.icon, iconUrl: null,
    builtIn: true, connections: connections(provider.kind), credit: null, guide: null, endpoint: null,
    address: provider.address && { placeholder: provider.address.placeholder },
    signsInAtAddress: provider.signIn.includes('oauth-at-address'), token: provider.token, apiKey: null,
    settings: Array.isArray(provider.settings) ? provider.settings : [], testableSettings: [], controls: true, household: false,
    capabilities: [...knownCapabilities[provider.kind] ?? []], photos: false,
  }))
  return [...builtIn, ...extensions.map(({ id, bundled, test, manifest }) => {
    const at = addressSettings(manifest)
    const settings = manifest.connection?.settings ?? []
    const [address, token] = [at?.address, at?.token].map(key => settings.find(setting => setting.key === key))
    return {
      id, kind: 'extension' as const, extensionId: id, title: manifest.title, description: manifest.description ?? null, icon: manifest.icon ?? null,
      iconUrl: extensionIconUrl(manifest),
      builtIn: bundled, connections: connections('extension', id), credit: manifest.credit ?? null,
      // A test build's repository may not be there yet.
      guide: bundled || test ? null : setupGuide(manifest.repository), endpoint: at ? null : runtimeEndpoint(manifest.id),
      address: at ? { placeholder: address?.placeholder ?? 'http://192.168.1.20' } : null,
      signsInAtAddress: Boolean(at), token: token ? { label: token.label, help: token.help ?? '' } : null, apiKey: at ? null : apiKeyOf(manifest),
      settings: settings.filter(setting => setting !== address && setting !== token),
      // An address its code reaches as a local device can be tried before it is saved.
      testableSettings: (manifest.runtime?.local ?? []).flatMap(device => device.setting && device.setting !== at?.address ? [device.setting] : []),
      // A module that declares no actions has no controls.
      controls: manifest.runtime?.actions !== false, household: Boolean(manifest.connection?.household),
      capabilities: [...knownCapabilities[manifest.id] ?? (manifest.runtime?.calendar ? ['calendar.events.v1', 'calendar.range.v1'] : [])],
      photos: Boolean(manifest.runtime?.photos),
    }
  })]
}
