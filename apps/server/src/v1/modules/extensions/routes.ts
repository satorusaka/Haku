import { extensionDigestSchema, extensionRepositorySchema, extensionVersionSchema, runtimeWidening, v1ExtensionRuntimeSchema } from '@haku/contracts'
import type { V1RuntimeWidening } from '@haku/contracts'
import type { FastifyInstance } from 'fastify'
import type { Pool, PoolClient } from 'pg'
import { z } from 'zod'
import { inV1Transaction } from '../../database.ts'
import { validate } from '../../http.ts'
import { V1Problem } from '../../problem.ts'
import { requireOwner } from '../identity/http.ts'
import { jsonConnectionInput } from '../integrations/json-connector.ts'
import type { createIntegrationLifecycle } from '../integrations/lifecycle.ts'
import { readIntegrationConfiguration } from '../integrations/lifecycle-store.ts'
import { auditedChange, humanAudit, recordAudit } from '../operations/audit.ts'
import type { RuntimeChanges } from '../runtime/changes.ts'
import { createGitHubExtensions, parseRepositoryUrl } from './github.ts'
import type { GitHubReader, StagedExtension } from './github.ts'
import {
  addExtensionSource, extensionImpact, getExtension, getExtensionRelease, installExtension, listExtensionSources,
  listInstalledExtensions, removeExtension, removeExtensionSource, rollbackExtension, updateExtension,
} from './store.ts'

const base = '/api/v1/extensions'
const id = z.uuid().toLowerCase()
const packageParams = z.strictObject({ packageId: id })
const connectionParams = packageParams.extend({ integrationId: id })
const sourceParams = z.strictObject({ sourceId: id })
const sourceRequest = z.strictObject({ url: z.string().max(160) })
const versionQuery = z.strictObject({ version: extensionVersionSchema.optional() })
const repositoryQuery = z.strictObject({ repository: extensionRepositorySchema })
const releaseQuery = versionQuery.extend(repositoryQuery.shape)
const approval = z.strictObject({
  version: extensionVersionSchema, manifestDigest: extensionDigestSchema,
  commit: z.string().regex(/^[a-f0-9]{40}$/), githubId: z.string().regex(/^[1-9][0-9]{0,15}$/),
  /** The Owner allows the release's runtime module and its permissions (ADR-041). Required when the release has one. */
  allowRuntime: z.literal(true).optional(),
})
const installRequest = approval.extend({ repository: extensionRepositorySchema })
const expected = z.strictObject({ expectedVersion: extensionVersionSchema })
const updateRequest = approval.extend(expected.shape)

export type ExtensionOptions = { curatedRepository?: string; githubRead?: GitHubReader }

function presentRelease(staged: StagedExtension, curated: boolean, codeNoticeSeen: boolean, widening: V1RuntimeWidening[]) {
  const { manifest, manifestDigest, commit, source, widgets, connector } = staged
  return {
    manifest, manifestDigest, commit, version: manifest.version, githubId: source.githubId, repository: source.repository, curated,
    codeNoticeSeen, runtimeWidening: widening,
    widgets: widgets.map(widget => ({ key: widget.key, title: widget.title, release: widget.release, package: widget })),
    hasConnector: Boolean(connector), connector: connector ?? null,
  }
}

