import { refreshHouseholdFollowersLater } from '../displays/household-followers.ts'
import { randomUUID } from 'node:crypto'
import { providerBatchSize, providerMaxResources, providerResourceKeySchema, providerResourceSchema, connectionSettingsMax } from '@haku/contracts'
import type { ProviderResource } from '@haku/contracts'
import { nearestCalendarColor } from '@haku/contracts/widgets'
import type { PoolClient } from 'pg'
import { z } from 'zod'
import type { integrationCredentialCipher } from './credentials.ts'
import type { CatalogResourceIdentity } from './observations.ts'
import { providerKinds, providerOf } from './providers.ts'
import type { ProviderKind } from './providers.ts'

const displayText = z.string().min(1).max(120).refine(value => !/[\p{Cc}\p{Cs}]/u.test(value))
const generationSchema = z.uuid()
const sequenceSchema = z.int().positive()
const snapshotSchema = z.array(providerResourceSchema).max(providerMaxResources)
const deltaSchema = z.strictObject({
  upserts: z.array(providerResourceSchema).max(providerBatchSize),
  retiredKeys: z.array(providerResourceKeySchema).max(providerBatchSize),
}).refine(delta => delta.upserts.length + delta.retiredKeys.length <= providerBatchSize)
export const integrationCredentialSchema = z.string().min(1).max(4096).refine(value => !/[\p{Cc}\p{Cs}]/u.test(value))
/** The fields of a connection's configuration; parse with integrationConfigurationSchema, which checks them together. */
export const integrationConfigurationFields = z.strictObject({
  name: displayText,
  kind: z.enum(providerKinds),
  endpoint: z.string().max(2048).pipe(z.url()).refine(value => {
    const url = new URL(value)
    // haku-runtime://<module> names the runtime module an extension connection runs (ADR-041).
    return ['http:', 'https:', 'haku-runtime:'].includes(url.protocol)
      && !url.username && !url.password && !url.search && !url.hash
  }),
  credential: integrationCredentialSchema,
})
/** An extension connection always names a runtime module, and nothing else does; other addresses suit their provider (HAK-508). */
export function addressSuitsProvider(input: { kind: z.infer<typeof integrationConfigurationFields>['kind']; endpoint: string }) {
  const protocol = URL.parse(input.endpoint)?.protocol
  if (input.kind === 'extension') return protocol === 'haku-runtime:'
  return protocol !== undefined && protocol !== 'haku-runtime:' && Boolean(providerOf(input.kind).address?.protocols.includes(protocol))
}
/** What Studio may send: an extension that signs in at an address has the one the Owner typed, which the lifecycle files. */
export const typedAddressSuitsProvider = (input: Parameters<typeof addressSuitsProvider>[0]) => addressSuitsProvider(input)
  || (input.kind === 'extension' && ['http:', 'https:'].includes(URL.parse(input.endpoint)?.protocol ?? ''))
const addressCheck = { path: ['endpoint'], message: 'This address does not suit the integration kind.' }
export const integrationConfigurationSchema = integrationConfigurationFields.refine(addressSuitsProvider, addressCheck)

/** The Owner's values for the settings a linked extension declares, by key (ADR-016 amendment, 14 December 2026). */
export const connectionSettingsInputSchema = z.record(z.string().regex(/^[a-z][A-Za-z0-9]{0,31}$/), z.string().max(16_384))
  .refine(values => Object.keys(values).length <= connectionSettingsMax, `An extension declares at most ${connectionSettingsMax} connection settings.`)
/**
 * An update may leave out the credential to keep the stored one, but only while the endpoint stays the same. Extension
 * settings left out keep their stored values on the same terms.
 */
export const integrationUpdateSchema = integrationConfigurationFields.extend({
  credential: integrationCredentialSchema.optional(), settings: connectionSettingsInputSchema.optional(),
}).refine(typedAddressSuitsProvider, addressCheck)

type CredentialCipher = ReturnType<typeof integrationCredentialCipher>
type Delta = z.infer<typeof deltaSchema>
export type IntegrationConfiguration = z.infer<typeof integrationConfigurationSchema>
export type IntegrationUpdate = z.infer<typeof integrationUpdateSchema>
/** An extension connection provides the capabilities of one installed extension (ADR-031). */
export type ExternalEnrollment = IntegrationConfiguration & { extensionId?: string | null; settings?: Record<string, string> }
export type IntegrationEnrollment = ExternalEnrollment
export type IntegrationKind = IntegrationEnrollment['kind']

