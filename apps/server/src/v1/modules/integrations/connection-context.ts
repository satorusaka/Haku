import { isProviderKind, providerOf } from './providers.ts'
import { connectionSettingDefault, connectionSettingType, connectionSettingValueIssue } from '@haku/contracts'
import type { FieldIssue, V1ExtensionManifest, providerHouseholdSchema } from '@haku/contracts'
import type { Pool, PoolClient } from 'pg'
import type { z } from 'zod'
import { V1Problem } from '../../problem.ts'
import { isRuntimeEndpoint, runtimeDeclarationFromManifest } from './runtime/registry.ts'
import type { RuntimeModuleDefinition } from './runtime/registry.ts'

/**
 * What a module gets from Haku: the household location when its extension asks for it, and the Owner's values for the
 * settings it declares.
 */
export type ConnectionContext = { household?: z.infer<typeof providerHouseholdSchema>; settings?: Record<string, string> }
/** An extension's `connection` declaration: the settings and household location its module asks for. */
export type ConnectionDeclaration = NonNullable<V1ExtensionManifest['connection']>

/** The manifest of an installed extension's active release, if any. */
export async function readActiveManifest(db: Pool | PoolClient, extensionId: string) {
  const { rows: [row] } = await db.query<{ manifest: V1ExtensionManifest }>(`
    SELECT release.manifest FROM haku_v1.extensions AS extension
    JOIN haku_v1.extension_releases AS release ON release.extension_id = extension.id AND release.version = extension.active_version
    WHERE extension.id = $1
  `, [extensionId])
  return row?.manifest
}

/** The connection declaration of an installed extension's active release, if any. */
export async function readConnectionDeclaration(db: Pool | PoolClient, extensionId: string | null | undefined) {
  if (!extensionId) return undefined
  const { rows: [row] } = await db.query<{ manifest: V1ExtensionManifest }>(`
    SELECT release.manifest FROM haku_v1.extensions AS extension
    JOIN haku_v1.extension_releases AS release ON release.extension_id = extension.id AND release.version = extension.active_version
    WHERE extension.id = $1
  `, [extensionId])
  return row?.manifest.connection
}

/**
 * The settings a connection declares for its Settings tab: a linked extension's connection settings, or the built-in
 * Home Assistant connection's own (HAK-390).
 */
export async function readSettingsDeclaration(db: Pool | PoolClient, kind: string, extensionId: string | null | undefined): Promise<ConnectionDeclaration | undefined> {
  if (!isProviderKind(kind)) return undefined
  const { settings } = providerOf(kind)
  if (settings === 'extension') return readConnectionDeclaration(db, extensionId)
  return settings ? { settings } : undefined
}

/**
 * The runtime module an installed extension's active release ships (ADR-041), for a connection whose endpoint is
 * `haku-runtime://<extension id>`, such as `haku-runtime://example.buses`, and that is linked to that extension. Anything else gets none.
 */
export async function readRuntimeModule(db: Pool | PoolClient, endpoint: string, extensionId: string | null | undefined): Promise<RuntimeModuleDefinition | undefined> {
  if (!extensionId || !isRuntimeEndpoint(endpoint)) return undefined
  const { rows: [row] } = await db.query<{ manifest: V1ExtensionManifest; code: string | null; key: string }>(`
    SELECT release.manifest, release.runtime_module AS code, extension.package_key AS key FROM haku_v1.extensions AS extension
    JOIN haku_v1.extension_releases AS release ON release.extension_id = extension.id AND release.version = extension.active_version
    WHERE extension.id = $1
  `, [extensionId])
  if (!row?.code || URL.parse(endpoint)?.hostname !== row.key) return undefined
  const runtime = runtimeDeclarationFromManifest(row.manifest)
  return runtime && { name: row.key, code: row.code, runtime, trustedCertificates: {} }
}

/** The household's location for modules, or null while the Owner hasn't set one. */
export async function readHouseholdLocation(db: Pool | PoolClient) {
  const { rows: [row] } = await db.query<{ latitude: number | null; longitude: number | null; time_zone: string | null }>(
    'SELECT latitude, longitude, time_zone FROM haku_v1.household_settings WHERE singleton')
  return row?.latitude != null && row.longitude != null && row.time_zone
    ? { latitude: row.latitude, longitude: row.longitude, timeZone: row.time_zone } : null
}

/**
 * Checks an Owner's connection settings against the declaration. A setting left out keeps its stored value, so editing a
 * connection needn't repeat a secret; a required setting with neither fails. Unknown keys and empty values fail too.
 */
export function resolveConnectionSettings(declaration: ConnectionDeclaration | undefined, input: Record<string, string> | undefined, stored?: Record<string, string>) {
  const declared = declaration?.settings ?? []
  const values: Record<string, string> = {}
  const issues: FieldIssue[] = []
  for (const key of Object.keys(input ?? {})) {
    if (!declared.some(setting => setting.key === key)) issues.push({ path: `/settings/${key}`, code: 'unrecognized_keys', message: 'The extension doesn’t declare this setting.' })
  }
  for (const setting of declared) {
    const given = input?.[setting.key]?.trim()
    // A choice, number or toggle the Owner never set takes the manifest's default; a toggle is off without one.
    const value = given || stored?.[setting.key] || (connectionSettingType(setting) === 'text' || connectionSettingType(setting) === 'address' ? '' : connectionSettingDefault(setting))
    if (!value) {
      if (setting.required) issues.push({ path: `/settings/${setting.key}`, code: 'required', message: `Enter ${setting.label}.` })
      continue
    }
    const problem = connectionSettingValueIssue(setting, value)
    if (problem) {
      issues.push({ path: `/settings/${setting.key}`, code: 'invalid', message: problem })
      continue
    }
    values[setting.key] = connectionSettingType(setting) === 'number' ? String(Number(value)) : value
  }
  if (issues.length) throw new V1Problem(422, 'INVALID_CONNECTION_SETTINGS', 'Unprocessable Content', undefined, { issues })
  return values
}

export async function connectionContext(db: Pool | PoolClient, declaration: ConnectionDeclaration | undefined, settings: Record<string, string> | undefined): Promise<ConnectionContext> {
  const context: ConnectionContext = {}
  if (declaration?.household) context.household = await readHouseholdLocation(db)
  if (declaration?.settings?.length) context.settings = settings ?? {}
  return context
}
