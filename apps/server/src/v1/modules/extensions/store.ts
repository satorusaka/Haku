import type { WidgetManifest } from '@haku/contracts/widgets'
import type { V1ExtensionManifest, V1ExtensionOrigin, V1ExtensionRemoval, V1ExtensionUpdateImpact, V2CapabilityDefinition } from '@haku/contracts'
import { hakuRepository } from '@haku/extension-host/release'
import type { DrawnImage, ExtensionRelease } from './icons.ts'
import type { Pool, PoolClient } from 'pg'
import { V1Problem } from '../../problem.ts'
import { activateExtensionWidgets, widgetUsage } from '../widgets/activation.ts'
import { stageWidgetVersion, widgetPackageDigest } from '../widgets/catalog.ts'
import { forgetKeptValues } from '../widgets/kept-values.ts'
import { displaysLosingPhotos, displaysShowingPhotosSql } from '../photos/playlists.ts'
import { applyGrants, connectionsBeforeTestBuilds, readGrants, refuseRedefinedSecrets, restorePublishedGrants, savePublishedGrants } from './grants.ts'
import { changedCapabilities, checkWidgetCapabilities, dropTestCapabilities, readCapabilityRegistry, registerCapabilities, requireCapabilitiesUnused, requireReadableCapabilities } from './capabilities.ts'
import type { StagedExtension } from './github.ts'
import { clearFromDisplays, displayLosses, planRemoval } from '../displays/extension-removal.ts'
import { usedIconNames } from '../runtime/icons.ts'
import { lockSpaces } from '../displays/replacement.ts'
import { refreshHouseholdFollowersLater } from '../displays/household-followers.ts'
import { retireIntegration } from '../integrations/lifecycle-store.ts'
import { recordAudit } from '../operations/audit.ts'
import type { AuditActor } from '../operations/audit.ts'

type Source = { id: string; repository: string; githubId: string }
/** `githubId` is null for an extension that comes with Haku (HAK-521), and for one never installed from GitHub (HAK-600). */
type Installed = { id: string; packageKey: string; repository: string; githubId: string | null; bundled: boolean; origin: V1ExtensionOrigin; activeVersion: string | null; previousVersion: string | null }
type Release = {
  version: string; manifest: V1ExtensionManifest; capabilities: V2CapabilityDefinition[]
  /** Null for a bundled release and for a test build. */
  commit: string | null; manifestDigest: string
  /** The file a test build came from, and when (HAK-600). */
  testFile: string | null; uploadedAt: Date | null; testComputer: string | null
}
type WidgetReference = { definitionId: string; versionId: string }
const extensionFields = `id, package_key AS "packageKey", repository, github_id AS "githubId", bundled, origin,
  active_version AS "activeVersion", previous_version AS "previousVersion"`
const sourceFields = 'id, repository, github_id AS "githubId"'
const notFound = () => new V1Problem(404, 'NOT_FOUND', 'Not Found')
const conflict = (code: string) => new V1Problem(409, code, 'Conflict')

/** Bundled releases and test builds are stored under their version and digest: `1.0.0+ab12cd34ef56`. */
const buildVersion = (staged: ExtensionRelease) => `${staged.manifest.version}+${staged.manifestDigest.slice(0, 12)}`
const isBuild = (version: string | null) => version !== null && version.includes('+')
/** The version its author gave a stored release. */
export const authorVersion = (version: string) => version.replace(/\+.*$/, '')
/** Whether an unpublished build from a file is what runs now (HAK-600). */
export const runsTestBuild = (extension: Pick<Installed, 'activeVersion'> & { bundled?: boolean }) => !extension.bundled && isBuild(extension.activeVersion)

/** A stored release and its extension as the API shows them. */
export function presentStoredRelease({ testFile: _file, uploadedAt: _at, testComputer: _computer, ...release }: Release) {
  return { ...release, version: authorVersion(release.version) }
}
export function presentExtension({ bundled: _bundled, ...extension }: Installed, release: Pick<Release, 'testFile' | 'uploadedAt' | 'testComputer'> | undefined) {
  return {
    ...extension, activeVersion: extension.activeVersion && authorVersion(extension.activeVersion),
    testBuild: release?.testFile ? { file: release.testFile, uploadedAt: release.uploadedAt!.toISOString(), computer: release.testComputer } : null,
  }
}

export async function listExtensionSources(db: Pool | PoolClient) {
  return (await db.query<Source>(`SELECT ${sourceFields} FROM haku_v1.extension_sources ORDER BY repository`)).rows
}

export async function addExtensionSource(db: PoolClient, input: Pick<Source, 'repository' | 'githubId'>) {
  await lockExtensions(db)
  const sources = await listExtensionSources(db)
  const existing = sources.find(source => source.repository === input.repository || source.githubId === input.githubId)
  if (existing) {
    if (existing.repository !== input.repository || existing.githubId !== input.githubId) throw conflict('EXTENSION_SOURCE_CONFLICT')
    return existing
  }
  if (sources.length >= 32) throw conflict('EXTENSION_SOURCE_LIMIT')
  return (await db.query<Source>(`
    INSERT INTO haku_v1.extension_sources (repository, github_id) VALUES ($1, $2) RETURNING ${sourceFields}
  `, [input.repository, input.githubId])).rows[0]
}

