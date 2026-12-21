import { createHash } from 'node:crypto'
import sharp from 'sharp'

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

/**
 * Whether a connection (`integration`, a haku_v1.integrations row) can serve media artwork: Home Assistant and
 * extension runtime modules fetch it through their session. One rule for snapshots, Studio's resources and the
 * artwork routes, so a report never names artwork its route then refuses (HAK-504).
 */
export const servesArtworkSql = `(integration.kind = 'home-assistant' OR integration.endpoint LIKE 'haku-runtime://%')`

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

type Fetch = (reference: string, signal: AbortSignal) => Promise<Buffer | undefined>

/**
 * Rendered artwork by resource and reference: at most 64 pictures and 16 MB, each kept for an hour after its last use.
 * Requests for a picture already being fetched share that fetch.
 */
export function createArtworkCache(now = () => performance.now()) {
  const entries = new Map<string, { data: Buffer; usedAt: number }>()
  const loading = new Map<string, Promise<Buffer | undefined>>()
  let bytes = 0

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
          const original = await fetch(reference, signal).catch(() => undefined)
          const data = original && await renderArtwork(original)
          if (!data) return undefined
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
