import { randomUUID } from 'node:crypto'
import { adapterV1BatchSize, adapterV1MaxResources, adapterV1ResourceKeySchema, adapterV1ResourceSchema } from '@haku/contracts'
import type { AdapterV1Resource } from '@haku/contracts'
import type { PoolClient } from 'pg'
import { z } from 'zod'
import type { integrationCredentialCipher } from './credentials.ts'
import type { CatalogResourceIdentity } from './observations.ts'

const displayText = z.string().min(1).max(120).refine(value => !/[\p{Cc}\p{Cs}]/u.test(value))
const generationSchema = z.uuid()
const sequenceSchema = z.int().positive()
const snapshotSchema = z.array(adapterV1ResourceSchema).max(adapterV1MaxResources)
const deltaSchema = z.strictObject({
  upserts: z.array(adapterV1ResourceSchema).max(adapterV1BatchSize),
  retiredKeys: z.array(adapterV1ResourceKeySchema).max(adapterV1BatchSize),
}).refine(delta => delta.upserts.length + delta.retiredKeys.length <= adapterV1BatchSize)
export const integrationCredentialSchema = z.string().min(1).max(4096).refine(value => !/[\p{Cc}\p{Cs}]/u.test(value))
export const integrationConfigurationSchema = z.strictObject({
  name: displayText,
  kind: z.enum(['home-assistant', 'external']),
  endpoint: z.string().max(2048).pipe(z.url()).refine(value => {
    const url = new URL(value)
    return ['http:', 'https:', 'ws:', 'wss:'].includes(url.protocol)
      && !url.username && !url.password && !url.search && !url.hash
  }),
  credential: integrationCredentialSchema,
})

type CredentialCipher = ReturnType<typeof integrationCredentialCipher>
type Delta = z.infer<typeof deltaSchema>
export type IntegrationConfiguration = z.infer<typeof integrationConfigurationSchema>

export async function registerIntegration(db: PoolClient, cipher: CredentialCipher, input: IntegrationConfiguration, providerInstanceId: string | null = null) {
  const { name, kind, endpoint, credential } = integrationConfigurationSchema.parse(input)
  const id = randomUUID()
  const { rows: [created] } = await db.query<{ id: string; name: string; kind: IntegrationConfiguration['kind']; enabled: boolean }>(`
    INSERT INTO haku_v1.integrations (id, name, kind, endpoint, secret_envelope, provider_instance_id)
    VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, name, kind, enabled
  `, [id, name, kind, endpoint, cipher.seal(id, credential), providerInstanceId])
  return created
}

export async function beginCatalogConnection(db: PoolClient, cipher: CredentialCipher, integrationId: string) {
  const generation = randomUUID()
  const { rows: [connection] } = await db.query<{
    kind: IntegrationConfiguration['kind']; endpoint: string; secret_envelope: string; provider_instance_id: string | null
  }>(`
    UPDATE haku_v1.integrations SET connection_generation = $2, catalog_sequence = 0, status = 'connecting'
    WHERE id = $1 AND enabled AND retired_at IS NULL RETURNING kind, endpoint, secret_envelope, provider_instance_id
  `, [integrationId, generation])
  if (!connection) return null
  return {
    generation,
    kind: connection.kind,
    endpoint: connection.endpoint,
    providerInstanceId: connection.provider_instance_id,
    credential: cipher.open(integrationId, connection.secret_envelope),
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

async function upsertResources(db: PoolClient, integrationId: string, resources: AdapterV1Resource[]) {
  await db.query(`
    INSERT INTO haku_v1.resources (integration_id, external_key, label, capabilities)
    SELECT $1, item.key, item.label, item.capabilities
    FROM jsonb_to_recordset($2::jsonb) AS item(key text, label text, capabilities text[])
    ON CONFLICT (integration_id, external_key) WHERE retired_at IS NULL
    DO UPDATE SET label = EXCLUDED.label, capabilities = EXCLUDED.capabilities
  `, [integrationId, JSON.stringify(resources)])
}

async function recordSequence(db: PoolClient, integrationId: string, sequence: number) {
  await db.query('UPDATE haku_v1.integrations SET catalog_sequence = $2 WHERE id = $1', [integrationId, sequence])
}

export async function activeCatalogIdentities(db: PoolClient, integrationId: string) {
  const { rows } = await db.query<CatalogResourceIdentity>(`
    SELECT id, external_key AS key, capabilities FROM haku_v1.resources
    WHERE integration_id = $1 AND retired_at IS NULL
  `, [integrationId])
  return rows
}

// Call within a transaction after assembling a complete snapshot for this connection.
export async function replaceResourceCatalog(db: PoolClient, integrationId: string, generation: string, sequence: number, input: AdapterV1Resource[]) {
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
  return true
}

// The adapter owns wire sequencing and baseline completion. The catalog additionally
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
  if (remaining.count + upserts.length > adapterV1MaxResources) throw new Error('Integration resource limit exceeded.')
  await db.query(`
    UPDATE haku_v1.resources SET retired_at = statement_timestamp()
    WHERE integration_id = $1 AND retired_at IS NULL AND external_key = ANY($2::text[])
  `, [integrationId, retiredKeys])
  await upsertResources(db, integrationId, upserts)
  await recordSequence(db, integrationId, sequence)
  return true
}