export async function removeExtensionSource(db: PoolClient, id: string) {
  await lockExtensions(db)
  if (!(await db.query('DELETE FROM haku_v1.extension_sources WHERE id = $1', [id])).rowCount) throw notFound()
}

/**
 * Installed extensions from repositories the Owner no longer lists follow the community catalog once it has them
 * (HAK-763), so one added by hand before it was listed keeps its widgets and settings. Returns their ids.
 */
export async function adoptCommunityExtensions(db: Pool | PoolClient, repositories: string[]) {
  return (await db.query<{ id: string }>(`
    UPDATE haku_v1.extensions AS extension SET origin = 'community'
    WHERE origin = 'own' AND NOT bundled AND github_id IS NOT NULL AND active_version IS NOT NULL AND repository = ANY($1)
      AND NOT EXISTS (SELECT 1 FROM haku_v1.extension_sources AS source WHERE source.repository = extension.repository)
    RETURNING id
  `, [repositories])).rows.map(row => row.id)
}

export async function communityState(db: Pool | PoolClient) {
  const { rows: [row] } = await db.query<{ state: 'offered' | 'on' | 'off' }>('SELECT community_extensions AS state FROM haku_v1.household_settings WHERE singleton')
  return row?.state ?? 'offered'
}

export async function lockExtensions(db: PoolClient) {
  await db.query('SELECT pg_advisory_xact_lock(68426716::bigint)')
}

/** An extension a connection can run: installed by the Owner, or bundled with Haku. */
export async function getExtension(db: Pool | PoolClient, id: string) {
  const { rows: [extension] } = await db.query<Installed>(`
    SELECT ${extensionFields} FROM haku_v1.extensions WHERE id = $1 AND active_version IS NOT NULL
  `, [id])
  if (!extension) throw notFound()
  return extension
}

/** An extension the Owner installed and manages. Bundled ones change only with Haku itself. */
export async function getInstalledExtension(db: Pool | PoolClient, id: string) {
  const extension = await getExtension(db, id)
  if (extension.bundled) throw notFound()
  return extension
}

export async function getExtensionRelease(db: Pool | PoolClient, id: string, version: string | null) {
  const { rows: [release] } = await db.query<Release>(`
    SELECT version, manifest, capabilities, commit_sha AS commit, manifest_digest AS "manifestDigest",
      test_file AS "testFile", uploaded_at AS "uploadedAt", test_computer AS "testComputer"
    FROM haku_v1.extension_releases WHERE extension_id = $1 AND version = $2
  `, [id, version])
  return release
}

export async function listInstalledExtensions(db: Pool) {
  const { rows } = await db.query<Installed & Pick<Release, 'manifest' | 'manifestDigest' | 'commit' | 'testFile' | 'uploadedAt' | 'testComputer'>>(`
    SELECT extension.id, extension.repository, extension.github_id AS "githubId", extension.bundled, extension.origin, extension.package_key AS "packageKey",
      extension.active_version AS "activeVersion", extension.previous_version AS "previousVersion", release.manifest,
      release.manifest_digest AS "manifestDigest", release.commit_sha AS commit, release.test_file AS "testFile", release.uploaded_at AS "uploadedAt",
      release.test_computer AS "testComputer"
    FROM haku_v1.extensions AS extension JOIN haku_v1.extension_releases AS release
      ON release.extension_id = extension.id AND release.version = extension.active_version
    WHERE NOT extension.bundled ORDER BY extension.package_key
  `)
  return rows
}

/** The icon stored with an installed release, when it was drawn from the file with this digest. */
export async function storedExtensionIcon(db: Pool, repository: string, digest: string) {
  const { rows: [row] } = await db.query<{ icon: Buffer }>(`
    SELECT release.icon FROM haku_v1.extension_releases AS release JOIN haku_v1.extensions AS extension ON extension.id = release.extension_id
    WHERE extension.repository = $1 AND release.manifest #>> '{iconFile,sha256}' = $2 AND release.icon IS NOT NULL LIMIT 1
  `, [repository, digest])
  return row?.icon
}

async function widgetReferences(db: PoolClient, id: string, version: string | null) {
  return (await db.query<WidgetReference>(`
    SELECT definition_id AS "definitionId", widget_version_id AS "versionId" FROM haku_v1.extension_release_widgets
    WHERE extension_id = $1 AND release_version = $2 ORDER BY definition_id
  `, [id, version])).rows
}

