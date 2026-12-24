import { compareVersions, extensionVersionSchema, isNewerVersion } from '@haku/contracts'
import type { V1AboutReleases } from '@haku/contracts'
import { z } from 'zod'
import { plainText } from '../extensions/release-notes.ts'
import { HttpReadError, readHttpJson } from '../integrations/bounded-http.ts'

const repositoryUrl = 'https://github.com/satorusaka/Haku'
const releasesUrl = new URL('https://api.github.com/repos/satorusaka/Haku/releases?per_page=30')
const refreshAfter = 6 * 60 * 60 * 1000
const retryAfter = 15 * 60 * 1000
const maxNotes = 6
const maxNoteLength = 200

const releaseResponse = z.array(z.object({
  tag_name: z.string().max(256), draft: z.boolean(), prerelease: z.boolean(),
  published_at: z.iso.datetime().nullable(), body: z.string().nullish(),
})).max(100)

type Release = { version: string; prerelease: boolean; publishedAt: string | null; url: string; notes: string[]; moreNotes: number }

/** The version a build or tag names, without its leading `v`; undefined for a source build such as `dev`. */
function releasedVersion(name: string) {
  const version = extensionVersionSchema.safeParse(name.replace(/^v/, ''))
  return version.success ? version.data : undefined
}

/**
 * The list under a release's "What's new" heading (or GitHub's generated "What's Changed"), as plain text. Notes
 * without one, such as a list of image digests, give nothing. About shows the first few and counts the rest.
 */
export function releaseHighlights(body: string) {
  const lines = body.split(/\r?\n/)
  const start = lines.findIndex(line => /^#{1,6}\s+what[’']?s (?:new|changed)\s*$/i.test(line))
  const notes: string[] = []
  if (start < 0) return { notes, moreNotes: 0 }
  for (const line of lines.slice(start + 1)) {
    if (/^#{1,6}\s/.test(line)) break
    const item = /^[-*]\s+(.+)$/.exec(line)?.[1]
    if (!item) continue
    const text = plainText(item)
    if (text) notes.push(shorten(text))
  }
  return { notes: notes.slice(0, maxNotes), moreNotes: Math.max(0, notes.length - maxNotes) }
}

/** A long note ends at a whole word, with an ellipsis. */
function shorten(text: string) {
  return text.length <= maxNoteLength ? text : text.slice(0, maxNoteLength).replace(/[\s,.;:]*\s\S*$/, '').slice(0, maxNoteLength - 1) + '…'
}

/**
 * Haku's own releases, read from GitHub at most every six hours, and only while someone has Studio open or a widget
 * shows Haku's updates (HAK-607). The request says nothing about this server. When GitHub can't be read, the last list
 * stays in use. `checkedAt` is when GitHub last answered.
 */
export function createReleaseCheck(build: string, read = (signal: AbortSignal): Promise<unknown> => readHttpJson(releasesUrl, {
  limit: 1024 * 1024, signal, headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Haku' },
})) {
  const current = releasedVersion(build)
  let known: Release[] | undefined
  let nextRead = 0
  let readAt: Date | null = null
  let reading: Promise<void> | undefined

  async function refresh() {
    try {
      const listed = releaseResponse.parse(await read(AbortSignal.timeout(5000)))
      known = listed.flatMap(item => {
        const version = item.tag_name.startsWith('v') ? releasedVersion(item.tag_name) : undefined
        return version && !item.draft ? [{
          version, prerelease: item.prerelease, publishedAt: item.published_at,
          url: `${repositoryUrl}/releases/tag/${encodeURIComponent(item.tag_name)}`, ...releaseHighlights(item.body ?? ''),
        }] : []
      }).sort((left, right) => compareVersions(left.version, right.version))
      readAt = new Date()
      nextRead = readAt.getTime() + refreshAfter
    } catch (error) {
      nextRead = Math.max(Date.now() + retryAfter, error instanceof HttpReadError ? error.retryAt ?? 0 : 0)
    }
  }

  return Object.assign(async (): Promise<V1AboutReleases> => {
    if (Date.now() >= nextRead) await (reading ??= refresh().finally(() => { reading = undefined }))
    const present = (release: Release | undefined) => release
      ? { version: release.version, publishedAt: release.publishedAt, url: release.url, notes: release.notes, moreNotes: release.moreNotes } : null
    if (!known) return { status: 'unknown', running: null, latest: null }
    // Prereleases are offered only to a server that already runs one, or while there is nothing else.
    const stable = known.filter(release => !release.prerelease)
    const latest = (current?.includes('-') || !stable.length ? known : stable)[0]
    return {
      status: !current ? 'source' : latest && isNewerVersion(latest.version, current) ? 'available' : 'current',
      running: present(known.find(release => release.version === current)), latest: present(latest),
    }
  }, { checkedAt: () => readAt })
}
