import { extensionRepositorySchema, extensionVersionSchema, v1ExtensionCatalogSchema } from '@haku/contracts'
import { z } from 'zod'
import { V1Problem } from '../../problem.ts'
import { HttpReadError, readHttpJson } from '../integrations/bounded-http.ts'
import { ExtensionReleaseError, manifestMaxBytes, manifestPath, sha256, validateExtensionRelease } from './release.ts'

const commitSha = z.string().regex(/^[a-f0-9]{40}$/)
const gitObject = z.object({ type: z.enum(['tag', 'commit']), sha: commitSha })
const repositoryResponse = z.object({ id: z.int().positive(), full_name: z.string(), private: z.literal(false), default_branch: z.string().min(1).max(255) })
const file = z.object({ type: z.literal('file'), encoding: z.literal('base64'), size: z.int().nonnegative(), content: z.string() })
const refreshAfter = 5 * 60 * 1000
const retainCatalogFor = 24 * 60 * 60 * 1000

export type GitHubReader = (path: string, limit: number, signal: AbortSignal) => Promise<unknown>

const readGitHub: GitHubReader = (path, limit, signal) => readHttpJson(new URL('https://api.github.com' + path), {
  limit, signal, headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Haku-Extensions' },
})

export function parseRepositoryUrl(input: string) {
  const match = /^https:\/\/github\.com\/([^/?#]+\/[^/?#]+)\/?$/i.exec(input)
  const repository = extensionRepositorySchema.safeParse(match?.[1].toLowerCase())
  if (!repository.success) throw new V1Problem(400, 'INVALID_EXTENSION_REPOSITORY', 'Bad Request')
  return repository.data
}

const invalidSource = () => new V1Problem(422, 'INVALID_EXTENSION_SOURCE', 'Unprocessable Content')
const unavailable = () => new V1Problem(503, 'EXTENSION_CATALOG_UNAVAILABLE', 'Service Unavailable')

export function createGitHubExtensions(curatedRepository?: string, read: GitHubReader = readGitHub) {
  let cache: { time: number; value: Awaited<ReturnType<typeof curated>> } | undefined
  let nextRefresh = 0
  let refresh: Promise<Awaited<ReturnType<typeof curated>> | undefined> | undefined
  let active = 0

  async function bounded<T>(operation: (signal: AbortSignal) => Promise<T>): Promise<T> {
    if (active >= 2) throw new V1Problem(429, 'TRY_LATER', 'Too Many Requests', 2)
    active++
    try { return await operation(AbortSignal.timeout(15000)) }
    finally { active-- }
  }

  async function get(path: string, limit: number, signal: AbortSignal) {
    if (signal.aborted) throw unavailable()
    try { return await read(path, limit, signal) }
    catch (error) {
      if (error instanceof HttpReadError && [301, 302, 307, 308, 404].includes(error.status ?? 0)) throw invalidSource()
      throw unavailable()
    }
  }

  async function repo(repository: string, signal: AbortSignal) {
    const result = repositoryResponse.safeParse(await get('/repos/' + repository, 64 * 1024, signal))
    if (!result.success || result.data.full_name.toLowerCase() !== repository) throw invalidSource()
    return { repository, githubId: String(result.data.id), branch: result.data.default_branch }
  }

  async function contents(repository: string, ref: string, path: string, limit: number, signal: AbortSignal) {
    const result = file.safeParse(await get('/repos/' + repository + '/contents/' + path + '?ref=' + encodeURIComponent(ref),
      Math.ceil(limit * 1.5) + 8192, signal))
    if (!result.success || result.data.size > limit) throw invalidSource()
    const encoded = result.data.content.replace(/\n/g, '')
    const bytes = Buffer.from(encoded, 'base64')
    if (encoded !== bytes.toString('base64') || bytes.length !== result.data.size) throw invalidSource()
    return bytes
  }

  async function curated(repository: string, signal: AbortSignal) {
    const source = await repo(repository, signal)
    const data = await contents(repository, source.branch, 'haku-catalog.json', 32 * 1024, signal)
    const result = v1ExtensionCatalogSchema.safeParse(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data)))
    if (!result.success || new Set(result.data.repositories.map(item => item.repository)).size !== result.data.repositories.length) throw invalidSource()
    return result.data.repositories
  }

  return {
    lookupRepository: (repository: string) => bounded(signal => repo(repository, signal)),
    latestVersion(repository: string) {
      return bounded(async signal => {
        const response = z.object({ tag_name: z.string().startsWith('v'), draft: z.literal(false) }).safeParse(
          await get('/repos/' + repository + '/releases/latest', 64 * 1024, signal))
        const version = extensionVersionSchema.safeParse(response.success ? response.data.tag_name.slice(1) : undefined)
        if (!version.success) throw invalidSource()
        return version.data
      })
    },
    async browse() {
      if (!curatedRepository) return { curatedStatus: 'unconfigured', items: [] } as const
      if (cache && Date.now() < cache.time + refreshAfter) return { curatedStatus: 'ready', items: cache.value } as const
      if (!refresh && Date.now() >= nextRefresh) {
        const repository = curatedRepository
        nextRefresh = Date.now() + 30000
        refresh = bounded(signal => curated(repository, signal)).then(value => {
          cache = { value, time: Date.now() }
          return value
        }).catch(() => undefined).finally(() => { refresh = undefined })
      }
      const items = await refresh
      if (items) return { curatedStatus: 'ready', items } as const
      if (cache && Date.now() < cache.time + retainCatalogFor) return { curatedStatus: 'stale', items: cache.value } as const
      return { curatedStatus: 'unavailable', items: [] } as const
    },
    stage(repository: string, version: string, approvedDigest?: string) {
      return bounded(async signal => {
        const source = await repo(repository, signal)
        const tag = 'v' + version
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
        const commit = object.sha
        const load = (path: string, limit: number) => contents(repository, commit, path, limit, signal)
        const manifest = await load(manifestPath, manifestMaxBytes)
        if (approvedDigest && sha256(manifest) !== approvedDigest) throw new V1Problem(409, 'EXTENSION_RELEASE_CHANGED', 'Conflict')
        try { return { ...await validateExtensionRelease(manifest, repository, version, load), source, commit } }
        catch (error) {
          if (error instanceof ExtensionReleaseError) throw new V1Problem(422, error.code, 'Unprocessable Content')
          throw error
        }
      })
    },
  }
}

export type StagedExtension = Awaited<ReturnType<ReturnType<typeof createGitHubExtensions>['stage']>>