async function widgetPackages(db: PoolClient, id: string, version: string | null) {
  return (await db.query<{ package: WidgetManifest }>(`
    SELECT version.artifact AS package FROM haku_v1.extension_release_widgets AS release
    JOIN haku_v1.widget_versions AS version ON version.definition_id = release.definition_id AND version.id = release.widget_version_id
    WHERE release.extension_id = $1 AND release.release_version = $2 ORDER BY release.definition_id
  `, [id, version])).rows.map(row => row.package)
}

async function lockExtensionWidgets(db: PoolClient, id: string) {
  await db.query('SELECT id FROM haku_v1.widget_definitions WHERE extension_id = $1 ORDER BY id FOR UPDATE', [id])
}

async function connections(db: PoolClient, id: string) {
  return (await db.query<{ id: string; name: string; kind: string }>(`
    SELECT id, name, kind FROM haku_v1.integrations WHERE extension_id = $1 AND retired_at IS NULL ORDER BY id
  `, [id])).rows
}

export async function extensionImpact(db: PoolClient, extension: Installed) {
  const attached = await connections(db, extension.id)
  const widgets = await widgetReferences(db, extension.id, extension.activeVersion)
  const used = await Promise.all(widgets.map(widget => widgetUsage(db, widget.definitionId)))
  const { rows } = await db.query<{ id: string }>(`
    SELECT display.id FROM haku_v1.display_revision_bindings AS binding
    JOIN haku_v1.resources AS resource ON resource.id = binding.resource_id
    JOIN haku_v1.displays AS display ON display.id = binding.display_id AND display.active_revision_id = binding.revision_id
    WHERE resource.integration_id = ANY($1::uuid[]) AND NOT display.archived
    UNION ${displaysShowingPhotosSql('$1::uuid[]')} ORDER BY id LIMIT 500
  `, [attached.map(connection => connection.id)])
  return { connections: attached.map(({ id, name }) => ({ id, name })), displayIds: [...new Set([...used.flat(), ...rows.map(row => row.id)])].sort().slice(0, 500) }
}

/**
 * Whether moving between two releases changes what runs or what it reports: the runtime module, its declaration, or
 * the capabilities. Displays can't be held on the old code, so such a switch must suit every published display (HAK-512).
 */
async function executableChange(db: PoolClient, id: string, from: string | null, to: string | null) {
  if (!from || !to) return false
  const { rows: [row] } = await db.query<{ changed: boolean }>(`
    SELECT (a.runtime_module IS DISTINCT FROM b.runtime_module OR a.manifest -> 'runtime' IS DISTINCT FROM b.manifest -> 'runtime'
      OR a.capabilities::jsonb IS DISTINCT FROM b.capabilities::jsonb) AS changed
    FROM haku_v1.extension_releases AS a JOIN haku_v1.extension_releases AS b ON b.extension_id = a.extension_id
    WHERE a.extension_id = $1 AND a.version = $2 AND b.version = $3
  `, [id, from, to])
  return row?.changed ?? false
}

/**
 * Whether a connection must start again to run another release: its code, or anything it read when it started, differs.
 * A build that only changes widgets leaves it running, so trying layouts doesn't ask the service for everything again.
 */
async function connectionChange(db: PoolClient, id: string, from: string | null, to: string | null) {
  if (await executableChange(db, id, from, to)) return true
  const { rows: [row] } = await db.query<{ changed: boolean }>(`
    SELECT a.manifest -> 'connection' IS DISTINCT FROM b.manifest -> 'connection' AS changed
    FROM haku_v1.extension_releases AS a JOIN haku_v1.extension_releases AS b ON b.extension_id = a.extension_id
    WHERE a.extension_id = $1 AND a.version = $2 AND b.version = $3
  `, [id, from, to])
  return row?.changed ?? true
}

/**
 * Module storage across an update (HAK-513). Going forward, each runtime connection's store is copied as it stands;
 * going back to the release it was copied from, the copy comes back, unless both releases declare the same
 * `runtime.storageVersion`, which says the newer data still suits the older code. Runs before connections restart.
 * Test builds (HAK-600) share one copy, taken when the first replaces a published version. It always comes back, as
 * what a test build stored is never trusted, and it stays when a newer published version takes over, for its rollback.
 */
