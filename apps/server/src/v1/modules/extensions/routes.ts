import { extensionDigestSchema, iconDrawingOf, extensionLabelSchema, extensionRepositorySchema, extensionVersionSchema } from '@haku/contracts'
import type { V1ExtensionOrigin, V1RuntimeWidening } from '@haku/contracts'
import type { FastifyInstance } from 'fastify'
import type { Pool, PoolClient } from 'pg'
import { z } from 'zod'
import { inV1Transaction } from '../../database.ts'
import { validate } from '../../http.ts'
import { readExtensionIcons } from '../runtime/icons.ts'
import { V1Problem } from '../../problem.ts'
import { requireOwner, requireSession } from '../identity/http.ts'
import type { createIntegrationLifecycle } from '../integrations/lifecycle.ts'
import { auditedChange, humanAudit, recordAudit } from '../operations/audit.ts'
import type { RuntimeChanges } from '../runtime/changes.ts'
import { createGitHubAccount } from './github-account.ts'
import type { GitHubDeviceTransport } from './github-account.ts'
import { extensionFileMaxBytes, readExtensionFile } from '@haku/extension-host/extension-file'
import { createGitHubExtensions, parseRepositoryUrl, releaseProblem } from './github.ts'
import { databaseReadStore } from './github-reads.ts'
import { withDrawnIcon } from './icons.ts'
import { readExtensionImages } from '../runtime/extension-images.ts'
import type { ExtensionRelease } from './icons.ts'
import type { GitHubRawReader, GitHubReader, StagedExtension } from './github.ts'
import {
  addExtensionSource, adoptCommunityExtensions, communityState, authorVersion, extensionImpact, extensionRemoval, getInstalledExtension, getExtensionRelease, installExtension, installTestBuild,
  listExtensionSources, listInstalledExtensions, presentExtension, presentStoredRelease, removeExtension, removeExtensionSource,
  rollbackExtension, runsTestBuild, storedExtensionIcon, updateExtension, updateLosses,
} from './store.ts'
import { createExtensionUpdates } from './updates.ts'
import type { ExtensionUpdateOptions, ExtensionUpdates, UpdatePolicy } from './updates.ts'
import { registerExtensionComputers } from './computers.ts'
import { listUpdateStates, readUpdateState } from './update-state.ts'
import { immutable } from '../backgrounds/routes.ts'
import { noticeStudio } from '../studio/changes.ts'

const base = '/api/v1/extensions'
/** What a .haku file is sent as (HAK-600). */
const testBuildType = 'application/octet-stream'
const id = z.uuid().toLowerCase()
const packageParams = z.strictObject({ packageId: id })
const sourceParams = z.strictObject({ sourceId: id })
const sourceRequest = z.strictObject({ url: z.string().max(160) })
const versionQuery = z.strictObject({ version: extensionVersionSchema.optional() })
const requiredVersionQuery = z.strictObject({ version: extensionVersionSchema })
const repositoryQuery = z.strictObject({ repository: extensionRepositorySchema })
const refresh = z.enum(['true', 'false']).optional().transform(value => value === 'true')
const browseQuery = z.strictObject({ refresh })
const summaryQuery = repositoryQuery.extend({ refresh })
const releaseQuery = versionQuery.extend(repositoryQuery.shape)
const iconQuery = releaseQuery.extend({ version: extensionVersionSchema, digest: extensionDigestSchema })
const approval = z.strictObject({
  version: extensionVersionSchema, manifestDigest: extensionDigestSchema,
  commit: z.string().regex(/^[a-f0-9]{40}$/), githubId: z.string().regex(/^[1-9][0-9]{0,15}$/),
  /** The Owner allows the release's runtime module and its permissions (ADR-041). Required when the release has one. */
  allowRuntime: z.literal(true).optional(),
})
const installRequest = approval.extend({ repository: extensionRepositorySchema })
const expected = z.strictObject({ expectedVersion: extensionVersionSchema })
const updateRequest = approval.extend(expected.shape).extend({
  /** The Owner saw which widgets and photos the update takes off displays (HAK-659). */
  allowRemoval: z.literal(true).optional(),
})
const policy = z.enum(['automatic', 'notify'])
const householdPolicyRequest = z.strictObject({ policy })
const extensionPolicyRequest = z.strictObject({ policy: policy.nullable() })
const developerModeRequest = z.strictObject({ enabled: z.boolean() })
const communityRequest = z.strictObject({ enabled: z.boolean() })
const testBuildQuery = z.strictObject({
  file: extensionLabelSchema, manifestDigest: extensionDigestSchema, allowRuntime: z.literal('true').optional(),
})
const skipParams = z.strictObject({ packageId: id, version: extensionVersionSchema })

