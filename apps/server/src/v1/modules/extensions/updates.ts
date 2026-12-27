import { runtimeWidening, v1ExtensionRuntimeSchema } from '@haku/contracts'
import { connectionsBeforeTestBuilds, grantsWidening, readGrants } from './grants.ts'
import type { V1ExtensionManifest } from '@haku/contracts'
import type { Pool } from 'pg'
import { inV1Transaction } from '../../database.ts'
import { V1Problem } from '../../problem.ts'
import { managedIntegrationSql } from '../integrations/providers.ts'
import { recordAudit, systemAudit } from '../operations/audit.ts'
import { noticeStudio } from '../studio/changes.ts'
import { compareVersions, isNewerVersion } from '@haku/contracts'
import type { createGitHubExtensions, StagedExtension } from './github.ts'
import type { ExtensionRelease } from './icons.ts'
import { markBlockedExtensions } from './blocked.ts'
import { outdatedSql } from './outdated.ts'
import { adoptCommunityExtensions, communityState, getInstalledExtension, getExtensionRelease, lockExtensions, rollbackExtension, runsTestBuild, updateExtension } from './store.ts'

// Automatic extension updates (HAK-393, doc 13 in P-HAK-8). The server checks each installed extension once a day.
// With the household's (or the extension's) policy at 'automatic', an update applies on its own between 3 and 5 AM
// when it's safe: same major version, nothing new asked for, settings unchanged, the same commit and digest seen for a
// day, and activation's own checks pass. Anything else waits for the Owner, who hears about it in the tray. For an
// hour afterwards Haku watches the extension's connections and rolls back if the update broke them.
// Policy by origin (HAK-514, HAK-763): official extensions follow the household's rule; community extensions and those
// from the Owner's own repositories default to Notify me. Unattended updates take patch releases only, for now.
// An extension that a Haku update left with widgets Haku can't draw (HAK-713) doesn't wait for the day or the window: it is
// already broken. Every other gate still holds.

export type UpdatePolicy = 'automatic' | 'notify'
export type UpdateWaiting = 'major' | 'minor' | 'permissions' | 'settings' | 'releaseChanged' | 'releaseRemoved' | 'refused'

export const coolingOffMs = 24 * 60 * 60_000
export const checkEveryMs = 24 * 60 * 60_000
/** How often Haku reads which community releases are blocked, while any is installed (HAK-764). One small file, not GitHub's API. */
export const blocksEveryMs = 60 * 60_000
/** After a check that failed; sooner for an extension that doesn't work until it updates. */
const retryMs = 6 * 60 * 60_000
const outdatedRetryMs = 15 * 60_000
/** How long after an automatic update Haku watches the extension's connections. */
export const watchMs = 60 * 60_000
/** Connections restart with the new release; give them this long before judging. */
export const watchGraceMs = 10 * 60_000
/** Quiet window, household time: from 3 AM up to 5 AM. */
const quietFrom = 3
const quietUntil = 5

type Extension = Awaited<ReturnType<typeof getInstalledExtension>>
type Activation = Awaited<ReturnType<typeof updateExtension>>
type Github = ReturnType<typeof createGitHubExtensions>

type UpdateRow = {
  id: string; activeVersion: string; policy: UpdatePolicy; skipped: string[]
  candidateVersion: string | null; candidateCommit: string | null; candidateDigest: string | null; candidateSeenAt: Date | null
  candidateWaiting: UpdateWaiting | null; outdated: boolean; watchUntil: Date | null; watchFromVersion: string | null; watchHealthy: string[]
}

/** SQL: an extension's own rule, else the household's for official extensions, else Notify me. */
export const effectivePolicySql = `COALESCE(extension.update_policy,
  CASE WHEN extension.origin = 'official' THEN COALESCE(household.extension_update_policy, 'automatic') ELSE 'notify' END)`