export function registerExtensionRoutes(
  app: FastifyInstance, pool: Pool, changes: RuntimeChanges, options: ExtensionOptions = {},
  integrations?: ReturnType<typeof createIntegrationLifecycle>,
) {
  const github = createGitHubExtensions(options.curatedRepository, options.githubRead)
  const conflict = () => new V1Problem(409, 'EXTENSION_SOURCE_CHANGED', 'Conflict')
  function connectorService() {
    if (!integrations) throw new V1Problem(503, 'UNAVAILABLE', 'Service Unavailable')
    return integrations
  }

  async function sourceFor(repository: string) {
    const custom = (await listExtensionSources(pool)).find(source => source.repository === repository)
    if (custom) return { ...custom, curated: false as const }
    const catalog = await github.browse()
    if (catalog.curatedStatus === 'unavailable') throw new V1Problem(503, 'EXTENSION_CATALOG_UNAVAILABLE', 'Service Unavailable')
    const entry = catalog.items.find(item => item.repository === repository)
    if (!entry) throw new V1Problem(404, 'EXTENSION_SOURCE_NOT_REGISTERED', 'Not Found')
    return { ...entry, curated: true as const }
  }

  /**
   * The Owner allows a runtime module once, on install, and again only when an update widens what it may do (ADR-041,
   * HAK-213). An update that keeps or narrows its permissions applies without asking; until it's allowed, the
   * installed release keeps running.
   */
  function verifyApproval(staged: StagedExtension, input: z.infer<typeof approval>, widening: V1RuntimeWidening[]) {
    if (input.githubId !== staged.source.githubId) throw conflict()
    if (input.commit !== staged.commit) throw new V1Problem(409, 'EXTENSION_RELEASE_CHANGED', 'Conflict')
    if (widening.length && !input.allowRuntime) throw new V1Problem(422, 'RUNTIME_CONSENT_REQUIRED', 'Unprocessable Content')
  }
  const labelsOf = (manifest: StagedExtension['manifest']) =>
    Object.fromEntries((manifest.adapter?.settings ?? []).map(setting => [setting.key, setting.label]))
  /** What the staged release's code may do beyond the installed release's, or all of it for a new install. */
  async function wideningFor(staged: StagedExtension, installed?: { id: string; activeVersion: string | null }) {
    const current = installed ? await getExtensionRelease(pool, installed.id, installed.activeVersion) : undefined
    // A stored manifest is read back as JSON, so fill its defaults before comparing.
    const before = current?.manifest.runtime ? v1ExtensionRuntimeSchema.parse(current.manifest.runtime) : undefined
    return runtimeWidening(before, staged.manifest.runtime, labelsOf(staged.manifest))
  }

  /** Whether the Owner has seen the one-time notice about extensions that run code (HAK-203). */
  async function codeNoticeSeen() {
    const { rows: [row] } = await pool.query<{ seen: boolean }>(
      'SELECT extension_code_notice_at IS NOT NULL AS seen FROM haku_v1.household_settings WHERE singleton')
    return row?.seen ?? false
  }

  /** Allowing a runtime module also records that the Owner saw the notice. */
  async function recordCodeNotice(db: PoolClient, staged: StagedExtension) {
    if (staged.manifest.runtime) {
      await db.query('UPDATE haku_v1.household_settings SET extension_code_notice_at = statement_timestamp() WHERE singleton AND extension_code_notice_at IS NULL')
    }
  }

  function notify(result: Awaited<ReturnType<typeof updateExtension>>) {
    for (const id of result.affectedDisplayIds) changes.emit('display', id)
    integrations?.refreshExtension(result.integrationIds)
    return result
  }

  app.get(base + '/sources', async request => {
    await requireOwner(pool, request)
    return { items: await listExtensionSources(pool) }
  })

  app.post(base + '/sources', { bodyLimit: 4096 }, async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { url } = validate(sourceRequest, request.body)
    const verified = await github.lookupRepository(parseRepositoryUrl(url))
    const source = await inV1Transaction(pool, async db => {
      const added = await addExtensionSource(db, verified)
      await recordAudit(db, humanAudit(owner, request.id), 'extension.source.add', [added.id])
      return added
    })
    return reply.code(201).send(source)
  })

  app.delete(base + '/sources/:sourceId', async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { sourceId } = validate(sourceParams, request.params)
    await auditedChange(pool, humanAudit(owner, request.id), 'extension.source.remove', [sourceId], db => removeExtensionSource(db, sourceId))
    return reply.code(204).send()
  })

  app.get(base + '/catalog', async request => {
    await requireOwner(pool, request)
    const [catalog, sources] = await Promise.all([github.browse(), listExtensionSources(pool)])
    return {
      curatedStatus: catalog.curatedStatus,
      items: [...catalog.items.filter(item => !sources.some(source => source.repository === item.repository)).map(item => ({ ...item, curated: true })),
        ...sources.map(source => ({ repository: source.repository, curated: false, title: source.repository, version: null }))],
    }
  })

  app.get(base + '/catalog/release', async request => {
    await requireOwner(pool, request)
    const { repository, version } = validate(releaseQuery, request.query)
    const source = await sourceFor(repository)
    const resolvedVersion = version ?? (source.curated ? source.version : await github.latestVersion(repository))
    const staged = await github.stage(repository, resolvedVersion)
    if (!source.curated && source.githubId !== staged.source.githubId) throw conflict()
    return presentRelease(staged, source.curated, await codeNoticeSeen(), await wideningFor(staged))
  })

  app.get(base + '/releases', async request => {
    await requireOwner(pool, request)
    const { repository } = validate(repositoryQuery, request.query)
    // An installed extension keeps its releases listed after it leaves the catalog or its source is removed.
    if (!(await listInstalledExtensions(pool)).some(item => item.repository === repository)) await sourceFor(repository)
    const items = await github.releases(repository)
    return { items, latestCompatible: items.find(item => !item.prerelease && item.compatibility === 'compatible')?.version ?? null }
  })

  app.get(base + '/installed', async request => {
    await requireOwner(pool, request)
    return { items: await listInstalledExtensions(pool) }
  })

  app.post(base + '/installed', { bodyLimit: 4096 }, async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const input = validate(installRequest, request.body)
    const source = await sourceFor(input.repository)
    const staged = await github.stage(input.repository, input.version, input.manifestDigest)
    verifyApproval(staged, input, await wideningFor(staged))
    if (!source.curated && source.githubId !== staged.source.githubId) throw conflict()
    const result = await inV1Transaction(pool, async db => {
      await recordCodeNotice(db, staged)
      const installed = await installExtension(db, staged, source.curated ? undefined : source.id)
      await recordAudit(db, humanAudit(owner, request.id), 'extension.install', [installed.extension.id])
      return installed
    })
    return reply.code(201).send(notify(result))
  })

  app.get(base + '/installed/:packageId', async request => {
    await requireOwner(pool, request)
    const { packageId } = validate(packageParams, request.params)
    const extension = await getExtension(pool, packageId)
    const [release, rollback] = await Promise.all([
      getExtensionRelease(pool, packageId, extension.activeVersion),
      getExtensionRelease(pool, packageId, extension.previousVersion),
    ])
    return { extension, release, rollback: rollback ?? null }
  })

  app.get(base + '/installed/:packageId/release', async request => {
    await requireOwner(pool, request)
    const { packageId } = validate(packageParams, request.params)
    const { version } = validate(versionQuery, request.query)
    const extension = await getExtension(pool, packageId)
    const staged = await github.stage(extension.repository, version ?? await github.latestVersion(extension.repository))
    if (staged.source.githubId !== extension.githubId || staged.manifest.id !== extension.packageKey) throw conflict()
    return presentRelease(staged, extension.curated, await codeNoticeSeen(), await wideningFor(staged, extension))
  })

  app.put(base + '/installed/:packageId/release', { bodyLimit: 4096 }, async request => {
    const owner = await requireOwner(pool, request)
    const { packageId } = validate(packageParams, request.params)
    const input = validate(updateRequest, request.body)
    const extension = await getExtension(pool, packageId)
    if (extension.activeVersion !== input.expectedVersion) throw new V1Problem(409, 'EXTENSION_VERSION_CHANGED', 'Conflict')
    const staged = await github.stage(extension.repository, input.version, input.manifestDigest)
    verifyApproval(staged, input, await wideningFor(staged, extension))
    return notify(await auditedChange(pool, humanAudit(owner, request.id), 'extension.update', [packageId],
      async db => { await recordCodeNotice(db, staged); return updateExtension(db, packageId, input.expectedVersion, staged) }))
  })

  app.post(base + '/installed/:packageId/rollback', { bodyLimit: 4096 }, async request => {
    const owner = await requireOwner(pool, request)
    const { packageId } = validate(packageParams, request.params)
    const { expectedVersion } = validate(expected, request.body)
    return notify(await auditedChange(pool, humanAudit(owner, request.id), 'extension.rollback', [packageId],
      db => rollbackExtension(db, packageId, expectedVersion)))
  })

  app.get(base + '/installed/:packageId/impact', async request => {
    await requireOwner(pool, request)
    const { packageId } = validate(packageParams, request.params)
    return inV1Transaction(pool, async db => extensionImpact(db, await getExtension(db, packageId)))
  })

  app.delete(base + '/installed/:packageId', async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { packageId } = validate(packageParams, request.params)
    await auditedChange(pool, humanAudit(owner, request.id), 'extension.remove', [packageId], db => removeExtension(db, packageId))
    return reply.code(204).send()
  })

  app.post(base + '/installed/:packageId/connections/test', { bodyLimit: 8192 }, async request => {
    await requireOwner(pool, request)
    const { packageId } = validate(packageParams, request.params)
    return connectorService().testJson(packageId, validate(jsonConnectionInput, request.body))
  })

  app.post(base + '/installed/:packageId/connections', { bodyLimit: 8192 }, async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { packageId } = validate(packageParams, request.params)
    // A connection added without a name is named after what the connector reads.
    const input = validate(jsonConnectionInput.extend({ name: jsonConnectionInput.shape.name.optional() }), request.body)
    const result = await connectorService().configureJson(packageId, { ...input, name: input.name ?? '' }, humanAudit(owner, request.id))
    return reply.code(201).send(result)
  })

  app.get(base + '/installed/:packageId/connections/:integrationId', async request => {
    await requireOwner(pool, request)
    const { packageId, integrationId } = validate(connectionParams, request.params)
    const current = await readIntegrationConfiguration(pool, integrationId)
    if (current.extensionId !== packageId) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
    return { id: integrationId, name: current.name, endpoint: current.endpoint, allowPrivateEndpoint: current.allowPrivateEndpoint }
  })

  app.put(base + '/installed/:packageId/connections/:integrationId', { bodyLimit: 8192 }, async request => {
    const owner = await requireOwner(pool, request)
    const { packageId, integrationId } = validate(connectionParams, request.params)
    return connectorService().configureJson(packageId, validate(jsonConnectionInput, request.body), humanAudit(owner, request.id), integrationId)
  })
}