export type ExtensionOptions = {
  /** This server's version, which an extension's `haku` line is compared with (HAK-604). */
  serverVersion?: string
  officialRepository?: string; communityRepository?: string; githubRead?: GitHubReader; githubRaw?: GitHubRawReader
  /** The client id of the GitHub OAuth app Studio's "Connect GitHub" signs in with (HAK-375); without one it's off. */
  githubClientId?: string
  githubDevice?: GitHubDeviceTransport
  /** Automatic updates (HAK-393). The server passes intervalMs to run the background pass; tests drive it through onReady. */
  updates?: {
    intervalMs?: number; autoApply?: boolean; now?: () => number; onReady?: (updates: ExtensionUpdates) => void
    /** Tests only: reads a connection's counters instead of the integration lifecycle. */
    health?: ExtensionUpdateOptions['health']
  }
}

function presentPackages({ widgets, complications }: Pick<StagedExtension, 'widgets' | 'complications'>) {
  const present = <P extends { key: string; title: string; release: string }>(item: P) => ({ key: item.key, title: item.title, release: item.release, package: item })
  return { widgets: widgets.map(present), complications: complications.map(present) }
}

function presentRelease(staged: StagedExtension, origin: V1ExtensionOrigin, codeNoticeSeen: boolean, widening: V1RuntimeWidening[]) {
  const { manifest, manifestDigest, commit, source, capabilities } = staged
  return {
    manifest, manifestDigest, commit, version: manifest.version, githubId: source.githubId, repository: source.repository, origin,
    codeNoticeSeen, runtimeWidening: widening, capabilities,
    ...presentPackages(staged),
  }
}

