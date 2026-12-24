import { runtimeWidening, sameOAuthProvider, v1ExtensionRuntimeSchema } from '@haku/contracts'
import type { V1ExtensionRuntime, V1RuntimeWidening } from '@haku/contracts'
import type { Pool, PoolClient } from 'pg'
import { V1Problem } from '../../problem.ts'

/**
 * What the Owner approved for each connection that runs extension code (HAK-511): the hosts and local devices it may
 * reach, where each secret may go, location precision, the sign-in, controls, events and storage, and the repository
 * the code came from. It is the union of every release the Owner allowed for the connection, so it only grows when
 * they approve more. An automatic update, a rollback or a settings change is checked against it, not against the
 * release it replaces, so nothing gains a permission the Owner never saw.
 */

type Db = Pool | PoolClient
export type ConnectionGrant = { integrationId: string; publisher: string; runtime: V1ExtensionRuntime; approvedVersion: string; approvedAt: string }

/** A stored runtime is read back as JSON, so fill its defaults before comparing. */
const parse = (value: unknown) => v1ExtensionRuntimeSchema.parse(value)

export async function readGrants(db: Db, integrationIds: string[]): Promise<ConnectionGrant[]> {
  if (!integrationIds.length) return []
  const { rows } = await db.query<{ integrationId: string; publisher: string; runtime: unknown; approvedVersion: string; approvedAt: Date }>(`
    SELECT integration_id AS "integrationId", publisher, runtime, approved_version AS "approvedVersion", approved_at AS "approvedAt"
    FROM haku_v1.integration_grants WHERE integration_id = ANY($1::uuid[]) ORDER BY integration_id
  `, [integrationIds])
  return rows.map(row => ({ ...row, runtime: parse(row.runtime), approvedAt: row.approvedAt.toISOString() }))
}

export async function readGrant(db: Db, integrationId: string) {
  return (await readGrants(db, [integrationId]))[0]
}

const union = <T>(a: T[], b: T[]) => [...a, ...b.filter(item => !a.includes(item))]

/** The grant after the Owner approves `runtime` too: every permission either allows. */
export function mergeGrant(grant: V1ExtensionRuntime | undefined, runtime: V1ExtensionRuntime): V1ExtensionRuntime {
  if (!grant) return runtime
  const rank = { coarse: 1, precise: 2 } as const
  const location = !grant.location ? runtime.location : !runtime.location ? grant.location
    : rank[runtime.location.precision] > rank[grant.location.precision] ? runtime.location : grant.location
  const local = [...grant.local.map(device => {
    const next = runtime.local.find(item => item.setting === device.setting)
    return next ? { ...device, protocols: union(device.protocols, next.protocols), ports: union(device.ports, next.ports), topics: union(device.topics, next.topics) } : device
  }), ...runtime.local.filter(device => !grant.local.some(item => item.setting === device.setting))]
  const sendTo: Record<string, string[]> = { ...grant.sendTo }
  for (const [key, destinations] of Object.entries(runtime.sendTo)) sendTo[key] = union(sendTo[key] ?? [], destinations)
  // A sign-in at the same provider URLs gains the new scopes and hosts; at new URLs it is what the Owner approved now.
  const sameProvider = grant.oauth && runtime.oauth && sameOAuthProvider(grant.oauth, runtime.oauth)
  const oauth = !runtime.oauth ? grant.oauth : sameProvider
    ? { ...runtime.oauth, scopes: union(grant.oauth!.scopes, runtime.oauth.scopes), sendTo: union(grant.oauth!.sendTo, runtime.oauth.sendTo) }
    : runtime.oauth
  return {
    ...runtime,
    network: [...grant.network, ...runtime.network.filter(entry => !grant.network.some(item => item.host === entry.host))],
    addresses: [...grant.addresses, ...runtime.addresses.filter(entry => !grant.addresses.some(item => item.setting === entry.setting))],
    local, location, sendTo, oauth,
    storageBytes: Math.max(grant.storageBytes, runtime.storageBytes),
    actions: grant.actions || runtime.actions,
    pictures: runtime.pictures ?? grant.pictures,
    events: [...grant.events, ...runtime.events.filter(item => !grant.events.some(old => old.kind === item.kind))],
  }
}

/**
 * Secret settings a release would send somewhere new. A secret the Owner entered was approved for its destinations,
 * so a release can't redefine them: it declares a new setting instead, which the Owner fills in knowingly.
 */
export function redefinedSecrets(grant: V1ExtensionRuntime, runtime: V1ExtensionRuntime) {
  return Object.entries(runtime.sendTo)
    .filter(([key, destinations]) => grant.sendTo[key] && destinations.some(destination => !grant.sendTo[key].includes(destination)))
    .map(([key]) => key)
}