export async function registerIntegration(db: PoolClient, cipher: CredentialCipher, input: IntegrationEnrollment, providerInstanceId: string | null = null) {
  const { name, kind, endpoint, credential } = integrationConfigurationSchema.parse({ name: input.name, kind: input.kind, endpoint: input.endpoint, credential: input.credential })
  const extensionId = input.kind !== 'home-assistant' ? input.extensionId ?? null : null
  const id = randomUUID()
  const settings = input.kind !== 'home-assistant' && input.settings && Object.keys(input.settings).length
    ? cipher.seal(id, JSON.stringify(input.settings), 'settings') : null
  // The settings column is only named when there are settings, so older schemas in migration tests still take the rest.
  const { rows: [created] } = await db.query<{ id: string; name: string; kind: IntegrationKind; enabled: boolean }>(`
    INSERT INTO haku_v1.integrations (id, name, kind, endpoint, secret_envelope, provider_instance_id, extension_id${settings ? ', settings_envelope' : ''})
    VALUES ($1, $2, $3, $4, $5, $6, $7${settings ? ', $8' : ''}) RETURNING id, name, kind, enabled
  `, [id, name, kind, endpoint, cipher.seal(id, credential), providerInstanceId,
    extensionId, ...(settings ? [settings] : [])])
  return created
}

export async function beginCatalogConnection(db: PoolClient, cipher: CredentialCipher, integrationId: string) {
  const generation = randomUUID()
  const { rows: [connection] } = await db.query<{
    kind: ProviderKind; endpoint: string; secret_envelope: string; provider_instance_id: string | null
    extension_id: string | null; settings_envelope: string | null; runtime_location: 'coarse' | null; runtime_certificates: Record<string, string> | null
  }>(`
    UPDATE haku_v1.integrations SET connection_generation = $2, catalog_sequence = 0, status = 'connecting'
    WHERE id = $1 AND enabled AND retired_at IS NULL
    RETURNING kind, endpoint, secret_envelope, provider_instance_id, extension_id,
      to_jsonb(integrations) ->> 'settings_envelope' AS settings_envelope, to_jsonb(integrations) ->> 'runtime_location' AS runtime_location,
      to_jsonb(integrations) -> 'runtime_certificates' AS runtime_certificates
  `, [integrationId, generation])
  if (!connection) return null
  return {
    generation, extensionId: connection.extension_id,
    kind: connection.kind,
    endpoint: connection.endpoint,
    providerInstanceId: connection.provider_instance_id,
    runtimeLocation: connection.runtime_location ?? undefined,
    runtimeCertificates: connection.runtime_certificates ?? undefined,
    credential: cipher.open(integrationId, connection.secret_envelope),
    settings: connection.settings_envelope
      ? JSON.parse(cipher.open(integrationId, connection.settings_envelope, 'settings')) as Record<string, string> : undefined,
  }
}

async function lockCatalog(db: PoolClient, integrationId: string, generation: string, sequence: number) {
  const { rows: [current] } = await db.query<{ catalog_sequence: string }>(`
    SELECT catalog_sequence FROM haku_v1.integrations
    WHERE id = $1 AND connection_generation = $2 AND enabled AND retired_at IS NULL FOR UPDATE
  `, [integrationId, generationSchema.parse(generation)])
  return current && sequenceSchema.parse(sequence) > Number(current.catalog_sequence) ? Number(current.catalog_sequence) : null
}

function verifyDistinctKeys(keys: string[]) {
  if (new Set(keys).size !== keys.length) throw new Error('Catalog update contains repeated resource keys.')
}

// A key that returns is the same resource (HAK-550), so widgets, defaults and rules that name it work again. One the
// Owner turned off stays off. Otherwise it gets a new enablement, so commands queued before it went away can't run.
async function returnRetiredResources(db: PoolClient, integrationId: string, keys: string[]) {
  await db.query(`
    UPDATE haku_v1.resources SET retired_at = NULL,
      enablement_id = CASE WHEN enablement_id IS NULL THEN NULL ELSE gen_random_uuid() END
    WHERE id IN (
      SELECT DISTINCT ON (external_key) id FROM haku_v1.resources AS retired
      WHERE integration_id = $1 AND external_key = ANY($2::text[]) AND NOT EXISTS (
        SELECT 1 FROM haku_v1.resources AS live
        WHERE live.integration_id = $1 AND live.external_key = retired.external_key AND live.retired_at IS NULL
      )
      ORDER BY external_key, retired_at DESC
    )
  `, [integrationId, keys])
}

