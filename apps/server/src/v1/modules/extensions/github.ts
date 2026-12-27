import { compareVersions, extensionRepositorySchema, extensionVersionSchema, isNewerVersion, v1CommunityCatalogSchema, v1ExtensionCatalogSchema } from '@haku/contracts'
import { blockReason } from './blocked.ts'
import type { CatalogBlock } from './blocked.ts'
import type { V1ReleaseNote } from '@haku/contracts'
import { z } from 'zod'
import { V1Problem } from '../../problem.ts'
import { HttpReadError, readHttpBytes, readHttpJson } from '../integrations/bounded-http.ts'
import { ExtensionReleaseError, manifestMaxBytes, manifestPath, readIconFile, readManifest, releaseCompatibility, sha256, validateExtensionRelease } from '@haku/extension-host/release'
import { createIconCache, drawIcon, withDrawnIcon } from './icons.ts'
import { releaseNotes } from './release-notes.ts'

const commitSha = z.string().regex(/^[a-f0-9]{40}$/)
const gitObject = z.object({ type: z.enum(['tag', 'commit']), sha: commitSha })
const repositoryResponse = z.object({ id: z.int().positive(), full_name: z.string(), private: z.literal(false), default_branch: z.string().min(1).max(255) })
const refreshAfter = 5 * 60 * 1000
// A repository's id and default branch rarely change, and each lookup is an API call.
const repositoryRetainedFor = 60 * 60 * 1000
const retainCatalogFor = 24 * 60 * 60 * 1000
const releaseListSize = 10
const summaryRetainedFor = 60 * 60 * 1000
/** Refresh in Discover reads again only what is older than this, so repeated presses can't use up GitHub's limit (HAK-601). */
const refreshedFor = 60 * 1000
// GitHub lists releases by date, so read more than are shown: a run of prereleases or backports can't hide the newest stable.
const releaseReadSize = 30
const compatibilityRetainedFor = 24 * 60 * 60 * 1000
const releaseResponse = z.array(z.object({
  tag_name: z.string().max(256), draft: z.boolean(), prerelease: z.boolean(), published_at: z.iso.datetime().nullable(),
  body: z.string().nullish(),
})).max(100)

type Compatibility = ReturnType<typeof releaseCompatibility>['compatibility'] | 'unknown'
export type ExtensionReleaseSummary = {
  version: string; publishedAt: string | null; prerelease: boolean; compatibility: Compatibility; needsHaku: string | null
  notes: V1ReleaseNote[]
}

type ExtensionSummary = Pick<Awaited<ReturnType<typeof validateExtensionRelease>>, 'manifest' | 'widgets' | 'capabilities'>

/**
 * Reads GitHub's REST API, which allows 60 unauthenticated requests an hour for each public IP address, shared by
 * everything on the network (HAK-374). `token`, when there is one, raises that to the signed-in account's limit.
 */
export type GitHubReader = (path: string, limit: number, signal: AbortSignal, token?: string) => Promise<unknown>
/** Reads one file of a public repository at a ref from raw.githubusercontent.com, which the API limit doesn't count. */
export type GitHubRawReader = (repository: string, ref: string, path: string, limit: number, signal: AbortSignal) => Promise<Buffer>

const readGitHub: GitHubReader = (path, limit, signal, token) => readHttpJson(new URL('https://api.github.com' + path), {
  limit, signal, headers: {
    Accept: 'application/vnd.github+json', 'User-Agent': 'Haku-Extensions', ...(token ? { Authorization: 'Bearer ' + token } : {}),
  },
})

const readRaw: GitHubRawReader = (repository, ref, path, limit, signal) => readHttpBytes(
  new URL('https://raw.githubusercontent.com/' + repository + '/' + encodeURIComponent(ref) + '/' + path.split('/').map(encodeURIComponent).join('/')),
  { limit, signal, headers: { 'User-Agent': 'Haku-Extensions' } },
)