async function carryModuleStores(db: PoolClient, integrationIds: string[], from: string | null, to: string | null, rollback: boolean, id: string) {
  if (!integrationIds.length || !from || !to) return
  const tested = isBuild(from)
  if (!rollback) {
    if (tested) return
    await db.query('DELETE FROM haku_v1.runtime_module_store_snapshots WHERE integration_id = ANY($1::uuid[])', [integrationIds])
    await db.query(`
      INSERT INTO haku_v1.runtime_module_store_snapshots (integration_id, from_version, key, envelope, bytes)
      SELECT integration_id, $2, key, envelope, bytes FROM haku_v1.runtime_module_store WHERE integration_id = ANY($1::uuid[])
    `, [integrationIds, from])
    return
  }
  const { rows: [versions] } = await db.query<{ before: number | null; after: number | null }>(`
    SELECT (a.manifest -> 'runtime' ->> 'storageVersion')::int AS before, (b.manifest -> 'runtime' ->> 'storageVersion')::int AS after
    FROM haku_v1.extension_releases AS a JOIN haku_v1.extension_releases AS b ON b.extension_id = a.extension_id
    WHERE a.extension_id = $1 AND a.version = $2 AND b.version = $3
  `, [id, from, to])
  const sameFormat = !tested && versions?.before != null && versions.before === versions.after
  // Only connections whose copy was taken from the release being restored; a connection added since keeps its data.
  // One that had stored nothing yet has no copy to find, but the saved grants say it was there.
  const { rows } = tested ? { rows: [...(await connectionsBeforeTestBuilds(db, integrationIds)).keys()].map(integrationId => ({ integrationId })) }
    : await db.query<{ integrationId: string }>(`
    SELECT DISTINCT integration_id AS "integrationId" FROM haku_v1.runtime_module_store_snapshots
    WHERE integration_id = ANY($1::uuid[]) AND from_version = $2
  `, [integrationIds, to])
  const restored = rows.map(row => row.integrationId)
  if (!sameFormat && restored.length) {
    await db.query('DELETE FROM haku_v1.runtime_module_store WHERE integration_id = ANY($1::uuid[])', [restored])
    await db.query(`
      INSERT INTO haku_v1.runtime_module_store (integration_id, key, envelope, bytes)
      SELECT integration_id, key, envelope, bytes FROM haku_v1.runtime_module_store_snapshots WHERE integration_id = ANY($1::uuid[])
    `, [restored])
  }
  await db.query('DELETE FROM haku_v1.runtime_module_store_snapshots WHERE integration_id = ANY($1::uuid[])', [integrationIds])
}

const capabilityFamily = (name: string) => name.replace(/\.v[0-9]+$/, '')

/**
 * A release may move a capability to its next version, such as from `.v1` to `.v2`. The extension's resources offer the
 * version that release defines at once, instead of when their connection has started again, so a widget keeps the
 * device picked for it (HAK-659). What the connection then lists replaces this.
 */
async function moveResourceCapabilities(db: PoolClient, id: string, capabilities: V2CapabilityDefinition[]) {
  if (!capabilities.length) return
  const { rows } = await db.query<{ id: string; capabilities: string[] }>(`
    SELECT resource.id, resource.capabilities FROM haku_v1.resources AS resource
    JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id
    WHERE integration.extension_id = $1 AND integration.retired_at IS NULL AND resource.retired_at IS NULL ORDER BY resource.id
  `, [id])
  const defined = new Set(capabilities.map(({ name }) => name))
  const moved = rows.flatMap(resource => {
    const families = new Set(resource.capabilities.map(capabilityFamily))
    const offered = [...defined].filter(name => families.has(capabilityFamily(name)))
    if (offered.every(name => resource.capabilities.includes(name))) return []
    const replaced = new Set(offered.map(capabilityFamily))
    return [{ id: resource.id, capabilities: [...resource.capabilities.filter(name => !replaced.has(capabilityFamily(name))), ...offered].slice(0, 16) }]
  })
  if (!moved.length) return
  // In the order a publish takes them: Spaces, then connections.
  await lockSpaces(db)
  await db.query('SELECT id FROM haku_v1.integrations WHERE extension_id = $1 AND retired_at IS NULL ORDER BY id FOR UPDATE', [id])
  await db.query(`
    UPDATE haku_v1.resources AS resource SET capabilities = ARRAY(SELECT jsonb_array_elements_text(item.capabilities))
    FROM jsonb_to_recordset($1::jsonb) AS item(id uuid, capabilities jsonb) WHERE resource.id = item.id
  `, [JSON.stringify(moved)])
}

type Activation = {
  /** False when the switch must suit every display, as one can't stay on code that no longer runs. */
  holdDisplays?: boolean
  approved?: boolean
  /** The Owner agreed to lose the widgets and photos this release can't show (HAK-659). */
  allowRemoval?: boolean
}