async function upsertResources(db: PoolClient, integrationId: string, resources: ProviderResource[]) {
  await returnRetiredResources(db, integrationId, resources.map(resource => resource.key))
  // The picker order (0089) is only written by providers that send one, so catalogs without it work on any schema.
  const ordered = resources.some(resource => resource.order !== undefined)
  // Requested icons (0100) are written whenever the schema has them, so one that now translates is cleared.
  const requested = (await db.query(`SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'haku_v1' AND table_name = 'resources' AND column_name = 'requested_icon'`)).rowCount === 1
  // A calendar's own colour (0101, HAK-371), mapped onto the palette; Studio's choice (color) stays the Owner's.
  const colored = (await db.query(`SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'haku_v1' AND table_name = 'resources' AND column_name = 'reported_color'`)).rowCount === 1
  // The provider's kind of device (0113, HAK-491), for Studio's preset suggestions.
  const classed = (await db.query(`SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'haku_v1' AND table_name = 'resources' AND column_name = 'device_class'`)).rowCount === 1
  // The resource new widgets start with (0136, HAK-665).
  const defaulted = (await db.query(`SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'haku_v1' AND table_name = 'resources' AND column_name = 'is_default'`)).rowCount === 1
  // Each column beside what the provider calls it. A row that already says the same is not written.
  const columns = [['label', 'label'], ['capabilities', 'capabilities'], ['icon', 'icon'], ['part_of', '"partOf"'],
    ...(ordered ? [['catalog_order', '"order"']] : []), ...(requested ? [['requested_icon', '"requestedIcon"']] : []),
    ...(colored ? [['reported_color', '"reportedColor"']] : []), ...(classed ? [['device_class', '"deviceClass"']] : []),
    ...(defaulted ? [['is_default', '"isDefault"']] : [])]
  const each = (write: (column: string, field: string) => string) => columns.map(([column, field]) => write(column, field)).join(', ')
  await db.query(`
    INSERT INTO haku_v1.resources (integration_id, external_key, ${each(column => column)})
    SELECT $1, item.key, ${each((_, field) => `item.${field}`)}
    FROM jsonb_to_recordset($2::jsonb) AS item(key text, label text, capabilities text[], icon text, "partOf" text, "order" integer, "requestedIcon" text, "reportedColor" text, "deviceClass" text, "isDefault" boolean)
    ON CONFLICT (integration_id, external_key) WHERE retired_at IS NULL
    DO UPDATE SET ${each(column => `${column} = EXCLUDED.${column}`)}
    WHERE (${each(column => `resources.${column}`)}) IS DISTINCT FROM (${each(column => `EXCLUDED.${column}`)})
  `, [integrationId, JSON.stringify(resources.map(({ color, default: isDefault, ...resource }) => ({
    ...resource, reportedColor: nearestCalendarColor(color) ?? null, isDefault: isDefault ?? false,
  })))])
}

async function recordSequence(db: PoolClient, integrationId: string, sequence: number) {
  await db.query('UPDATE haku_v1.integrations SET catalog_sequence = $2 WHERE id = $1', [integrationId, sequence])
}

/** The connection's live resources, or those among `keys`. */
export async function activeCatalogIdentities(db: PoolClient, integrationId: string, keys: string[] | null = null) {
  const { rows } = await db.query<CatalogResourceIdentity>(`
    SELECT id, external_key AS key, capabilities FROM haku_v1.resources
    WHERE integration_id = $1 AND retired_at IS NULL AND ($2::text[] IS NULL OR external_key = ANY($2))
  `, [integrationId, keys])
  return rows
}

// Call within a transaction after assembling a complete snapshot for this connection.
export async function replaceResourceCatalog(db: PoolClient, integrationId: string, generation: string, sequence: number, input: ProviderResource[]) {
  if (await lockCatalog(db, integrationId, generation, sequence) !== 0) return false
  const resources = snapshotSchema.parse(input)
  const keys = resources.map(resource => resource.key)
  verifyDistinctKeys(keys)
  await db.query(`
    UPDATE haku_v1.resources SET retired_at = statement_timestamp()
    WHERE integration_id = $1 AND retired_at IS NULL AND NOT (external_key = ANY($2::text[]))
  `, [integrationId, keys])
  await upsertResources(db, integrationId, resources)
  await recordSequence(db, integrationId, sequence)
  refreshHouseholdFollowersLater(db)
  return true
}

// The provider ingress owns sequencing and baseline completion. The catalog additionally
// fences writes from older connections and serializes them with a replacement snapshot.
export async function applyResourceChanges(db: PoolClient, integrationId: string, generation: string, sequence: number, input: Delta) {
  const previous = await lockCatalog(db, integrationId, generation, sequence)
  if (previous === null || previous === 0) return false
  const { upserts, retiredKeys } = deltaSchema.parse(input)
  const keys = [...upserts.map(resource => resource.key), ...retiredKeys]
  verifyDistinctKeys(keys)
  const { rows: [remaining] } = await db.query<{ count: number }>(`
    SELECT count(*)::int AS count FROM haku_v1.resources
    WHERE integration_id = $1 AND retired_at IS NULL AND NOT (external_key = ANY($2::text[]))
  `, [integrationId, keys])
  if (remaining.count + upserts.length > providerMaxResources) throw new Error('Integration resource limit exceeded.')
  await db.query(`
    UPDATE haku_v1.resources SET retired_at = statement_timestamp()
    WHERE integration_id = $1 AND retired_at IS NULL AND external_key = ANY($2::text[])
  `, [integrationId, retiredKeys])
  await upsertResources(db, integrationId, upserts)
  await recordSequence(db, integrationId, sequence)
  // New calendars may join the household's, and retired resources leave its defaults (P-HAK-17).
  refreshHouseholdFollowersLater(db)
  return true
}
