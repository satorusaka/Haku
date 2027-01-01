import { isProviderKind, providerOf } from './providers.ts'
import { checkSettings } from '@haku/extension-host/settings'
import type { V1ExtensionManifest, providerHouseholdSchema } from '@haku/contracts'
import type { Pool, PoolClient } from 'pg'
import type { z } from 'zod'
import { blockedSql } from '../extensions/blocked.ts'
import { V1Problem } from '../../problem.ts'
import { serverTimeZone } from '../displays/settings.ts'
import { isRuntimeEndpoint, runtimeDeclarationFromManifest } from '@haku/extension-host/registry'
import type { RuntimeModuleDefinition } from '@haku/extension-host/registry'

/**
 * What a module gets from Haku: the household location when its extension asks for it, and the Owner's values for the
 * settings it declares.
 */
export type ConnectionContext = { household?: z.infer<typeof providerHouseholdSchema>; settings?: Record<string, string>; timeZone?: string }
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

/**
 * For an extension that signs in at an address the Owner types, the settings that hold the address and a token to use
 * instead of the sign-in. Studio shows those two as the connection's address and token, not as settings.
 */
export function addressSettings(manifest: V1ExtensionManifest | undefined) {
  const address = manifest?.runtime?.oauth?.address
  return address ? { address, token: manifest!.connection?.apiKey?.setting } : undefined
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

/** The settings a connection declares for its Settings tab: its extension's connection settings. */
export async function readSettingsDeclaration(db: Pool | PoolClient, kind: string, extensionId: string | null | undefined): Promise<ConnectionDeclaration | undefined> {
  if (!isProviderKind(kind)) return undefined
  return providerOf(kind).extension ? readConnectionDeclaration(db, extensionId) : undefined
}

/**
 * The runtime module an installed extension's active release ships (ADR-041), for a connection whose endpoint is
 * `haku-runtime://<extension id>`, such as `haku-runtime://example.buses`, and that is linked to that extension. Anything else gets none, and so does a release
 * that was blocked (HAK-764): every way to run an extension's code goes through here.
 */
export async function readRuntimeModule(db: Pool | PoolClient, endpoint: string, extensionId: string | null | undefined): Promise<RuntimeModuleDefinition | undefined> {
  if (!extensionId || !isRuntimeEndpoint(endpoint)) return undefined
  const { rows: [row] } = await db.query<{ manifest: V1ExtensionManifest; code: string | null; key: string }>(`
    SELECT release.manifest, release.runtime_module AS code, extension.package_key AS key FROM haku_v1.extensions AS extension
    JOIN haku_v1.extension_releases AS release ON release.extension_id = extension.id AND release.version = extension.active_version
    WHERE extension.id = $1 AND NOT ${blockedSql}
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

/** The time zone the household's calendars and clocks follow. */
export async function readHouseholdTimeZone(db: Pool | PoolClient) {
  const { rows: [row] } = await db.query<{ zone: string | null }>('SELECT time_zone AS zone FROM haku_v1.household_settings WHERE singleton')
  return row?.zone ?? serverTimeZone()
}

/** Checks an Owner's connection settings against the declaration, and answers 422 with every problem. */
export function resolveConnectionSettings(declaration: ConnectionDeclaration | undefined, input: Record<string, string> | undefined, stored?: Record<string, string>, today?: string) {
  const { values, issues } = checkSettings(declaration, input, stored, today)
  if (issues.length) throw new V1Problem(422, 'INVALID_CONNECTION_SETTINGS', 'Unprocessable Content', undefined, { issues })
  return values
}

export async function connectionContext(db: Pool | PoolClient, declaration: ConnectionDeclaration | undefined, settings: Record<string, string> | undefined): Promise<ConnectionContext> {
  const context: ConnectionContext = { timeZone: await readHouseholdTimeZone(db) }
  if (declaration?.household) context.household = await readHouseholdLocation(db)
  if (declaration?.settings?.length) context.settings = settings ?? {}
  return context
}