async function activateRelease(
  db: PoolClient, extension: Installed, next: string | null, previous: string | null, { holdDisplays = true, approved = false, allowRemoval = false }: Activation = {},
) {
  const id = extension.id
  const release = await getExtensionRelease(db, id, next)
  const wasTest = runsTestBuild(extension)
  const isTest = Boolean(release?.testFile)
  const attached = await connections(db, id)
  if (attached.length && !next) throw conflict('EXTENSION_IN_USE')
  const before = await widgetReferences(db, id, extension.activeVersion)
  const after = await widgetReferences(db, id, next)
  const rollback = await widgetReferences(db, id, previous)
  const index = (widgets: WidgetReference[]) => new Map(widgets.map(widget => [widget.definitionId, widget.versionId]))
  const installed = Object.keys(await readCapabilityRegistry(db))
  // Switch releases first, so republished displays and the checks below see the new release's capabilities.
  await db.query(`
    UPDATE haku_v1.extensions SET active_version = $2, previous_version = $3, updated_at = statement_timestamp() WHERE id = $1
  `, [id, next, previous])
  const registry = await readCapabilityRegistry(db)
  checkWidgetCapabilities(await widgetPackages(db, id, next), registry)
  await moveResourceCapabilities(db, id, release?.capabilities ?? [])
  const mustSuit = !holdDisplays && (isTest || await executableChange(db, id, extension.activeVersion, next))
  // A display that can stay on the old widgets does, so widgets only go when it can't.
  const removal = allowRemoval && (mustSuit || before.some(widget => !after.some(item => item.definitionId === widget.definitionId)))
  const { affectedDisplayIds, heldDisplayIds, tooLargeDisplayIds, losses } = await activateExtensionWidgets(db, id, index(before), index(after), index(rollback),
    wasTest || isTest ? { toTest: isTest } : undefined, { removal, catchUp: mustSuit })
  // A display held on old widgets would read new code's reports: such an update waits until every display can take it.
  // A test build's widgets aren't kept once it is replaced, so no display may stay behind either (HAK-600).
  if (heldDisplayIds.length && mustSuit) {
    if (tooLargeDisplayIds.length) throw new V1Problem(409, 'EXTENSION_DISPLAY_TOO_LARGE', 'Conflict', undefined, { affectedDisplayIds: tooLargeDisplayIds })
    throw new V1Problem(409, 'EXTENSION_UPDATE_BLOCKED', 'Conflict', undefined, { affectedDisplayIds: heldDisplayIds })
  }
  // Photos a display shows come live from the new code, so it must still offer them (HAK-543). A rollback goes ahead.
  const losing = holdDisplays ? [] : await displaysLosingPhotos(db, attached.map(connection => connection.id), release?.manifest)
  if (losing.length && !allowRemoval) throw new V1Problem(409, 'EXTENSION_UPDATE_BLOCKED', 'Conflict', undefined, { affectedDisplayIds: losing })
  await requireCapabilitiesUnused(db, installed.filter(name => !Object.hasOwn(registry, name)))
  const changed = changedCapabilities((await getExtensionRelease(db, id, extension.activeVersion))?.capabilities ?? [], release?.capabilities ?? [])
  await requireReadableCapabilities(db, id, changed)

  const runtimeIds = attached.filter(connection => connection.kind === 'extension').map(connection => connection.id)
  const back = next === extension.previousVersion
  await carryModuleStores(db, runtimeIds, extension.activeVersion, next, back, id)
  if (isTest && !wasTest) await savePublishedGrants(db, runtimeIds)
  if (wasTest && !isTest) {
    // A secret entered for a test build goes only where that said, unless the version before it had it already.
    if (!back) refuseRedefinedSecrets(await readGrants(db, runtimeIds), release?.manifest.runtime)
    const published = await getExtensionRelease(db, id, extension.previousVersion)
    await restorePublishedGrants(db, runtimeIds, extension.repository, published && { version: published.version, runtime: published.manifest.runtime })
  }
  // Each connection's code may do only what the Owner approved for it (HAK-511).
  if (next) await applyGrants(db, runtimeIds, extension.repository, next, release?.manifest.runtime, approved)
  // Between test builds only: any other switch also changes what the connection may do, or the data it starts with.
  const restart = !(wasTest && isTest) || await connectionChange(db, id, extension.activeVersion, next)
  if (wasTest && !isTest) await forgetKeptValues(db, id)
  if (wasTest && next !== extension.activeVersion) {
    const stale = [id, extension.activeVersion]
    await db.query('DELETE FROM haku_v1.extension_release_widgets WHERE extension_id = $1 AND release_version = $2', stale)
    await db.query('DELETE FROM haku_v1.extension_releases WHERE extension_id = $1 AND version = $2', stale)
    await dropTestCapabilities(db, id, release?.capabilities ?? [])
  }
  if (attached.length && restart) {
    // Fence old reports in the transaction. Workers restart only after commit.
    await db.query(`
      UPDATE haku_v1.integrations
      SET connection_generation = NULL, catalog_sequence = 0, status = 'connecting'
      WHERE extension_id = $1 AND enabled AND retired_at IS NULL
    `, [id])
  }
  return {
    extension: { ...extension, activeVersion: next, previousVersion: previous },
    release, affectedDisplayIds, heldDisplayIds, losses, photoDisplayIds: losing, forgetReports: changed.length > 0, integrationIds: restart ? attached.map(connection => connection.id) : [],
  }
}

async function knownOrStageRelease(db: PoolClient, extension: Installed, staged: StagedExtension) {
  const { id } = extension
  const { version } = staged.manifest
  const prior = await getExtensionRelease(db, id, version)
  if (prior) {
    if (prior.manifestDigest !== staged.manifestDigest || prior.commit !== staged.commit) throw conflict('EXTENSION_RELEASE_CHANGED')
    if (version !== extension.previousVersion && version !== extension.activeVersion) throw conflict('EXTENSION_OUTSIDE_ROLLBACK_WINDOW')
    return
  }
  await stageRelease(db, id, version, staged, staged.commit)
}

