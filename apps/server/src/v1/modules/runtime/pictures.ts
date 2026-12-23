import { createHash } from 'node:crypto'
import sharp from 'sharp'
import type { V2ValueSchema } from '@haku/contracts'
import { HttpReadError } from '../integrations/bounded-http.ts'

// Pictures in reports, for paired displays (HAK-132, HAK-606). A report's picture field (`format: 'picture'`), such as a media
// player's artwork, is the provider's own reference. Displays get a server path instead, versioned by that reference, and
// the server fetches the picture through the connection, re-encodes it as a small WebP and keeps it in memory. Displays
// never contact the provider.

export const pictureSize = 512
const maximumEntries = 256
const maximumBytes = 32 * 1024 * 1024
const retentionMs = 60 * 60 * 1000

export const pictureVersion = (reference: string) => createHash('sha256').update(reference).digest('hex').slice(0, 16)

/** Where a resource's picture is served from, given its version. */
export type PictureRoute = (resourceId: string, version: string) => string

/** The path a display loads a resource's picture from, with its pairing cookie. */
export const displayPictureRoute: PictureRoute = (resourceId, version) => `/api/v1/runtime/pictures/${resourceId}?v=${version}`
/** The path Studio's editor preview loads pictures from, with a session that can edit the Space. */
export const spacePictureRoute = (spaceId: string): PictureRoute => (resourceId, version) =>
  `/api/v1/spaces/${spaceId}/pictures/${resourceId}?v=${version}`
/** The path the Owner's Overview loads pictures from. */
export const ownerPictureRoute: PictureRoute = (resourceId, version) => `/api/v1/owner/pictures/${resourceId}?v=${version}`

const pictured = new WeakMap<V2ValueSchema, boolean>()
/** Whether a schema has a picture field anywhere in it. */
function hasPictures(schema: V2ValueSchema): boolean {
  let known = pictured.get(schema)
  if (known === undefined) {
    known = schema.type === 'string' ? schema.format === 'picture'
      : schema.type === 'array' ? hasPictures(schema.items)
      : schema.type === 'map' ? hasPictures(schema.values)
      : schema.type === 'object' && Object.values(schema.properties).some(hasPictures)
    pictured.set(schema, known)
  }
  return known
}

/** A copy of the value with each picture's reference replaced. A value without picture fields is returned as it is. */
function replacePictures(schema: V2ValueSchema, value: unknown, replace: (reference: string) => string | null): unknown {
  if (value === null || value === undefined || !hasPictures(schema)) return value
  if (schema.type === 'string') return typeof value === 'string' && value ? replace(value) : null
  if (schema.type === 'array') return Array.isArray(value) ? value.map(item => replacePictures(schema.items, item, replace)) : value
  if (typeof value !== 'object') return value
  const child = (key: string) => schema.type === 'map' ? schema.values
    : schema.type === 'object' && Object.hasOwn(schema.properties, key) ? schema.properties[key] : undefined
  return Object.fromEntries(Object.entries(value).map(([key, item]) => {
    const inner = child(key)
    return [key, inner ? replacePictures(inner, item, replace) : item]
  }))
}

/**
 * A report as a display (or Studio) sees it: each picture becomes a server path when the connection can serve it, and
 * null otherwise. The route decides who may load it: a display, or a Studio session.
 */
export function displayReport(schema: V2ValueSchema | undefined, value: unknown, resourceId: string, servesPictures: boolean, route: PictureRoute = displayPictureRoute) {
  return schema ? replacePictures(schema, value, reference => servesPictures ? route(resourceId, pictureVersion(reference)) : null) : value
}

/** The reference of the picture a report names now at this version, if any. */
export function reportedPicture(schema: V2ValueSchema | undefined, value: unknown, version: string) {
  let found: string | undefined
  if (schema) replacePictures(schema, value, reference => { if (!found && pictureVersion(reference) === version) found = reference; return null })
  return found
}

/** Decodes a provider picture and makes the WebP a display shows; undefined when it isn't a usable image. */
export async function renderPicture(input: Buffer) {
  try {
    return await sharp(input, { limitInputPixels: 40_000_000, failOn: 'error' })
      .rotate()
      .resize({ width: pictureSize, height: pictureSize, fit: 'inside', withoutEnlargement: true })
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
 * Rendered pictures by resource and reference: at most 256 pictures and 32 MB, each kept for an hour after its last use.
 * Requests for a picture already being fetched share that fetch. A failure isn't kept, so the next request fetches again;
 * `onFailure` hears of each picture's failure once per reason, however often displays ask.
 */
export function createPictureCache(now = () => performance.now(), onFailure?: (resourceId: string, reason: string) => void) {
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
          const data = await renderPicture(original)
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