const updateFields = `extension.id, extension.active_version AS "activeVersion",
  ${effectivePolicySql} AS policy,
  extension.skipped_versions AS skipped, extension.candidate_version AS "candidateVersion",
  extension.candidate_commit AS "candidateCommit", extension.candidate_digest AS "candidateDigest",
  extension.candidate_seen_at AS "candidateSeenAt", extension.candidate_waiting AS "candidateWaiting",
  ${outdatedSql} AS outdated,
  extension.watch_until AS "watchUntil", extension.watch_from_version AS "watchFromVersion", extension.watch_healthy AS "watchHealthy"`
const updateFrom = `haku_v1.extensions AS extension LEFT JOIN haku_v1.household_settings AS household ON household.singleton`

/** A major version change: the first number, or for 0.x versions the second (semver's "anything may change"). */
export function majorChange(from: string, to: string) {
  const [a, b] = [from, to].map(version => version.split(/[.-]/).slice(0, 2).map(Number))
  return a[0] !== b[0] || (a[0] === 0 && a[1] !== b[1])
}

/** A feature release: the same major version but a new minor. Only patch releases apply on their own (HAK-514). */
export function minorChange(from: string, to: string) {
  const [a, b] = [from, to].map(version => version.split(/[.-]/).slice(0, 2).map(Number))
  return a[0] === b[0] && a[1] !== b[1]
}

/** Settings the Owner would have to look at: a new required one, or one removed or of another type. */
export function settingsChange(before: V1ExtensionManifest, after: V1ExtensionManifest) {
  const old = new Map((before.connection?.settings ?? []).map(setting => [setting.key, setting]))
  const next = new Map((after.connection?.settings ?? []).map(setting => [setting.key, setting]))
  for (const [key, setting] of old) if (!next.has(key) || (next.get(key)!.type ?? 'text') !== (setting.type ?? 'text')) return true
  for (const [key, setting] of next) if (!old.has(key) && setting.required !== false) return true
  return false
}

/** The hour in a time zone, or the server's own when there's none (or it's unknown). */
export function hourIn(at: number, timeZone: string | null) {
  try {
    return Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', ...(timeZone ? { timeZone } : {}) }).format(at))
  } catch {
    return new Date(at).getHours()
  }
}
export const inQuietWindow = (at: number, timeZone: string | null) => {
  const hour = hourIn(at, timeZone)
  return hour >= quietFrom && hour < quietUntil
}

const labelsOf = (manifest: V1ExtensionManifest) =>
  Object.fromEntries((manifest.connection?.settings ?? []).map(setting => [setting.key, setting.label]))

export type ExtensionUpdateOptions = {
  pool: Pool
  github: Github
  /** Sends what an activation changed to displays and connections. */
  notify: (result: Activation) => Activation
  /** Starts connections again, so a blocked extension's code stops and an unblocked one's runs. */
  restart: (integrationIds: string[]) => void
  now?: () => number
  /** False keeps checking and notifying but never applies on its own (HAKU_EXTENSION_AUTO_UPDATES=off). */
  autoApply?: boolean
  /** A running connection's counters, for judging an update (HAK-515). Undefined when it isn't running. */
  health?: (integrationId: string) => Promise<ConnectionHealth | undefined>
}

/** Reports dropped for not matching their capability since the server started, and this session's budget hits. */
export type ConnectionHealth = { rejectedReports: number; budgetHits: number }
/** More reports dropped than this since an update means the new code reports what its capabilities don't allow. */
export const rejectedReportLimit = 10
/** A module that keeps running out of its CPU or time budget after an update is broken, even if it still connects. */
export const budgetHitLimit = 5