export function registerExtensionRoutes(
  app: FastifyInstance, pool: Pool, changes: RuntimeChanges, primaryKey: Buffer, options: ExtensionOptions = {},
  integrations?: ReturnType<typeof createIntegrationLifecycle>,
) {
  const account = createGitHubAccount(pool, primaryKey, options.githubClientId, options.githubDevice)
  account.register(app, base + '/github')
  const github = createGitHubExtensions({
    serverVersion: options.serverVersion, officialRepository: options.officialRepository, communityRepository: options.communityRepository, read: options.githubRead, raw: options.githubRaw,
    token: account.token, tokenRejected: account.tokenRejected,
    store: databaseReadStore(pool), changed: () => noticeStudio(null, { topic: 'extensions', ids: [], audience: 'owner' }),
  })
  const conflict = () => new V1Problem(409, 'EXTENSION_SOURCE_CHANGED', 'Conflict')
  /** The release no longer matches what its catalog checked (HAK-401). */
  const pinMismatch = () => new V1Problem(409, 'EXTENSION_PIN_MISMATCH', 'Conflict')

  async function sourceFor(repository: string) {
    const custom = (await listExtensionSources(pool)).find(source => source.repository === repository)
    if (custom) return { ...custom, origin: 'own' as const }
    const official = await github.listed(repository, 'official')
    if (official) return { ...official, origin: 'official' as const }
    const community = await communityState(pool) === 'on' ? await github.listed(repository, 'community') : undefined
    if (community) return { ...community, origin: 'community' as const }
    throw new V1Problem(404, 'EXTENSION_SOURCE_NOT_REGISTERED', 'Not Found')
  }

  /**
   * The Owner allows a runtime module once, on install, and again only when an update widens what it may do (ADR-041,
   * HAK-213). An update that keeps or narrows its permissions applies without asking; until it's allowed, the
   * installed release keeps running.
   */
  function verifyApproval(staged: StagedExtension, input: z.infer<typeof approval>, widening: V1RuntimeWidening[]) {
    if (input.githubId !== staged.source.githubId) throw conflict()
    if (input.commit !== staged.commit) throw new V1Problem(409, 'EXTENSION_RELEASE_CHANGED', 'Conflict')
    if (staged.pin === 'mismatch') throw pinMismatch()
    if (widening.length && !input.allowRuntime) throw new V1Problem(422, 'RUNTIME_CONSENT_REQUIRED', 'Unprocessable Content')
  }
  const wideningFor = (staged: StagedExtension, installed?: Parameters<ExtensionUpdates['wideningFor']>[1]) => updates.wideningFor(staged, installed)

  /** Whether the Owner has seen the one-time notice about extensions that run code (HAK-203). */
  async function codeNoticeSeen() {
    const { rows: [row] } = await pool.query<{ seen: boolean }>(
      'SELECT extension_code_notice_at IS NOT NULL AS seen FROM haku_v1.household_settings WHERE singleton')
    return row?.seen ?? false
  }

  /** Allowing a runtime module also records that the Owner saw the notice. */
  async function recordCodeNotice(db: PoolClient, staged: Pick<StagedExtension, 'manifest'>) {
    if (staged.manifest.runtime) {
      await db.query('UPDATE haku_v1.household_settings SET extension_code_notice_at = statement_timestamp() WHERE singleton AND extension_code_notice_at IS NULL')
    }
  }

  function notify(result: Awaited<ReturnType<typeof updateExtension>>) {
    for (const id of result.affectedDisplayIds) changes.emit('display', id)
    integrations?.refreshExtension(result.integrationIds, result.forgetReports)
    return result
  }
  /** Tells displays and connections about a switch, and answers with it. */
  function switched(result: Awaited<ReturnType<typeof updateExtension>>) {
    const { extension, release, losses: _losses, photoDisplayIds: _photos, forgetReports: _forget, ...rest } = notify(result)
    return { extension: presentExtension(extension, release), release: release && presentStoredRelease(release), ...rest }
  }

  const updates = createExtensionUpdates({
    pool, github, notify, restart: ids => integrations?.refreshExtension(ids), now: options.updates?.now, autoApply: options.updates?.autoApply,
    health: options.updates?.health ?? (integrations && (async id => {
      const status = await integrations.runtimeStatus(id)
      return { rejectedReports: integrations.rejectedReports(id), budgetHits: status?.budgetHits ?? 0 }
    })),
  })
  options.updates?.onReady?.(updates)
  if (options.updates?.intervalMs) {
    const stop = updates.start(options.updates.intervalMs, error => app.log.warn({ err: error }, 'Haku v1 could not check or apply extension updates'))
    app.addHook('onClose', stop)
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
    const community = await communityState(pool) === 'on' ? (await github.browseCommunity()).items : []
    await auditedChange(pool, humanAudit(owner, request.id), 'extension.source.remove', [sourceId], async db => {
      await removeExtensionSource(db, sourceId)
      await adoptCommunityExtensions(db, community.map(item => item.repository))
    })
    return reply.code(204).send()
  })

  app.get(base + '/catalog', async request => {
    await requireOwner(pool, request)
    const { refresh } = validate(browseQuery, request.query)
    const state = await communityState(pool)
    const [official, community, sources] = await Promise.all([
      github.browseOfficial(refresh), state === 'off' ? undefined : github.browseCommunity(refresh), listExtensionSources(pool),
    ])
    const enabled = state === 'on'
    // A repository in several lists is the Owner's first, then the official catalog's.
    const seen = new Set(sources.map(source => source.repository))
    const listed = (entries: typeof official.items, origin: 'official' | 'community') => entries
      .filter(({ repository }) => !seen.has(repository) && seen.add(repository))
      .map(({ repository, title, version, author = null, description = null }) => ({ repository, origin, listedIn: origin, title, version, author, description }))
    const communityItems = enabled ? community!.items : []
    const has = (entries: typeof official.items, repository: string) => entries.some(item => item.repository === repository)
    const listedIn = (repository: string) => has(official.items, repository) ? 'official' : has(communityItems, repository) ? 'community' : null
    return {
      officialStatus: official.status,
      community: {
        enabled, offered: state === 'offered' && community!.items.length > 0,
        status: enabled || !options.communityRepository ? community?.status ?? 'unconfigured' : null,
      },
      items: [...listed(official.items, 'official'), ...listed(communityItems, 'community'),
        ...sources.map(({ repository }) => ({ repository, origin: 'own', listedIn: listedIn(repository), title: repository, version: null, author: null, description: null }))],
    }
  })

  /** Turns the community catalog on, or off, which also hides Discover's offer. Installed extensions stay as they are. */
  app.put(base + '/community', { bodyLimit: 1024 }, async request => {
    const owner = await requireOwner(pool, request)
    const { enabled } = validate(communityRequest, request.body)
    const community = enabled ? (await github.browseCommunity()).items : []
    await auditedChange(pool, humanAudit(owner, request.id), 'extension.community', [], async db => {
      await db.query('UPDATE haku_v1.household_settings SET community_extensions = $1 WHERE singleton', [enabled ? 'on' : 'off'])
      await adoptCommunityExtensions(db, community.map(item => item.repository))
      noticeStudio(db, { topic: 'extensions', ids: [], audience: 'owner' })
    })
    return { enabled }
  })

  app.get(base + '/catalog/release', async request => {
    await requireOwner(pool, request)
    const { repository, version } = validate(releaseQuery, request.query)
    const source = await sourceFor(repository)
    // newestRelease throws rather than answer null when it isn't given a current version.
    const resolvedVersion = version ?? (source.origin !== 'own' ? source.version : (await github.newestRelease(repository))!)
    if (source.origin === 'community') await github.refuseBlocked(repository, resolvedVersion)
    const staged = await github.stage(repository, resolvedVersion)
    if (source.origin === 'own' && source.githubId !== staged.source.githubId) throw conflict()
    if (staged.pin === 'mismatch') throw pinMismatch()
    return presentRelease(staged, source.origin, await codeNoticeSeen(), await wideningFor(staged))
  })

  app.get(base + '/catalog/summary', async request => {
    await requireOwner(pool, request)
    const { repository, refresh } = validate(summaryQuery, request.query)
    const source = await sourceFor(repository)
    const { manifest, capabilities, ...packages } = await github.summary(repository, source.origin === 'own' ? undefined : source.version, refresh)
    return { repository, version: manifest.version, manifest, ...presentPackages(packages), capabilities }
  })

  app.get(base + '/releases', async request => {
    await requireOwner(pool, request)
    const { repository } = validate(repositoryQuery, request.query)
    // An installed extension keeps its releases listed after it leaves the catalog or its source is removed.
    if (!(await listInstalledExtensions(pool)).some(item => item.repository === repository)) await sourceFor(repository)
    const items = await github.releases(repository)
    return { items, latestCompatible: items.find(item => !item.prerelease && item.compatibility === 'compatible')?.version ?? null }
  })

  // Named by its file's digest, so a browser can keep it for good.
  // Editors see the icons of what is installed, in Add widgets; only the Owner looks at releases that aren't.
  app.get(base + '/icon', async (request, reply) => {
    await requireSession(pool, request)
    const { repository, version, digest } = validate(iconQuery, request.query)
    let icon = await storedExtensionIcon(pool, repository, digest)
    if (!icon) {
      await requireOwner(pool, request)
      if (!(await listInstalledExtensions(pool)).some(item => item.repository === repository)) await sourceFor(repository)
      icon = await github.icon(repository, version, digest)
    }
    return reply.header('Cache-Control', immutable).type('image/webp').send(icon)
  })

  // The icons installed extensions add, for Studio's icon picker (doc 34). Anyone who edits displays picks icons.
  app.get(base + '/icons', async request => {
    await requireSession(pool, request)
    const icons = await readExtensionIcons(pool)
    return { items: [...icons].sort(([a], [b]) => a.localeCompare(b)).map(([name, icon]) => ({
      name, label: icon.label, keywords: icon.keywords ?? [], extension: { id: icon.extensionId, title: icon.extensionTitle }, ...iconDrawingOf(icon),
    })) }
  })

  // Where the installed extensions' own images are, so Studio draws their widgets as displays do (HAK-840).
  app.get(base + '/images', async request => {
    await requireSession(pool, request)
    const images = await readExtensionImages(pool)
    return { images: Object.fromEntries([...images].sort(([a], [b]) => a.localeCompare(b))
      .map(([name, { src, dark, aspect }]) => [name, { src, ...(dark ? { dark } : {}), aspect }])) }
  })

  app.get(base + '/installed', async request => {
    await requireOwner(pool, request)
    const [items, states] = await Promise.all([listInstalledExtensions(pool), listUpdateStates(pool)])
    return { items: items.map(({ manifest, manifestDigest, commit, testFile, uploadedAt, testComputer, ...extension }) => ({
      ...presentExtension(extension, { testFile, uploadedAt, testComputer }), manifest, manifestDigest, commit, update: states.get(extension.id)!,
    })) }
  })

  app.get(base + '/update-policy', async request => {
    await requireOwner(pool, request)
    const { rows: [row] } = await pool.query<{ policy: UpdatePolicy }>(
      'SELECT extension_update_policy AS policy FROM haku_v1.household_settings WHERE singleton')
    return { policy: row?.policy ?? 'automatic' }
  })

  app.put(base + '/update-policy', { bodyLimit: 1024 }, async request => {
    const owner = await requireOwner(pool, request)
    const { policy } = validate(householdPolicyRequest, request.body)
    await auditedChange(pool, humanAudit(owner, request.id), 'extension.update-policy', [], async db => {
      await db.query('UPDATE haku_v1.household_settings SET extension_update_policy = $1 WHERE singleton', [policy])
      noticeStudio(db, { topic: 'extensions', ids: [], audience: 'owner' }, { topic: 'notifications', ids: [], audience: 'owner' })
    })
    return { policy }
  })

  app.put(base + '/installed/:packageId/update-policy', { bodyLimit: 1024 }, async request => {
    const owner = await requireOwner(pool, request)
    const { packageId } = validate(packageParams, request.params)
    const { policy } = validate(extensionPolicyRequest, request.body)
    await auditedChange(pool, humanAudit(owner, request.id), 'extension.update-policy', [packageId], async db => {
      await getInstalledExtension(db, packageId)
      await db.query('UPDATE haku_v1.extensions SET update_policy = $2 WHERE id = $1', [packageId, policy])
      noticeStudio(db, { topic: 'extensions', ids: [packageId], audience: 'owner' }, { topic: 'notifications', ids: [], audience: 'owner' })
    })
    return readUpdateState(pool, packageId)
  })

  /** Looks for an update now, as the daily check does, and answers with what it found. */
  app.post(base + '/installed/:packageId/check', async request => {
    await requireOwner(pool, request)
    const { packageId } = validate(packageParams, request.params)
    await updates.check(packageId)
    return readUpdateState(pool, packageId)
  })

  app.post(base + '/installed/:packageId/skips', { bodyLimit: 1024 }, async request => {
    const owner = await requireOwner(pool, request)
    const { packageId } = validate(packageParams, request.params)
    const { version } = validate(requiredVersionQuery, request.body)
    await auditedChange(pool, humanAudit(owner, request.id), 'extension.skip', [packageId], async db => {
      await getInstalledExtension(db, packageId)
      await updates.skip(db, packageId, version)
      noticeStudio(db, { topic: 'extensions', ids: [packageId], audience: 'owner' }, { topic: 'notifications', ids: [], audience: 'owner' })
    })
    return readUpdateState(pool, packageId)
  })

  app.delete(base + '/installed/:packageId/skips/:version', async request => {
    const owner = await requireOwner(pool, request)
    const { packageId, version } = validate(skipParams, request.params)
    await auditedChange(pool, humanAudit(owner, request.id), 'extension.skip', [packageId], async db => {
      await getInstalledExtension(db, packageId)
      await db.query(`
        UPDATE haku_v1.extensions SET skipped_versions = array_remove(skipped_versions, $2), next_check_at = NULL WHERE id = $1
      `, [packageId, version])
      noticeStudio(db, { topic: 'extensions', ids: [packageId], audience: 'owner' })
    })
    return readUpdateState(pool, packageId)
  })

  app.post(base + '/installed', { bodyLimit: 4096 }, async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const input = validate(installRequest, request.body)
    const source = await sourceFor(input.repository)
    if (source.origin === 'community') await github.refuseBlocked(input.repository, input.version)
    const staged = await github.stage(input.repository, input.version, input.manifestDigest)
    verifyApproval(staged, input, await wideningFor(staged))
    if (source.origin === 'own' && source.githubId !== staged.source.githubId) throw conflict()
    const result = await inV1Transaction(pool, async db => {
      await recordCodeNotice(db, staged)
      const installed = await installExtension(db, staged, source.origin, source.origin === 'own' ? source.id : undefined)
      await updates.afterOwnerChange(db, installed.extension.id, staged.manifest.version)
      await recordAudit(db, humanAudit(owner, request.id), 'extension.install', [installed.extension.id])
      return installed
    })
    return reply.code(201).send(switched(result))
  })

  /** What `work` finds, with everything it changed undone. */
  async function tryOut<T>(work: (db: PoolClient) => Promise<T>) {
    const undo = Symbol('undo')
    let found: T
    await inV1Transaction(pool, async db => {
      found = await work(db)
      throw undo
    }).catch(error => { if (error !== undo) throw error })
    return found!
  }

  app.get(base + '/installed/:packageId', async request => {
    await requireOwner(pool, request)
    const { packageId } = validate(packageParams, request.params)
    const extension = await getInstalledExtension(pool, packageId)
    const [release, rollback] = await Promise.all([
      getExtensionRelease(pool, packageId, extension.activeVersion),
      getExtensionRelease(pool, packageId, extension.previousVersion),
    ])
    return { extension: presentExtension(extension, release), release: release && presentStoredRelease(release), rollback: rollback ? presentStoredRelease(rollback) : null }
  })

  /** Where it comes from: as recorded, or looked up for one that isn't tied to GitHub yet (HAK-600). */
  async function originOf({ githubId, origin, repository }: Awaited<ReturnType<typeof getInstalledExtension>>): Promise<V1ExtensionOrigin> {
    if (githubId !== null || (await listExtensionSources(pool)).some(source => source.repository === repository)) return origin
    const has = ({ items }: Awaited<ReturnType<typeof github.browseOfficial>>) => items.some(item => item.repository === repository)
    if (has(await github.browseOfficial())) return 'official'
    return await communityState(pool) === 'on' && has(await github.browseCommunity()) ? 'community' : 'own'
  }

  async function presentInstalled(extension: Awaited<ReturnType<typeof getInstalledExtension>>, version: string) {
    const origin = await originOf(extension)
    if (origin === 'community' && version !== extension.activeVersion) await github.refuseBlocked(extension.repository, version)
    const staged = await github.stage(extension.repository, version)
    if (extension.githubId !== null && staged.source.githubId !== extension.githubId || staged.manifest.id !== extension.packageKey) throw conflict()
    if (staged.pin === 'mismatch') throw pinMismatch()
    return presentRelease(staged, origin, await codeNoticeSeen(), await wideningFor(staged, extension))
  }

  app.get(base + '/installed/:packageId/update', async request => {
    await requireOwner(pool, request)
    const { packageId } = validate(packageParams, request.params)
    const extension = await getInstalledExtension(pool, packageId)
    const state = await readUpdateState(pool, packageId)
    const version = await updates.target(extension, state?.skipped)
    return { update: version ? await presentInstalled(extension, version) : null }
  })

  app.get(base + '/installed/:packageId/release', async request => {
    await requireOwner(pool, request)
    const { packageId } = validate(packageParams, request.params)
    const { version } = validate(requiredVersionQuery, request.query)
    return presentInstalled(await getInstalledExtension(pool, packageId), version)
  })

  app.get(base + '/installed/:packageId/update-impact', async request => {
    await requireOwner(pool, request)
    const { packageId } = validate(packageParams, request.params)
    const { version } = validate(requiredVersionQuery, request.query)
    const extension = await getInstalledExtension(pool, packageId)
    const staged = await github.stage(extension.repository, version)
    return tryOut(db => updateLosses(db, packageId, extension.activeVersion!, staged))
  })

  /** The stored version, when it is the one the Owner saw. */
  function expectActive(extension: Awaited<ReturnType<typeof getInstalledExtension>>, expectedVersion: string) {
    if (authorVersion(extension.activeVersion!) !== expectedVersion) throw new V1Problem(409, 'EXTENSION_VERSION_CHANGED', 'Conflict')
    return extension.activeVersion!
  }

  app.put(base + '/installed/:packageId/release', { bodyLimit: 4096 }, async request => {
    const owner = await requireOwner(pool, request)
    const { packageId } = validate(packageParams, request.params)
    const input = validate(updateRequest, request.body)
    const extension = await getInstalledExtension(pool, packageId)
    const active = expectActive(extension, input.expectedVersion)
    const origin = await originOf(extension)
    if (origin === 'community') await github.refuseBlocked(extension.repository, input.version)
    const staged = await github.stage(extension.repository, input.version, input.manifestDigest)
    verifyApproval(staged, input, await wideningFor(staged, extension))
    return switched(await auditedChange(pool, humanAudit(owner, request.id), 'extension.update', [packageId],
      async db => {
        await recordCodeNotice(db, staged)
        const updated = await updateExtension(db, packageId, active, staged, { approved: true, origin, allowRemoval: input.allowRemoval })
        await updates.afterOwnerChange(db, packageId, staged.manifest.version)
        noticeStudio(db, { topic: 'notifications', ids: [], audience: 'owner' })
        return updated
      }))
  })

  app.post(base + '/installed/:packageId/rollback', { bodyLimit: 4096 }, async request => {
    const owner = await requireOwner(pool, request)
    const { packageId } = validate(packageParams, request.params)
    const { expectedVersion } = validate(expected, request.body)
    const extension = await getInstalledExtension(pool, packageId)
    const active = expectActive(extension, expectedVersion)
    if (extension.origin === 'community' && extension.previousVersion) await github.refuseBlocked(extension.repository, extension.previousVersion)
    return switched(await auditedChange(pool, humanAudit(owner, request.id), 'extension.rollback', [packageId], async db => {
      const rolled = await rollbackExtension(db, packageId, active)
      // The release rolled back from isn't offered again until a newer one comes (HAK-398). A test build was no release.
      if (!runsTestBuild(extension)) await updates.skip(db, packageId, expectedVersion)
      await updates.afterOwnerChange(db, packageId, rolled.extension.activeVersion!)
      noticeStudio(db, { topic: 'notifications', ids: [], audience: 'owner' })
      return rolled
    }))
  })

  async function developerMode() {
    const { rows: [row] } = await pool.query<{ enabled: boolean }>('SELECT extension_developer_mode AS enabled FROM haku_v1.household_settings WHERE singleton')
    return { enabled: row?.enabled ?? false }
  }

  app.get(base + '/developer-mode', async request => {
    await requireOwner(pool, request)
    return developerMode()
  })

  app.put(base + '/developer-mode', { bodyLimit: 1024 }, async request => {
    const owner = await requireOwner(pool, request)
    const { enabled } = validate(developerModeRequest, request.body)
    await auditedChange(pool, humanAudit(owner, request.id), 'extension.developer-mode', [], async db => {
      await db.query('UPDATE haku_v1.household_settings SET extension_developer_mode = $1 WHERE singleton', [enabled])
      noticeStudio(db, { topic: 'extensions', ids: [], audience: 'owner' })
    })
    if (!enabled) await computers.stop()
    return { enabled }
  })

  /** Reads an uploaded .haku file with the checks a published release gets, and finds what it would replace. */
  async function readTestBuild(body: unknown) {
    if (!(await developerMode()).enabled) throw new V1Problem(409, 'DEVELOPER_MODE_OFF', 'Conflict')
    if (!Buffer.isBuffer(body)) throw new V1Problem(415, 'UNSUPPORTED_CONTENT_TYPE', 'Unsupported Media Type')
    let staged: ExtensionRelease
    try { staged = await withDrawnIcon(await readExtensionFile(body, options.serverVersion ?? 'dev')) }
    catch (error) { throw releaseProblem(error) }
    // The release check lets Haku's own repository use these, and a file can claim any repository.
    if (/^haku[.-]/.test(staged.manifest.id)) throw new V1Problem(422, 'EXTENSION_ID_RESERVED', 'Unprocessable Content')
    const installed = (await listInstalledExtensions(pool)).find(item => item.packageKey === staged.manifest.id)
    return { staged, installed, widening: await updates.testBuildWidening(staged, installed) }
  }

  type TestBuild = Awaited<ReturnType<typeof readTestBuild>>

  /** What the Owner sees before installing a test build. Refuses one that can't be installed. */
  async function describeTestBuild({ staged, installed, widening }: TestBuild) {
    const { manifest, manifestDigest, capabilities, icon } = staged
    // Installing it and taking that back finds what would refuse it, such as a display that can't show it.
    const changed = await tryOut(async db => (await installTestBuild(db, staged, 'check')).affectedDisplayIds)
    const using = installed ? (await inV1Transaction(pool, db => extensionImpact(db, installed))).displayIds : []
    return {
      repository: manifest.repository, version: manifest.version, manifest, manifestDigest, ...presentPackages(staged), capabilities,
      codeNoticeSeen: await codeNoticeSeen(), runtimeWidening: widening,
      icon: icon ? 'data:image/webp;base64,' + icon.toString('base64') : null,
      replaces: installed ? { id: installed.id, version: authorVersion(installed.activeVersion!), testBuild: runsTestBuild(installed) } : null,
      displayIds: [...new Set([...using, ...changed])].sort().slice(0, 500),
    }
  }

  /** Installs a test build in the caller's transaction. A live session's builds have one line in Activity, not one each. */
  async function activateTestBuild(db: PoolClient, staged: ExtensionRelease, file: string, by: { owner?: Parameters<typeof recordAudit>[1]; computer?: string }) {
    if (by.owner) await recordCodeNotice(db, staged)
    const installed = await installTestBuild(db, staged, file, by.computer)
    await updates.afterOwnerChange(db, installed.extension.id, null)
    if (by.owner) await recordAudit(db, by.owner, 'extension.test-build', [installed.extension.id])
    noticeStudio(db, { topic: 'extensions', ids: [installed.extension.id], audience: 'owner' }, { topic: 'notifications', ids: [], audience: 'owner' })
    return installed
  }

  const computers = registerExtensionComputers(app, base + '/computers', {
    pool, integrations, developerMode: async () => (await developerMode()).enabled, read: readTestBuild, widening: updates.testBuildWidening,
    describe: describeTestBuild, activate: activateTestBuild, switched,
  })

  // Its own scope, so only these two routes take a file.
  app.register(async uploads => {
    uploads.addContentTypeParser(testBuildType, { parseAs: 'buffer', bodyLimit: extensionFileMaxBytes }, (_request, body, done) => done(null, body))

    uploads.post(base + '/test-builds/check', { bodyLimit: extensionFileMaxBytes }, async request => {
      await requireOwner(pool, request)
      return describeTestBuild(await readTestBuild(request.body))
    })

    uploads.post(base + '/test-builds', { bodyLimit: extensionFileMaxBytes }, async (request, reply) => {
      const owner = await requireOwner(pool, request)
      const { file, manifestDigest, allowRuntime } = validate(testBuildQuery, request.query)
      const { staged, widening } = await readTestBuild(request.body)
      if (staged.manifestDigest !== manifestDigest) throw new V1Problem(409, 'EXTENSION_RELEASE_CHANGED', 'Conflict')
      if (widening.length && !allowRuntime) throw new V1Problem(422, 'RUNTIME_CONSENT_REQUIRED', 'Unprocessable Content')
      const result = await inV1Transaction(pool, db => activateTestBuild(db, staged, file, { owner: humanAudit(owner, request.id) }))
      return reply.code(201).send(switched(result))
    })
  })

  app.get(base + '/installed/:packageId/impact', async request => {
    await requireOwner(pool, request)
    const { packageId } = validate(packageParams, request.params)
    return inV1Transaction(pool, async db => extensionImpact(db, await getInstalledExtension(db, packageId)))
  })

  app.get(base + '/installed/:packageId/removal', async request => {
    await requireOwner(pool, request)
    const { packageId } = validate(packageParams, request.params)
    return inV1Transaction(pool, db => extensionRemoval(db, packageId))
  })

  app.delete(base + '/installed/:packageId', async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { packageId } = validate(packageParams, request.params)
    const audit = humanAudit(owner, request.id)
    // Read while the connections are still there, for ending their sessions and sign-ins afterwards.
    const { connections } = await inV1Transaction(pool, async db => extensionImpact(db, await getInstalledExtension(db, packageId)))
    const retired = new Map(await Promise.all(connections.map(async ({ id }) => [id, await integrations?.beforeRetire(id)] as const)))
    const removed = await auditedChange(pool, audit, 'extension.remove', [packageId], db => removeExtension(db, packageId, audit))
    for (const id of removed.integrationIds) (retired.get(id) ?? (() => integrations?.refreshExtension([id])))()
    for (const id of removed.displayIds) changes.emit('display', id)
    return reply.code(204).send()
  })

  return { waitingBuilds: computers.waitingBuilds }
}
