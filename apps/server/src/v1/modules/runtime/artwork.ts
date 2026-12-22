import { createHash } from 'node:crypto'
import sharp from 'sharp'
import { HttpReadError } from '../integrations/bounded-http.ts'

// Media artwork for paired displays (HAK-132). A media report's artwork is the provider's own reference. Displays get
// a server path instead, versioned by that reference, and the server fetches the picture through the connection,
// re-encodes it as a small WebP and keeps it in memory. Displays never contact the provider.

export const artworkSize = 512
const maximumEntries = 64
const maximumBytes = 16 * 1024 * 1024
const retentionMs = 60 * 60 * 1000
const media = 'media.playback.v1'

export const artworkVersion = (reference: string) => createHash('sha256').update(reference).digest('hex').slice(0, 16)

/** Where a media resource's artwork is served from, given its version. */
export type ArtworkRoute = (resourceId: string, version: string) => string

/** The path a display loads a media resource's artwork from, with its pairing cookie. */
export const displayArtworkRoute: ArtworkRoute = (resourceId, version) => `/api/v1/runtime/media-artwork/${resourceId}?v=${version}`
/** The path Studio's editor preview loads artwork from, with a session that can edit the Space. */
export const spaceArtworkRoute = (spaceId: string): ArtworkRoute => (resourceId, version) =>
  `/api/v1/spaces/${spaceId}/media-artwork/${resourceId}?v=${version}`
/** The path the Owner's Overview loads artwork from. */
export const ownerArtworkRoute: ArtworkRoute = (resourceId, version) => `/api/v1/owner/media-artwork/${resourceId}?v=${version}`

/** The path a display loads a media resource's artwork from. */
export const artworkPath = (resourceId: string, reference: string, route: ArtworkRoute = displayArtworkRoute) =>
  route(resourceId, artworkVersion(reference))

/**
 * A media report as a display (or Studio) sees it: artwork becomes a server path when the connection can serve it
 * (Home Assistant today), and null otherwise. The route decides who may load it: a display, or a Studio session.
 */
export function displayReport(capability: string, value: unknown, resourceId: string, servesArtwork: boolean, route: ArtworkRoute = displayArtworkRoute) {
  if (capability !== media || typeof value !== 'object' || value === null || !('artwork' in value)) return value
  const reference = value.artwork
  return { ...value, artwork: servesArtwork && typeof reference === 'string' && reference ? artworkPath(resourceId, reference, route) : null }
}

/** Decodes a provider picture and makes the WebP a display shows; undefined when it isn't a usable image. */
export async function renderArtwork(input: Buffer) {
  try {
    return await sharp(input, { limitInputPixels: 40_000_000, failOn: 'error' })
      .rotate()
      .resize({ width: artworkSize, height: artworkSize, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80, effort: 4 })
      .toBuffer()
  } catch {
    return undefined
  }
}

/** Why a fetch failed, for the log. Never the error's own message, which could carry an address. */
function failureReason(error: unknown) {
  if (!(error instanceof HttpReadError)) return 'fetch failed'
  return error.code === 'httpStatus' ? 'HTTP ' + error.status : error.code
}

type Fetch = (reference: string, signal: AbortSignal) => Promise<Buffer | undefined>

/**
 * Rendered artwork by resource and reference: at most 64 pictures and 16 MB, each kept for an hour after its last use.
 * Requests for a picture already being fetched share that fetch. A failure isn't kept, so the next request fetches again;
 * `onFailure` hears of each picture's failure once per reason, however often displays ask.
 */
export function createArtworkCache(now = () => performance.now(), onFailure?: (resourceId: string, reason: string) => void) {
  const entries = new Map<string, { data: Buffer; usedAt: number }>()
  const loading = new Map<string, Promise<Buffer | undefined>>()
  const failures = new Map<string, string>()
  let bytes = 0

  /** A resource's last failure is remembered until another of its pictures or reasons fails, or one loads. */
  function failed(resourceId: string, reference: string, reason: string) {
    const failure = reference + '\n' + reason
    if (failures.get(resourceId) === failure) return
    failures.set(resourceId, failure)
    onFailure?.(resourceId, reason)
  }

  function drop(key: string) {
    const entry = entries.get(key)
    if (!entry) return
    bytes -= entry.data.length
    entries.delete(key)
  }

  return {
    async get(resourceId: string, reference: string, fetch: Fetch, signal: AbortSignal) {
      const key = resourceId + '\n' + reference
      const cached = entries.get(key)
      if (cached && now() - cached.usedAt < retentionMs) {
        entries.delete(key)
        entries.set(key, { data: cached.data, usedAt: now() })
        return cached.data
      }
      drop(key)
      let pending = loading.get(key)
      if (!pending) {
        pending = (async () => {
          let original
          try {
            original = await fetch(reference, signal)
          } catch (error) {
            failed(resourceId, reference, failureReason(error))
            return undefined
          }
          if (!original) {
            failed(resourceId, reference, 'not available from the connection')
            return undefined
          }
          const data = await renderArtwork(original)
          if (!data) {
            failed(resourceId, reference, `not a readable image (${original.length} bytes)`)
            return undefined
          }
          failures.delete(resourceId)
          for (const [old, entry] of entries) {
            if (entries.size < maximumEntries && bytes + data.length <= maximumBytes && now() - entry.usedAt < retentionMs) break
            drop(old)
          }
          entries.set(key, { data, usedAt: now() })
          bytes += data.length
          return data
        })().finally(() => loading.delete(key))
        loading.set(key, pending)
      }
      return pending
    },
    get size() { return { entries: entries.size, bytes } },
  }
}