async function stageRelease(db: PoolClient, id: string, version: string, staged: ExtensionRelease, commit: string | null, { testFile = null, testComputer = null, bundled = false }: { testFile?: string | null; testComputer?: string | null; bundled?: boolean } = {}) {
  const test = testFile !== null
  await registerCapabilities(db, id, staged.capabilities, test)
  await db.query(`
    INSERT INTO haku_v1.extension_releases (extension_id, version, commit_sha, manifest_digest, manifest, capabilities, runtime_module, icon, test_file, uploaded_at, test_computer, icons)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, CASE WHEN $9::text IS NULL THEN NULL ELSE statement_timestamp() END, $10, $11)
  `, [id, version, commit, staged.manifestDigest, staged.manifest, JSON.stringify(staged.capabilities), staged.runtimeModule ?? null, staged.icon ?? null, testFile, testComputer,
    staged.icons ? JSON.stringify(staged.icons) : null])
  for (const [name, { file, dark }] of Object.entries(staged.images)) {
    const variants: [DrawnImage, boolean][] = [[file, false], ...(dark ? [[dark, true] as [DrawnImage, boolean]] : [])]
    for (const [image, isDark] of variants) {
      await db.query(`
        INSERT INTO haku_v1.extension_release_images (extension_id, release_version, name, dark, digest, width, height, webp)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      `, [id, version, name, isDark, image.digest, image.width, image.height, image.webp])
    }
  }
  // A complication is stored beside widgets, as Haku's own are.
  const packages = [...staged.widgets, ...staged.complications as unknown as WidgetManifest[]]
  for (const widget of packages.sort((a, b) => a.key.localeCompare(b.key))) {
    const stored = await stageWidgetVersion(db, widget, id, bundled, test)
    await db.query(`
      INSERT INTO haku_v1.extension_release_widgets (extension_id, release_version, definition_id, widget_version_id)
      VALUES ($1, $2, $3, $4)
    `, [id, version, stored.definitionId, stored.id])
  }
}

async function extensionByKey(db: PoolClient, key: string) {
  return (await db.query<Installed>(`SELECT ${extensionFields} FROM haku_v1.extensions WHERE package_key = $1`, [key])).rows[0]
}

async function requireInstallRoom(db: PoolClient) {
  const { rows: [{ count }] } = await db.query<{ count: number }>('SELECT count(*)::int AS count FROM haku_v1.extensions WHERE active_version IS NOT NULL AND NOT bundled')
  if (count >= 32) throw conflict('EXTENSION_INSTALL_LIMIT')
}

/** Ties an extension known from before, or only from test builds, to where it is installed from now. */
async function claimExtension(db: PoolClient, id: string, source: Pick<Source, 'repository' | 'githubId'>, origin: V1ExtensionOrigin) {
  return (await db.query<Installed>(`
    UPDATE haku_v1.extensions SET repository = $2, github_id = $3, origin = $4 WHERE id = $1 RETURNING ${extensionFields}
  `, [id, source.repository, source.githubId, origin])).rows[0]!
}

/**
 * Installs an unpublished build from a file, over whatever version of the extension is there (HAK-600). The Owner has
 * allowed what it asks for. Displays change right away; one that can't refuses the build.
 */
export async function installTestBuild(db: PoolClient, staged: ExtensionRelease, file: string, computer: string | null = null) {
  await lockExtensions(db)
  const { id: key, repository } = staged.manifest
  const existing = await extensionByKey(db, key)
  if (existing && existing.repository !== repository && (existing.githubId !== null || existing.activeVersion)) throw conflict('EXTENSION_SOURCE_CONFLICT')
  if (!existing?.activeVersion) await requireInstallRoom(db)
  if (existing && existing.repository !== repository) {
    await db.query('UPDATE haku_v1.extensions SET repository = $2 WHERE id = $1', [existing.id, repository])
    existing.repository = repository
  }
  const extension = existing ?? (await db.query<Installed>(`
    INSERT INTO haku_v1.extensions (package_key, repository, origin) VALUES ($1, $2, 'own') RETURNING ${extensionFields}
  `, [key, repository])).rows[0]!
  await lockExtensionWidgets(db, extension.id)
  const version = buildVersion(staged)
  if (extension.activeVersion === version) return {
    extension, release: await getExtensionRelease(db, extension.id, version), affectedDisplayIds: [], heldDisplayIds: [], losses: [], photoDisplayIds: [], forgetReports: false, integrationIds: [],
  }
  await stageRelease(db, extension.id, version, staged, null, { testFile: file, testComputer: computer })
  // The published version stays the one to go back to, however many test builds follow.
  const previous = runsTestBuild(extension) ? extension.previousVersion : extension.activeVersion ?? extension.previousVersion
  return activateRelease(db, extension, version, previous, { holdDisplays: false, approved: true })
}