export function parseRepositoryUrl(input: string) {
  const match = /^https:\/\/github\.com\/([^/?#]+\/[^/?#]+)\/?$/i.exec(input)
  const repository = extensionRepositorySchema.safeParse(match?.[1].toLowerCase())
  if (!repository.success) throw new V1Problem(400, 'INVALID_EXTENSION_REPOSITORY', 'Bad Request')
  return repository.data
}

/** The catalog `HAKU_EXTENSION_CATALOG` names: Haku's own when it's empty, and none when it's `off` (HAK-715). */
export function catalogRepository(setting = '') {
  const value = setting.trim()
  if (value.toLowerCase() === 'off') return undefined
  return parseRepositoryUrl(value || 'https://github.com/satorusaka/haku-extension-catalog')
}

/** The community catalog `HAKU_COMMUNITY_CATALOG` names, in the same way (HAK-763). */
export const communityRepository = (setting = '') => catalogRepository(setting.trim() || 'https://github.com/satorusaka/haku-community-catalog')

const invalidSource = () => new V1Problem(422, 'INVALID_EXTENSION_SOURCE', 'Unprocessable Content')
const unavailable = () => new V1Problem(503, 'EXTENSION_CATALOG_UNAVAILABLE', 'Service Unavailable')
/** GitHub's limit for this server's address is used up until `retryAt` (HAK-374): not an outage, and not for long. */
const rateLimited = (retryAt: number, githubConnected: boolean) => new V1Problem(429, 'GITHUB_RATE_LIMITED', 'Too Many Requests',
  Math.max(1, Math.ceil((retryAt - Date.now()) / 1000)), { retryAt: new Date(retryAt).toISOString(), githubConnected })

/** A failed release check as a problem that says which file was wrong. */
export function releaseProblem(error: unknown) {
  if (!(error instanceof ExtensionReleaseError)) return error
  const details = error.artifact ? { artifact: error.artifact } : error.issues ? { issues: error.issues }
    : error.needsHaku ? { needsHaku: error.needsHaku } : undefined
  return new V1Problem(422, error.code, 'Unprocessable Content', undefined, details)
}

export type GitHubExtensionOptions = {
  /** This server's version, which a release's `haku` line is compared with. */
  serverVersion?: string
  officialRepository?: string
  communityRepository?: string
  read?: GitHubReader
  raw?: GitHubRawReader
  /** The token of a GitHub account the Owner connected, if any, sent only to api.github.com. */
  token?: () => string | undefined | Promise<string | undefined>
  /** GitHub refused `token` (401): Haku forgets it and reads anonymously from then on. */
  tokenRejected?: (token: string) => void | Promise<void>
}

type Catalog = { items: CatalogEntry[]; blocked: CatalogBlock[] }
type CatalogEntry = { repository: string; title: string; version: string; commit: string; manifestDigest: string; author?: string; description?: string }
export type CatalogStatus = 'unconfigured' | 'ready' | 'stale' | 'unavailable'

/** A catalog cached for five minutes, and kept for a day while GitHub doesn't answer. `fresh` reads it again so a moved pin shows at once. */
function createCatalog(repository: string | undefined, load: (repository: string) => Promise<Catalog>) {
  let cache: { time: number; value: Catalog } | undefined
  let nextRefresh = 0
  let refresh: Promise<Catalog | undefined> | undefined
  return async function browse(fresh = false): Promise<{ status: CatalogStatus } & Catalog> {
    if (!repository) return { status: 'unconfigured', items: [], blocked: [] }
    if (!fresh && cache && Date.now() < cache.time + refreshAfter) return { status: 'ready', ...cache.value }
    if (!refresh && (fresh || Date.now() >= nextRefresh)) {
      nextRefresh = Date.now() + 30000
      refresh = load(repository).then(value => {
        cache = { value, time: Date.now() }
        return value
      }).catch(() => undefined).finally(() => { refresh = undefined })
    }
    const read = await refresh
    if (read) return { status: 'ready', ...read }
    if (cache && Date.now() < cache.time + retainCatalogFor) return { status: 'stale', ...cache.value }
    return { status: 'unavailable', items: [], blocked: [] }
  }
}

/**
 * Reads extension catalogs and releases from GitHub. File contents (the catalog, manifests and release files) come from
 * raw.githubusercontent.com; only what has no other source uses the rate-limited API: a repository's id, its release
 * list and a tag's commit, each cached. While the API is rate-limited no further API call is made until it resets.
 */
export function createGitHubExtensions({ serverVersion = 'dev', officialRepository, communityRepository, read = readGitHub, raw = readRaw, token, tokenRejected }: GitHubExtensionOptions = {}) {
  let active = 0
  const releaseLists = new Map<string, { time: number; value: ExtensionReleaseSummary[] }>()
  const compatibilities = new Map<string, { time: number; value: ReturnType<typeof releaseCompatibility> }>()
  const repositories = new Map<string, { time: number; value: { repository: string; githubId: string; branch: string } }>()
  const icons = createIconCache()
  const summaries = new Map<string, { time: number; version?: string; value: ExtensionSummary }>()
  let lastSummary: Promise<unknown> = Promise.resolve()
  const tagCommits = new Map<string, { time: number; value: string }>()
  // When GitHub takes requests again, separately for anonymous reads and a connected account's: they have their own limits.
  const limitedUntil = { anonymous: 0, account: 0 }

  async function bounded<T>(operation: (signal: AbortSignal) => Promise<T>): Promise<T> {
    if (active >= 2) throw new V1Problem(429, 'TRY_LATER', 'Too Many Requests', 2)
    active++
    try { return await operation(AbortSignal.timeout(15000)) }
    finally { active-- }
  }

  function failure(error: unknown, githubConnected = false) {
    if (error instanceof HttpReadError && error.retryAt) return rateLimited(error.retryAt, githubConnected)
    if (error instanceof HttpReadError && [301, 302, 307, 308, 404].includes(error.status ?? 0)) return invalidSource()
    return unavailable()
  }

  async function get(path: string, limit: number, signal: AbortSignal, useToken = true): Promise<unknown> {
    const current = useToken ? await token?.() || undefined : undefined
    const scope = current ? 'account' : 'anonymous'
    if (Date.now() < limitedUntil[scope]) throw rateLimited(limitedUntil[scope], Boolean(current))
    if (signal.aborted) throw unavailable()
    try { return await read(path, limit, signal, current) }
    catch (error) {
      if (current && error instanceof HttpReadError && error.status === 401) {
        // A revoked or expired token: forget it and read as before it was connected.
        await tokenRejected?.(current)
        return get(path, limit, signal, false)
      }
      if (error instanceof HttpReadError && error.retryAt) limitedUntil[scope] = error.retryAt
      throw failure(error, Boolean(current))
    }
  }

  /** A value cached for `retainFor`, read again once it is older or when `fresh`. */
  async function cached<T>(cache: Map<string, { time: number; value: T }>, key: string, retainFor: number, load: () => Promise<T>, fresh = false) {
    const known = cache.get(key)
    if (!fresh && known && Date.now() < known.time + retainFor) return known.value
    const value = await load()
    cache.set(key, { time: Date.now(), value })
    return value
  }

  function repo(repository: string, signal: AbortSignal, fresh = false) {
    return cached(repositories, repository, repositoryRetainedFor, async () => {
      const result = repositoryResponse.safeParse(await get('/repos/' + repository, 64 * 1024, signal))
      if (!result.success || result.data.full_name.toLowerCase() !== repository) throw invalidSource()
      return { repository, githubId: String(result.data.id), branch: result.data.default_branch }
    }, fresh)
  }

  async function contents(repository: string, ref: string, path: string, limit: number, signal: AbortSignal) {
    if (signal.aborted) throw unavailable()
    try { return await raw(repository, ref, path, limit, signal) }
    catch (error) {
      if (error instanceof HttpReadError && error.code === 'incompatible') throw invalidSource()
      throw failure(error)
    }
  }

  // HEAD is the default branch, so reading a catalog makes no API call.
  async function catalogFile(repository: string, path: string, limit: number) {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await contents(repository, 'HEAD', path, limit, AbortSignal.timeout(15000))))
  }
  function eachOnce(entries: CatalogEntry[] | undefined) {
    if (!entries || new Set(entries.map(item => item.repository)).size !== entries.length) throw invalidSource()
    return entries
  }
  const browseOfficial = createCatalog(officialRepository, async repository => ({ blocked: [],
    items: eachOnce(v1ExtensionCatalogSchema.safeParse(await catalogFile(repository, 'haku-catalog.json', 32 * 1024)).data?.repositories) }))
  // A blocked release isn't listed, even while its entry is still there.
  const browseCommunity = createCatalog(communityRepository, async repository => {
    const { extensions, blocked = [] } = v1CommunityCatalogSchema.safeParse(await catalogFile(repository, 'haku-community.json', 512 * 1024)).data ?? {}
    return { items: eachOnce(extensions).filter(item => !blockReason(blocked, item.repository, item.version)), blocked }
  })

  const api = {
    /** Adding a source records the repository's id, so it reads GitHub again rather than a cached lookup. */
    lookupRepository: (repository: string) => bounded(signal => repo(repository, signal, true)),
    /**
     * The release to offer: the newest compatible one, a stable release unless `current` is itself a prerelease, and,
     * given `current`, only one newer than it and not `skipped` (null when there's none). Without `current`, when no listed release can
     * run here, the newest stable one, so staging it explains why.
     */
    async newestRelease(repository: string, current?: string, skipped: string[] = [], fresh = false) {
      const items = await api.releases(repository, fresh)
      const prerelease = Boolean(current?.includes('-'))
      const offered = items.filter(item => (prerelease || !item.prerelease) && (!current || isNewerVersion(item.version, current))
        && !skipped.includes(item.version))
      const found = offered.find(item => item.compatibility === 'compatible') ?? (current ? undefined : offered[0])
      if (!found && !current) throw invalidSource()
      return found?.version ?? null
    },
    /**
     * The newest tagged releases with whether each can run on this server (K11). Reads only each manifest; a release
     * GitHub didn't answer for is `unknown` rather than failing the list.
     */
    releases(repository: string, fresh = false) {
      const before = releaseLists.get(repository)
      if (!fresh && before && Date.now() < before.time + refreshAfter) return Promise.resolve(before.value)
      return bounded(async signal => {
        let response
        try { response = await get('/repos/' + repository + '/releases?per_page=' + releaseReadSize, 1024 * 1024, signal) }
        catch (error) {
          // A list GitHub won't give now is still worth showing as it was.
          if (before && error instanceof V1Problem && error.code !== 'INVALID_EXTENSION_SOURCE') return before.value
          throw error
        }
        const listed = releaseResponse.safeParse(response)
        if (!listed.success) throw invalidSource()
        const tagged = listed.data.flatMap(release => {
          const version = extensionVersionSchema.safeParse(release.tag_name.startsWith('v') ? release.tag_name.slice(1) : undefined)
          return !release.draft && version.success ? [{ version: version.data, publishedAt: release.published_at, prerelease: release.prerelease, notes: releaseNotes(release.body ?? '') }] : []
        }).sort((left, right) => compareVersions(left.version, right.version))
        // When there are too many, the oldest prereleases go first, so a run of them can't push stable releases off.
        const dropped = new Set(tagged.filter(release => release.prerelease).slice(Math.max(0, releaseListSize - tagged.filter(release => !release.prerelease).length)))
        const kept = tagged.filter(release => !dropped.has(release)).slice(0, releaseListSize)
        const items: ExtensionReleaseSummary[] = []
        for (const release of kept) {
          const key = repository + '@' + release.version
          let known = compatibilities.get(key)
          if (!known || Date.now() >= known.time + compatibilityRetainedFor) {
            try {
              const bytes = await contents(repository, 'v' + release.version, manifestPath, manifestMaxBytes, signal)
              known = { time: Date.now(), value: releaseCompatibility(bytes, repository, release.version, serverVersion) }
            } catch (error) {
              if (error instanceof V1Problem && error.code === 'GITHUB_RATE_LIMITED') throw error
              known = error instanceof V1Problem && error.code === 'INVALID_EXTENSION_SOURCE'
                ? { time: Date.now(), value: { compatibility: 'invalid', needsHaku: null } } : undefined
            }
            if (known) compatibilities.set(key, known)
          }
          items.push({ ...release, ...(known?.value ?? { compatibility: 'unknown', needsHaku: null }) })
        }
        if (items.every(item => item.compatibility !== 'unknown')) releaseLists.set(repository, { time: Date.now(), value: items })
        return items
      })
    },
    browseOfficial,
    browseCommunity,
    /** The catalog entry an extension from this origin follows. The Owner's own repositories have none. */
    async listed(repository: string, origin: 'official' | 'community', fresh = false) {
      const { status, items } = await (origin === 'official' ? browseOfficial : browseCommunity)(fresh)
      if (status === 'unavailable') throw new V1Problem(503, 'EXTENSION_CATALOG_UNAVAILABLE', 'Service Unavailable')
      return items.find(item => item.repository === repository)
    },
    /** Refuses a community release that is blocked. */
    async refuseBlocked(repository: string, version: string) {
      const reason = blockReason((await browseCommunity()).blocked, repository, version)
      if (reason) throw new V1Problem(409, 'EXTENSION_BLOCKED', 'Conflict', undefined, { reason })
    },
    /**
     * A release's own icon, drawn by this server, when its file has this digest. It reads only raw files, one icon at
     * a time, so it takes nothing from GitHub's API limit or from the reads an install or update check needs.
     */
    icon(repository: string, version: string, digest: string) {
      return icons([repository, version, digest].join('\n'), async () => {
        const signal = AbortSignal.timeout(15000)
        const load = (path: string, limit: number) => contents(repository, 'v' + version, path, limit, signal)
        try {
          const { iconFile } = readManifest(await load(manifestPath, manifestMaxBytes), repository, version, serverVersion)
          if (iconFile?.sha256 !== digest) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
          return await drawIcon(await readIconFile(iconFile, load), iconFile.path)
        } catch (error) { throw releaseProblem(error) }
      })
    },
    /**
     * What a repository's release holds, for Discover: `version` for one in a catalog, else its newest. It is read from raw
     * files, one repository at a time, and kept for an hour, so a page of them hardly touches GitHub's API limit.
     * Never installed from: staging checks the release again at its commit.
     */
    summary(repository: string, version?: string, refresh = false) {
      const next = lastSummary.then(async () => {
        const known = summaries.get(repository)
        const same = known && known.version === version ? known : undefined
        if (same && Date.now() < same.time + (refresh ? refreshedFor : summaryRetainedFor)) return same.value
        try {
          const listedAt = releaseLists.get(repository)?.time ?? 0
          const wanted = version ?? (await api.newestRelease(repository, undefined, [], refresh && Date.now() >= listedAt + refreshedFor))!
          const signal = AbortSignal.timeout(15000)
          const load = (path: string, limit: number) => contents(repository, 'v' + wanted, path, limit, signal)
          const { manifest, widgets, capabilities } = await validateExtensionRelease(await load(manifestPath, manifestMaxBytes), repository, wanted, load, serverVersion)
          const value = { manifest, widgets, capabilities }
          summaries.set(repository, { time: Date.now(), version, value })
          return value
        } catch (error) {
          // What was read before is still worth showing while GitHub doesn't answer.
          if (same && error instanceof V1Problem && error.status !== 422) return same.value
          throw releaseProblem(error)
        }
      })
      lastSummary = next.catch(() => undefined)
      return next
    },
    stage(repository: string, version: string, approvedDigest?: string, readAgain = false) {
      return bounded(async signal => {
        // Installing (an approved digest) reads the repository and tag again: a repository recreated under the same
        // name, or a moved tag, must not install from what a preview cached. So does the update check.
        const fresh = readAgain || approvedDigest !== undefined
        const source = await repo(repository, signal, fresh)
        const tag = 'v' + version
        const commit = await cached(tagCommits, repository + '@' + tag, refreshAfter, async () => {
          const ref = z.object({ ref: z.literal('refs/tags/' + tag), object: gitObject }).safeParse(
            await get('/repos/' + repository + '/git/ref/tags/' + tag, 16 * 1024, signal))
          if (!ref.success) throw invalidSource()
          let object = ref.data.object
          for (let depth = 0; object.type === 'tag' && depth < 4; depth++) {
            const target = z.object({ object: gitObject }).safeParse(await get('/repos/' + repository + '/git/tags/' + object.sha, 16 * 1024, signal))
            if (!target.success) throw invalidSource()
            object = target.data.object
          }
          if (object.type !== 'commit') throw invalidSource()
          return object.sha
        }, fresh)
        const load = (path: string, limit: number) => contents(repository, commit, path, limit, signal)
        const manifest = await load(manifestPath, manifestMaxBytes)
        if (approvedDigest && sha256(manifest) !== approvedDigest) throw new V1Problem(409, 'EXTENSION_RELEASE_CHANGED', 'Conflict')
        // A catalog pins the commit and manifest digest of the version it checked (HAK-401). A tag moved since, or a
        // manifest rewritten, no longer matches: say so, and let the caller refuse it.
        const listed = (await browseOfficial()).items.find(item => item.repository === repository)
          ?? (await browseCommunity()).items.find(item => item.repository === repository)
        const pinned = listed?.version === version ? listed : undefined
        const pin = pinned ? (pinned.commit === commit && pinned.manifestDigest === sha256(manifest) ? 'match' as const : 'mismatch' as const) : null
        try { return { ...await withDrawnIcon(await validateExtensionRelease(manifest, repository, version, load, serverVersion)), source, commit, pin } }
        catch (error) { throw releaseProblem(error) }
      })
    },
  }
  return api
}

export type StagedExtension = Awaited<ReturnType<ReturnType<typeof createGitHubExtensions>['stage']>>