/** What `runtime` may do beyond every attached connection's grant, worded for the Owner. Empty when within all. */
export function grantsWidening(grants: ConnectionGrant[], runtime: V1ExtensionRuntime | undefined, labels: Record<string, string> = {}) {
  const out: V1RuntimeWidening[] = []
  for (const grant of grants) {
    for (const item of runtimeWidening(grant.runtime, runtime, labels)) if (!out.some(seen => seen.text === item.text)) out.push(item)
  }
  return out
}

export function refuseRedefinedSecrets(grants: ConnectionGrant[], value: unknown) {
  if (value === undefined || value === null) return
  const runtime = parse(value)
  for (const grant of grants) {
    const redefined = redefinedSecrets(grant.runtime, runtime)
    if (redefined.length) throw new V1Problem(409, 'EXTENSION_SECRET_REDEFINED', 'Conflict', undefined, { issues: redefined.map(key => ({ path: `/runtime/sendTo/${key}`, code: 'redefined', message: `${key} would go somewhere new.` })) })
  }
}

/** Before the first test build runs: keeps what the Owner had allowed, for when a published version returns (HAK-600). */
export async function savePublishedGrants(db: PoolClient, integrationIds: string[]) {
  await db.query('DELETE FROM haku_v1.extension_published_grants WHERE integration_id = ANY($1::uuid[])', [integrationIds])
  await db.query(`
    INSERT INTO haku_v1.extension_published_grants (integration_id, publisher, runtime, approved_version, approved_at)
    SELECT integration_id, publisher, runtime, approved_version, approved_at FROM haku_v1.integration_grants WHERE integration_id = ANY($1::uuid[])
  `, [integrationIds])
}

/** The connections that ran a published version before the first test build. */
export async function connectionsBeforeTestBuilds(db: Db, integrationIds: string[]) {
  const { rows } = await db.query<{ id: string; runtime: unknown }>(
    'SELECT integration_id AS id, runtime FROM haku_v1.extension_published_grants WHERE integration_id = ANY($1::uuid[])', [integrationIds])
  return new Map(rows.map(row => [row.id, parse(row.runtime)]))
}

/**
 * What the Owner allowed for test builds ends with them. Each connection gets back its grant from before; one added
 * since gets what the published version before them may do, or nothing when there was none.
 */
export async function restorePublishedGrants(db: PoolClient, integrationIds: string[], publisher: string, published: { version: string; runtime: unknown } | undefined) {
  if (!integrationIds.length) return
  await db.query('DELETE FROM haku_v1.integration_grants WHERE integration_id = ANY($1::uuid[])', [integrationIds])
  await db.query(`
    INSERT INTO haku_v1.integration_grants (integration_id, publisher, runtime, approved_version, approved_at)
    SELECT integration_id, publisher, runtime, approved_version, approved_at FROM haku_v1.extension_published_grants WHERE integration_id = ANY($1::uuid[])
  `, [integrationIds])
  const before = await connectionsBeforeTestBuilds(db, integrationIds)
  if (published?.runtime) for (const id of integrationIds) {
    if (!before.has(id)) await recordGrant(db, id, publisher, published.version, parse(published.runtime))
  }
  await db.query('DELETE FROM haku_v1.extension_published_grants WHERE integration_id = ANY($1::uuid[])', [integrationIds])
}

/**
 * Checks a release about to run on an extension's connections against what the Owner approved for each, and records
 * the approval when they gave it. Without approval, anything beyond a grant stops the switch.
 */
export async function applyGrants(
  db: PoolClient, integrationIds: string[], publisher: string, version: string, value: unknown, approved: boolean,
) {
  if (!integrationIds.length || value === undefined || value === null) return
  const runtime = parse(value)
  const grants = await readGrants(db, integrationIds)
  refuseRedefinedSecrets(grants, runtime)
  if (!approved && grantsWidening(grants, runtime).length) throw new V1Problem(409, 'RUNTIME_CONSENT_REQUIRED', 'Conflict')
  for (const id of integrationIds) {
    const grant = grants.find(item => item.integrationId === id)
    if (grant && !approved) continue
    await recordGrant(db, id, publisher, version, mergeGrant(grant?.runtime, runtime))
  }
}

/** Saves a connection's grant, as when it is created or the Owner approves more. */
export async function recordGrant(db: Db, integrationId: string, publisher: string, version: string, runtime: V1ExtensionRuntime) {
  await db.query(`
    INSERT INTO haku_v1.integration_grants (integration_id, publisher, runtime, approved_version) VALUES ($1, $2, $3, $4)
    ON CONFLICT (integration_id) DO UPDATE SET publisher = EXCLUDED.publisher, runtime = EXCLUDED.runtime,
      approved_version = EXCLUDED.approved_version, approved_at = statement_timestamp()
  `, [integrationId, publisher, JSON.stringify(runtime), version])
}