export async function installExtension(db: PoolClient, staged: StagedExtension, origin: V1ExtensionOrigin, sourceId?: string) {
  await lockExtensions(db)
  if (sourceId) {
    const sources = await listExtensionSources(db)
    if (!sources.some(source => source.id === sourceId && source.repository === staged.source.repository && source.githubId === staged.source.githubId)) {
      throw conflict('EXTENSION_SOURCE_CHANGED')
    }
  }
  const key = staged.manifest.id
  const existing = await extensionByKey(db, key)
  if (existing?.activeVersion && existing.repository === staged.source.repository) throw conflict('EXTENSION_ALREADY_INSTALLED')
  // An id only test builds have used, all removed since, isn't anyone's yet.
  const unclaimed = existing && existing.githubId === null && !existing.activeVersion
  if (existing && !unclaimed && (existing.githubId !== staged.source.githubId || existing.repository !== staged.source.repository)) {
    throw conflict('EXTENSION_SOURCE_CONFLICT')
  }
  await requireInstallRoom(db)
  const extension = (existing && await claimExtension(db, existing.id, staged.source, origin)) ?? (await db.query<Installed>(`
    INSERT INTO haku_v1.extensions (package_key, repository, github_id, origin) VALUES ($1, $2, $3, $4) RETURNING ${extensionFields}
  `, [key, staged.source.repository, staged.source.githubId, origin])).rows[0]
  await lockExtensionWidgets(db, extension.id)
  await knownOrStageRelease(db, extension, staged)
  const version = staged.manifest.version
  return activateRelease(db, extension, version, version === extension.previousVersion ? null : extension.previousVersion, { approved: true })
}

/**
 * `expectedVersion` is the stored one, which tells a test build from a published version of the same number.
 * `origin` says where an extension comes from that is only now tied to its GitHub repository (HAK-600).
 * `approved` when the Owner allowed this release's permissions; an automatic update has only what they approved before.
 * `allowRemoval` when the Owner saw which widgets it removes; without it, a display that can't take the release refuses it.
 */
export async function updateExtension(
  db: PoolClient, id: string, expectedVersion: string, staged: StagedExtension, { approved = false, origin = 'own', allowRemoval = false }: { approved?: boolean; origin?: V1ExtensionOrigin; allowRemoval?: boolean } = {},
) {
  await lockExtensions(db)
  let extension = await getInstalledExtension(db, id)
  if (extension.activeVersion !== expectedVersion) throw conflict('EXTENSION_VERSION_CHANGED')
  if (extension.githubId !== null && extension.githubId !== staged.source.githubId || extension.repository !== staged.source.repository || extension.packageKey !== staged.manifest.id) {
    throw conflict('EXTENSION_SOURCE_CONFLICT')
  }
  if (extension.githubId === null) extension = await claimExtension(db, id, staged.source, origin)
  await lockExtensionWidgets(db, id)
  await knownOrStageRelease(db, extension, staged)
  const next = staged.manifest.version
  if (next === expectedVersion) return {
    extension, release: await getExtensionRelease(db, id, next), affectedDisplayIds: [], heldDisplayIds: [], losses: [], photoDisplayIds: [], forgetReports: false, integrationIds: [],
  }
  // Rollback still holds displays: it restores code that ran before, and must work when an update went wrong.
  const previous = !runsTestBuild(extension) ? expectedVersion : next === extension.previousVersion ? null : extension.previousVersion
  return activateRelease(db, extension, next, previous, { holdDisplays: false, approved, allowRemoval })
}

export async function rollbackExtension(db: PoolClient, id: string, expectedVersion: string) {
  await lockExtensions(db)
  const extension = await getInstalledExtension(db, id)
  if (extension.activeVersion !== expectedVersion) throw conflict('EXTENSION_VERSION_CHANGED')
  if (!extension.previousVersion) throw conflict('EXTENSION_NO_ROLLBACK')
  await lockExtensionWidgets(db, id)
  return activateRelease(db, extension, extension.previousVersion, runsTestBuild(extension) ? null : expectedVersion)
}

/** What an update would take off displays, found by making it. The caller undoes it. */
export async function updateLosses(db: PoolClient, id: string, expectedVersion: string, staged: StagedExtension): Promise<V1ExtensionUpdateImpact> {
  const removedIcons = await iconsLeaving(db, id, expectedVersion, staged)
  const { losses, photoDisplayIds } = await updateExtension(db, id, expectedVersion, staged, { approved: true, allowRemoval: true })
  const iconUses = await displaysShowingIcons(db, removedIcons)
  const { rows } = await db.query<{ id: string; name: string }>('SELECT id, name FROM haku_v1.displays WHERE id = ANY($1::uuid[]) ORDER BY name, id',
    [[...losses.map(loss => loss.id), ...photoDisplayIds, ...iconUses.keys()]])
  return { displays: rows.map(display => {
    const { widgets = [], complications = [] } = losses.find(loss => loss.id === display.id) ?? {}
    return { ...display, widgets, complications, photos: photoDisplayIds.includes(display.id), icons: iconUses.get(display.id) ?? [] }
  }) }
}