export function createExtensionUpdates({ pool, github, notify, restart, now = Date.now, autoApply = true, health }: ExtensionUpdateOptions) {
  let running: Promise<void> | undefined
  let blocksReadAt = -Infinity
  let startedReading = false
  // Each watched connection's dropped-report count when its update applied. Lost on restart, like the counts themselves.
  const rejectedAtUpdate = new Map<string, number>()

  const changed = (id: string) => noticeStudio(null,
    { topic: 'extensions', ids: [id], audience: 'owner' }, { topic: 'notifications', ids: [], audience: 'owner' })

  async function row(id: string) {
    const { rows: [found] } = await pool.query<UpdateRow>(`SELECT ${updateFields} FROM ${updateFrom} WHERE extension.id = $1 AND extension.active_version IS NOT NULL`, [id])
    return found
  }

  /**
   * What the staged release's code may do beyond what the Owner approved (ADR-041, HAK-213): beyond each connection's
   * grant when the extension has connections that run code (HAK-511), otherwise beyond the installed release.
   */
  async function wideningFor(staged: Pick<ExtensionRelease, 'manifest'>, installed?: { id: string; activeVersion: string | null; previousVersion: string | null }) {
    if (installed) {
      const { rows } = await pool.query<{ id: string }>(`
        SELECT id FROM haku_v1.integrations WHERE extension_id = $1 AND kind = 'extension' AND retired_at IS NULL
      `, [installed.id])
      const ids = rows.map(row => row.id)
      if (runsTestBuild(installed)) return wideningAfterTestBuilds(staged, installed, ids)
      const grants = await readGrants(pool, ids)
      if (grants.length) return grantsWidening(grants, staged.manifest.runtime, labelsOf(staged.manifest))
    }
    const current = installed ? await getExtensionRelease(pool, installed.id, installed.activeVersion) : undefined
    // A stored manifest is read back as JSON, so fill its defaults before comparing.
    const before = current?.manifest.runtime ? v1ExtensionRuntimeSchema.parse(current.manifest.runtime) : undefined
    return runtimeWidening(before, staged.manifest.runtime, labelsOf(staged.manifest))
  }

  /** A published version taking over from a test build: what it may do beyond what was allowed before the first one. */
  async function wideningAfterTestBuilds(staged: Pick<ExtensionRelease, 'manifest'>, installed: { id: string; previousVersion: string | null }, connections: string[]) {
    const previous = (await getExtensionRelease(pool, installed.id, installed.previousVersion))?.manifest.runtime
    const published = previous ? v1ExtensionRuntimeSchema.parse(previous) : undefined
    const before = await connectionsBeforeTestBuilds(pool, connections)
    const allowed = connections.length ? connections.map(id => before.get(id) ?? published) : [published]
    const widening = allowed.flatMap(runtime => runtimeWidening(runtime, staged.manifest.runtime, labelsOf(staged.manifest)))
    return widening.filter((item, index) => widening.findIndex(other => other.text === item.text) === index)
  }

  /**
   * What the Owner must allow for a test build (HAK-600): everything for the first, as it never went through GitHub,
   * then only what a later one adds.
   */
  async function testBuildWidening(staged: ExtensionRelease, installed?: Extension) {
    const labels = labelsOf(staged.manifest)
    if (!installed || !runsTestBuild(installed)) return runtimeWidening(undefined, staged.manifest.runtime, labels)
    const { rows } = await pool.query<{ id: string }>(`
      SELECT id FROM haku_v1.integrations WHERE extension_id = $1 AND kind = 'extension' AND retired_at IS NULL
    `, [installed.id])
    const grants = await readGrants(pool, rows.map(row => row.id))
    if (grants.length) return grantsWidening(grants, staged.manifest.runtime, labels)
    const current = (await getExtensionRelease(pool, installed.id, installed.activeVersion))?.manifest.runtime
    return runtimeWidening(current ? v1ExtensionRuntimeSchema.parse(current) : undefined, staged.manifest.runtime, labels)
  }

  /** The published version to offer in place of a test build, older or newer, or null when there is none yet. */
  async function publishedVersion(extension: Extension, fresh = false) {
    const origins = extension.githubId === null ? ['official', 'community'] as const : extension.origin === 'own' ? [] : [extension.origin]
    for (const origin of origins) {
      const pinned = (await (origin === 'official' ? github.browseOfficial : github.browseCommunity)(fresh)).items.find(item => item.repository === extension.repository)
      if (pinned) return pinned.version
    }
    try {
      return (await github.releases(extension.repository, fresh)).find(item => !item.prerelease && item.compatibility === 'compatible')?.version ?? null
    } catch (error) {
      if (error instanceof V1Problem && error.code === 'INVALID_EXTENSION_SOURCE') return null
      throw error
    }
  }

  /**
   * The version an installed extension should update to, or null when it's current (HAK-394). One from a catalog
   * follows its pin and stays put once it leaves the catalog; another follows its newest compatible
   * release. Only a newer version counts, and never one the Owner or Haku rolled back from or skipped.
   */
  async function target(extension: Extension, skipped: string[] = [], fresh = false) {
    if (runsTestBuild(extension)) return publishedVersion(extension, fresh)
    const active = extension.activeVersion!
    if (extension.origin === 'own') return github.newestRelease(extension.repository, active, skipped, fresh)
    const pinned = (await github.listed(extension.repository, extension.origin, fresh))?.version
    return pinned && isNewerVersion(pinned, active) && !skipped.includes(pinned) ? pinned : null
  }

  /** Why an update must wait for the Owner, or null when it may apply on its own. */
  async function gate(extension: Extension, staged: StagedExtension): Promise<UpdateWaiting | null> {
    if (majorChange(extension.activeVersion!, staged.manifest.version)) return 'major'
    if ((await wideningFor(staged, extension)).length) return 'permissions'
    const current = await getExtensionRelease(pool, extension.id, extension.activeVersion)
    if (current && settingsChange(current.manifest, staged.manifest)) return 'settings'
    // Checked last, so the Owner hears the more specific reason first.
    if (minorChange(extension.activeVersion!, staged.manifest.version)) return 'minor'
    return null
  }

  async function saveCandidate(id: string, candidate: { version: string; commit: string; digest: string; seenAt: Date } | null, waiting: UpdateWaiting | null) {
    await pool.query(`
      UPDATE haku_v1.extensions SET candidate_version = $2, candidate_commit = $3, candidate_digest = $4, candidate_seen_at = $5, candidate_waiting = $6
      WHERE id = $1
    `, [id, candidate?.version ?? null, candidate?.commit ?? null, candidate?.digest ?? null, candidate?.seenAt ?? null, candidate ? waiting : null])
  }

  /** Waiting reasons that stay until the Owner updates or skips: the release itself changed under Haku. */
  const sticky = (waiting: UpdateWaiting | null) => waiting === 'releaseChanged' || waiting === 'releaseRemoved'

  /** Stops community releases that were blocked, and starts those that no longer are. While GitHub doesn't answer, nothing changes. */
  async function syncBlocks() {
    const { rows } = await pool.query("SELECT FROM haku_v1.extensions WHERE origin = 'community' AND active_version IS NOT NULL LIMIT 1")
    if (!rows.length) return
    const { status, blocked: blocks } = await github.browseCommunity(true)
    if (status !== 'ready') return
    blocksReadAt = now()
    const { blocked, unblocked } = await inV1Transaction(pool, async db => {
      await lockExtensions(db)
      const marked = await markBlockedExtensions(db, blocks)
      for (const id of marked.blocked) await recordAudit(db, systemAudit(), 'extension.block', [id])
      for (const id of marked.unblocked) await recordAudit(db, systemAudit(), 'extension.unblock', [id])
      return marked
    })
    for (const id of [...blocked, ...unblocked]) {
      const { rows: connections } = await pool.query<{ id: string }>('SELECT id FROM haku_v1.integrations WHERE extension_id = $1 AND retired_at IS NULL', [id])
      restart(connections.map(connection => connection.id))
      changed(id)
    }
  }

  /**
   * Reads what the Updates page shows of each waiting update, unless it's kept from before, so nobody waits for it
   * there: after Haku itself was updated, a release has to be checked again.
   */
  async function readWaiting() {
    const { rows } = await pool.query<{ repository: string; version: string }>(`
      SELECT repository, candidate_version AS version FROM haku_v1.extensions WHERE active_version IS NOT NULL AND candidate_version IS NOT NULL ORDER BY id
    `)
    for (const { repository, version } of rows) await Promise.allSettled([github.releases(repository), github.stage(repository, version)])
  }

  /** Looks for an update now and records what it found. Throws only for a missing extension. */
  async function check(id: string) {
    if (await communityState(pool) === 'on') await adoptCommunityExtensions(pool, (await github.browseCommunity()).items.map(item => item.repository))
    if ((await getInstalledExtension(pool, id)).origin === 'community') await syncBlocks()
    const extension = await getInstalledExtension(pool, id)
    const state = await row(id)
    if (!state) return
    // A test build stays until the Owner replaces it (HAK-600). Looking still finds what was just published.
    if (runsTestBuild(extension)) return void await publishedVersion(extension, true)
    const at = now()
    let next = at + checkEveryMs + Math.floor(Math.random() * 2 * 60 * 60_000) - 60 * 60_000
    let problem: string | null = null
    try {
      const version = await target(extension, state.skipped, true)
      const pending = state.candidateVersion
      if (!version) {
        // An update found earlier has gone: the release was deleted or withdrawn. The Owner should hear about it.
        if (pending && isNewerVersion(pending, extension.activeVersion!) && !state.skipped.includes(pending)) {
          await saveCandidate(id, { version: pending, commit: state.candidateCommit!, digest: state.candidateDigest!, seenAt: state.candidateSeenAt! }, 'releaseRemoved')
        } else await saveCandidate(id, null, null)
      } else {
        const staged = await github.stage(extension.repository, version, undefined, true)
        // Its release notes, for the Updates page. The update counts without them.
        await github.releases(extension.repository, extension.origin !== 'own').catch(() => undefined)
        if (staged.source.githubId !== extension.githubId || staged.manifest.id !== extension.packageKey) {
          throw new V1Problem(409, 'EXTENSION_SOURCE_CHANGED', 'Conflict')
        }
        if (pending === version) {
          const moved = staged.commit !== state.candidateCommit || staged.manifestDigest !== state.candidateDigest || staged.pin === 'mismatch'
          const waiting = moved ? 'releaseChanged' : sticky(state.candidateWaiting) || state.candidateWaiting === 'refused'
            ? state.candidateWaiting : await gate(extension, staged)
          await saveCandidate(id, { version, commit: state.candidateCommit!, digest: state.candidateDigest!, seenAt: state.candidateSeenAt! }, waiting)
        } else if (pending && !state.skipped.includes(pending) && compareVersions(version, pending) > 0) {
          // The newest release is now older than the one found before: that one was withdrawn.
          await saveCandidate(id, { version: pending, commit: state.candidateCommit!, digest: state.candidateDigest!, seenAt: state.candidateSeenAt! }, 'releaseRemoved')
        } else {
          // A release that no longer matches the catalog's pin waits for the Owner, like a moved tag.
          await saveCandidate(id, { version, commit: staged.commit, digest: staged.manifestDigest, seenAt: new Date(at) },
            staged.pin === 'mismatch' ? 'releaseChanged' : await gate(extension, staged))
        }
      }
    } catch (error) {
      if (!(error instanceof V1Problem)) throw error
      problem = error.code
      const retryAt = Date.parse(String((error.details as { retryAt?: string } | undefined)?.retryAt ?? ''))
      next = error.code === 'GITHUB_RATE_LIMITED' && retryAt ? retryAt + 60_000 : at + (state.outdated ? outdatedRetryMs : retryMs)
    }
    await pool.query('UPDATE haku_v1.extensions SET checked_at = $2, next_check_at = $3, check_problem = $4 WHERE id = $1',
      [id, new Date(at), new Date(next), problem])
    changed(id)
  }

  /** The ids of an extension's connections that are working now. */
  async function healthyConnections(id: string) {
    const { rows } = await pool.query<{ id: string }>(`
      SELECT id FROM haku_v1.integrations WHERE extension_id = $1 AND enabled AND retired_at IS NULL AND status = 'ready'
    `, [id])
    return rows.map(item => item.id)
  }

  /** Applies the extension's waiting update on its own. Returns whether it switched releases. */
  async function apply(id: string) {
    const state = await row(id)
    if (!state?.candidateVersion) return false
    const extension = await getInstalledExtension(pool, id)
    if (runsTestBuild(extension)) return false
    const wait = async (waiting: UpdateWaiting) => {
      await saveCandidate(id, { version: state.candidateVersion!, commit: state.candidateCommit!, digest: state.candidateDigest!, seenAt: state.candidateSeenAt! }, waiting)
      changed(id)
      return false
    }
    let staged
    try { staged = await github.stage(extension.repository, state.candidateVersion, state.candidateDigest!) }
    catch (error) {
      if (error instanceof V1Problem && ['EXTENSION_ARTIFACT_MISMATCH', 'EXTENSION_RELEASE_CHANGED', 'INVALID_EXTENSION_SOURCE'].includes(error.code)) return wait('releaseChanged')
      throw error
    }
    if (staged.commit !== state.candidateCommit || staged.pin === 'mismatch') return wait('releaseChanged')
    const waiting = await gate(extension, staged)
    if (waiting) return wait(waiting)
    // There is no going back to a release this Haku can't draw, so nothing to watch for.
    const watched = !state.outdated
    const healthy = watched ? await healthyConnections(id) : []
    for (const integrationId of healthy) rejectedAtUpdate.set(integrationId, (await health?.(integrationId))?.rejectedReports ?? 0)
    const from = extension.activeVersion!
    const audit = systemAudit()
    let result
    try {
      result = await inV1Transaction(pool, async db => {
        const activated = await updateExtension(db, id, from, staged)
        await db.query(`
          UPDATE haku_v1.extensions SET candidate_version = NULL, candidate_commit = NULL, candidate_digest = NULL, candidate_seen_at = NULL,
            candidate_waiting = NULL, watch_until = $2, watch_from_version = $3, watch_healthy = $4
          WHERE id = $1
        `, [id, watched ? new Date(now() + watchMs) : null, watched ? from : null, healthy])
        await db.query('INSERT INTO haku_v1.extension_update_events (extension_id, kind, from_version, to_version, at) VALUES ($1, $2, $3, $4, $5)',
          [id, 'updated', from, staged.manifest.version, new Date(now())])
        await recordAudit(db, audit, 'extension.update', [id])
        return activated
      })
    } catch (error) {
      if (!(error instanceof V1Problem) || error.status >= 500) throw error
      // Activation refused it, such as a display it would break. It waits for the Owner, who sees why on updating.
      await recordAudit(pool, audit, 'extension.update', [id], 'refused')
      return wait('refused')
    }
    notify(result)
    changed(id)
    return true
  }

  /**
   * An automatic update is watched for an hour (HAK-398, HAK-515). After the grace period Haku judges each connection
   * that worked before it. It rolls back, and skips that version, when either:
   * - every one of them stopped working while the household's other connections still work (so it isn't the network), or
   * - any of them shows the new code is wrong while connected: a resource a published display binds disappeared, it
   *   keeps dropping reports that don't match its capabilities, or its module keeps running out of budget.
   * An extension with no working connection before the update has nothing to judge by.
   */
  async function watch(state: UpdateRow) {
    const at = now()
    const clear = () => {
      for (const id of state.watchHealthy) rejectedAtUpdate.delete(id)
      return pool.query('UPDATE haku_v1.extensions SET watch_until = NULL, watch_from_version = NULL, watch_healthy = $2 WHERE id = $1', [state.id, []])
    }
    if (state.watchUntil!.getTime() <= at || !state.watchHealthy.length) return void await clear()
    const updatedAt = state.watchUntil!.getTime() - watchMs
    if (at < updatedAt + watchGraceMs) return
    const { rows } = await pool.query<{ id: string; status: string; ours: boolean; lostBindings: number }>(`
      SELECT integration.id, integration.status, integration.extension_id IS NOT DISTINCT FROM $1 AS ours,
        (SELECT count(*)::int FROM haku_v1.resources AS resource
          JOIN haku_v1.display_revision_bindings AS binding ON binding.resource_id = resource.id
          JOIN haku_v1.displays AS display ON display.id = binding.display_id AND display.active_revision_id = binding.revision_id AND NOT display.archived
          WHERE resource.integration_id = integration.id AND resource.retired_at >= $3) AS "lostBindings"
      FROM haku_v1.integrations AS integration
      WHERE integration.enabled AND integration.retired_at IS NULL AND ${managedIntegrationSql('integration')}
        AND (integration.extension_id IS DISTINCT FROM $1 OR integration.id = ANY($2::uuid[]))
    `, [state.id, state.watchHealthy, new Date(updatedAt)])
    const broken = (status: string) => status === 'offline' || status === 'incompatible' || status === 'invalidCredentials'
    const ours = rows.filter(item => item.ours)
    const others = rows.filter(item => !item.ours)
    if (!ours.length) return
    const allDown = ours.every(item => broken(item.status)) && (!others.length || others.some(item => item.status === 'ready'))
    let misbehaving = false
    for (const item of ours) {
      if (item.lostBindings > 0) misbehaving = true
      const counters = await health?.(item.id)
      if (!counters) continue
      if (counters.rejectedReports - (rejectedAtUpdate.get(item.id) ?? 0) > rejectedReportLimit) misbehaving = true
      if (counters.budgetHits >= budgetHitLimit) misbehaving = true
    }
    if (!allDown && !misbehaving) return
    const audit = systemAudit()
    const result = await inV1Transaction(pool, async db => {
      const rolled = await rollbackExtension(db, state.id, state.activeVersion)
      await db.query(`
        UPDATE haku_v1.extensions SET watch_until = NULL, watch_from_version = NULL, watch_healthy = '{}',
          skipped_versions = (SELECT array_agg(DISTINCT version) FROM unnest(array_append(skipped_versions, $2)) AS version)
        WHERE id = $1
      `, [state.id, state.activeVersion])
      await db.query('INSERT INTO haku_v1.extension_update_events (extension_id, kind, from_version, to_version, at) VALUES ($1, $2, $3, $4, $5)',
        [state.id, 'rolledBack', state.activeVersion, rolled.extension.activeVersion, new Date(now())])
      await recordAudit(db, audit, 'extension.rollback', [state.id])
      return rolled
    })
    for (const id of state.watchHealthy) rejectedAtUpdate.delete(id)
    notify(result)
    changed(state.id)
  }

  /** Checks each extension that this Haku can't draw, and updates it at once when it may update on its own. */
  async function updateOutdated(at: Date) {
    const { rows } = await pool.query<{ id: string }>(`
      SELECT extension.id FROM haku_v1.extensions AS extension
      WHERE ${outdatedSql} AND NOT extension.bundled AND extension.active_version NOT LIKE '%+%'
        AND (extension.next_check_at IS NULL OR extension.next_check_at <= $1) ORDER BY extension.id
    `, [at])
    for (const { id } of rows) await check(id)
    if (!autoApply) return
    const { rows: ready } = await pool.query<{ id: string }>(`
      SELECT extension.id FROM ${updateFrom}
      WHERE ${outdatedSql} AND extension.candidate_version IS NOT NULL AND extension.candidate_waiting IS NULL AND ${effectivePolicySql} = 'automatic'
      ORDER BY extension.id
    `)
    // One that GitHub can't serve right now doesn't keep the others waiting; the next pass tries it again.
    for (const { id } of ready) await apply(id).catch(error => { if (!(error instanceof V1Problem)) throw error })
  }

  /** One pass: outdated extensions, a due check, the watches, and at most one automatic update. Runs once a minute; never overlaps. */
  async function tick() {
    if (running) return running
    running = (async () => {
      const at = new Date(now())
      if (!startedReading) {
        startedReading = true
        await readWaiting()
      }
      if (at.getTime() >= blocksReadAt + blocksEveryMs) await syncBlocks()
      await updateOutdated(at)
      const { rows: [due] } = await pool.query<{ id: string }>(`
        SELECT id FROM haku_v1.extensions WHERE active_version IS NOT NULL AND NOT bundled AND active_version NOT LIKE '%+%' AND (next_check_at IS NULL OR next_check_at <= $1)
        ORDER BY next_check_at NULLS FIRST LIMIT 1
      `, [at])
      if (due) await check(due.id)
      const { rows: watched } = await pool.query<UpdateRow>(`SELECT ${updateFields} FROM ${updateFrom} WHERE extension.watch_until IS NOT NULL AND extension.active_version IS NOT NULL`)
      for (const state of watched) await watch(state)
      if (!autoApply) return
      const { rows: [household] } = await pool.query<{ timeZone: string | null }>('SELECT time_zone AS "timeZone" FROM haku_v1.household_settings WHERE singleton')
      if (!inQuietWindow(at.getTime(), household?.timeZone ?? null)) return
      const { rows: [ready] } = await pool.query<{ id: string }>(`
        SELECT extension.id FROM ${updateFrom}
        WHERE extension.active_version IS NOT NULL AND extension.candidate_version IS NOT NULL AND extension.candidate_waiting IS NULL
          AND extension.watch_until IS NULL AND extension.candidate_seen_at <= $1
          AND ${effectivePolicySql} = 'automatic'
          AND NOT extension.candidate_version = ANY(extension.skipped_versions)
        ORDER BY extension.candidate_seen_at LIMIT 1
      `, [new Date(at.getTime() - coolingOffMs)])
      if (ready) await apply(ready.id)
    })().finally(() => { running = undefined })
    return running
  }

  /** Skips a version: it isn't offered or applied until a newer one comes, unless the Owner takes the skip back. */
  async function skip(db: Pick<Pool, 'query'>, id: string, version: string) {
    await db.query(`
      UPDATE haku_v1.extensions SET skipped_versions = (
          SELECT COALESCE(array_agg(DISTINCT kept ORDER BY kept), '{}') FROM unnest(array_append(skipped_versions, $2)) AS kept),
        candidate_version = CASE WHEN candidate_version = $2 THEN NULL ELSE candidate_version END,
        candidate_commit = CASE WHEN candidate_version = $2 THEN NULL ELSE candidate_commit END,
        candidate_digest = CASE WHEN candidate_version = $2 THEN NULL ELSE candidate_digest END,
        candidate_seen_at = CASE WHEN candidate_version = $2 THEN NULL ELSE candidate_seen_at END,
        candidate_waiting = CASE WHEN candidate_version = $2 THEN NULL ELSE candidate_waiting END,
        next_check_at = NULL
      WHERE id = $1
    `, [id, version])
  }

  /** After the Owner switches releases: a candidate that isn't newer goes, and so does any watch. Null for a test build. */
  async function afterOwnerChange(db: Pick<Pool, 'query'>, id: string, active: string | null) {
    const { rows: [state] } = await db.query<{ candidate: string | null }>('SELECT candidate_version AS candidate FROM haku_v1.extensions WHERE id = $1', [id])
    const keep = active !== null && state?.candidate && isNewerVersion(state.candidate, active)
    await db.query(`
      UPDATE haku_v1.extensions SET watch_until = NULL, watch_from_version = NULL, watch_healthy = '{}', next_check_at = NULL
        ${keep ? '' : ', candidate_version = NULL, candidate_commit = NULL, candidate_digest = NULL, candidate_seen_at = NULL, candidate_waiting = NULL'}
      WHERE id = $1
    `, [id])
  }

  /** Starts the once-a-minute pass. Returns a stop function. */
  function start(intervalMs = 60_000, report: (error: unknown) => void = () => {}) {
    let stopped = false
    const run = () => { if (!stopped) void tick().catch(report) }
    // The first pass waits a little, so connections can come back after a restart before any watch judges them.
    const first = setTimeout(run, Math.min(intervalMs, 2 * 60_000))
    const timer = setInterval(run, intervalMs)
    first.unref()
    timer.unref()
    return async () => {
      stopped = true
      clearTimeout(first)
      clearInterval(timer)
      await running?.catch(() => undefined)
    }
  }

  return { target, wideningFor, testBuildWidening, check, apply, tick, skip, afterOwnerChange, start, changed, lock: lockExtensions }
}

export type ExtensionUpdates = ReturnType<typeof createExtensionUpdates>