/** The icons, by full name and label, that the installed release draws and the staged one doesn't (doc 34). */
async function iconsLeaving(db: PoolClient, id: string, version: string, staged: StagedExtension) {
  const { rows: [row] } = await db.query<{ key: string; icons: Record<string, { label: string }> | null }>(`
    SELECT extension.package_key AS key, release.icons FROM haku_v1.extensions AS extension
    JOIN haku_v1.extension_releases AS release ON release.extension_id = extension.id AND release.version = $2 WHERE extension.id = $1
  `, [id, version])
  return new Map(Object.entries(row?.icons ?? {}).filter(([name]) => !Object.hasOwn(staged.icons ?? {}, name)).map(([name, icon]) => [`${row!.key}:${name}`, icon.label]))
}

/** The displays whose published pages or draft name one of these icons, with the labels of those they name. */
async function displaysShowingIcons(db: PoolClient, icons: ReadonlyMap<string, string>) {
  const uses = new Map<string, string[]>()
  if (!icons.size) return uses
  const { rows } = await db.query<{ id: string; published: unknown; draft: unknown }>(`
    SELECT display.id, revision.document AS published, draft.document AS draft FROM haku_v1.displays AS display
    LEFT JOIN haku_v1.display_revisions AS revision ON revision.display_id = display.id AND revision.id = display.active_revision_id
    LEFT JOIN haku_v1.display_drafts AS draft ON draft.display_id = display.id
    WHERE NOT display.archived AND (revision.document::text LIKE ANY($1) OR draft.document::text LIKE ANY($1))
  `, [[...icons.keys()].map(name => `%"${name}"%`)])
  for (const row of rows) {
    const named = usedIconNames([row.published, row.draft])
    const labels = [...icons].filter(([name]) => named.has(name)).map(([, label]) => label)
    if (labels.length) uses.set(row.id, labels)
  }
  return uses
}

/** What removing an extension would take with it, for the Owner to confirm. */
export async function extensionRemoval(db: PoolClient, id: string): Promise<V1ExtensionRemoval> {
  const extension = await getInstalledExtension(db, id)
  const attached = await connections(db, id)
  const plans = await planRemoval(db, extension.id, attached.map(connection => connection.id))
  return {
    connections: attached.map(({ id, name }) => ({ id, name })),
    displays: displayLosses(plans),
  }
}

/**
 * Removes an extension with everything that uses it (HAK-643): its widgets leave every published display and draft, and
 * its connections are retired. All or nothing. Returns what changed, to tell displays and end the connections' sessions.
 */
export async function removeExtension(db: PoolClient, id: string, audit: AuditActor) {
  await lockExtensions(db)
  const extension = await getInstalledExtension(db, id)
  await lockExtensionWidgets(db, id)
  const integrationIds = (await connections(db, id)).map(connection => connection.id)
  const displayIds = await clearFromDisplays(db, id, integrationIds, audit)
  for (const integrationId of integrationIds) {
    await retireIntegration(db, integrationId)
    await recordAudit(db, audit, 'integration.retire', [integrationId])
  }
  // A widget that follows the household moves on to the next calendar, weather source or player.
  if (integrationIds.length) refreshHouseholdFollowersLater(db)
  await activateRelease(db, extension, null, runsTestBuild(extension) ? extension.previousVersion : extension.activeVersion)
  return { displayIds, integrationIds }
}

/**
 * Makes a bundled extension's build the active release. Each build is stored under its version and digest, so an edited
 * module takes effect without a new version, and an older Haku image brings its own build back. Its widgets carry their
 * digest too, as built-in widgets do, so a changed one is always a new version (HAK-668). Choosing the Haku version is
 * the Owner's approval of what its extensions may do.
 */
export async function activateBundledRelease(db: PoolClient, release: ExtensionRelease) {
  const built = <P extends { release: string }>(item: P): P => ({ ...item, release: `${item.release}-${widgetPackageDigest(item).slice(0, 12)}` })
  const staged = { ...release, widgets: release.widgets.map(built), complications: release.complications.map(built) }
  await lockExtensions(db)
  const key = staged.manifest.id
  const version = buildVersion(staged)
  const { rows: [existing] } = await db.query<Installed>(`SELECT ${extensionFields} FROM haku_v1.extensions WHERE package_key = $1`, [key])
  if (existing?.activeVersion === version) return
  const extension = existing ?? (await db.query<Installed>(`
    INSERT INTO haku_v1.extensions (package_key, repository, origin, bundled) VALUES ($1, $2, 'official', true) RETURNING ${extensionFields}
  `, [key, hakuRepository])).rows[0]!
  await lockExtensionWidgets(db, extension.id)
  if (!await getExtensionRelease(db, extension.id, version)) await stageRelease(db, extension.id, version, staged, null, { bundled: true })
  await activateRelease(db, extension, version, extension.activeVersion, { approved: true })
}
