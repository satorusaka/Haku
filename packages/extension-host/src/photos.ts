// What a photo source answers (HAK-542). Haku keeps what it can show, and says what it left out and why. The testing kit
// refuses the same things.
import { chosenPhotoKind, photoCollectionSchema, photoCursorSchema, photoPageMax, photoPickSchema, photoThumbnailSchema, resolvedPhotosMax, sourcePhotoSchema } from '@haku/contracts'
import type { PhotoCollection, PhotoPick, PhotoThumbnail, SourcePhoto } from '@haku/contracts'
import type { z } from 'zod'
import type { CallResult } from './host.ts'

export type PhotoPage = { collections: PhotoCollection[]; photos: PhotoThumbnail[]; next: string | null }
export type ResolvedPhotos = { photos: SourcePhoto[]; missing: PhotoPick[]; truncated: boolean }
type Ask = (cursor: string | null) => Promise<Pick<CallResult, 'value' | 'error'>>

/** The most calls one selection takes, so a source that hands out tiny pages can't go on forever. */
const resolveCallsMax = 200

/** The household's date, which `browse` and `resolve` get: the sandbox has no time zones of its own. */
export function householdDate(timeZone: string, now: number) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
}

export class PhotoSourceError extends Error {}

function answer(handler: string, value: unknown) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new PhotoSourceError(`${handler} must return an object.`)
  return value as Record<string, unknown>
}

function readList<T>(name: string, value: unknown, schema: z.ZodType<T>, problems: string[], max = Infinity): T[] {
  if (value == null) return []
  if (!Array.isArray(value)) throw new PhotoSourceError(`${name} must be a list.`)
  if (value.length > max) problems.push(`${name}: ${value.length} items, over the ${max} Haku keeps`)
  return value.slice(0, max).flatMap((item, index) => {
    const parsed = schema.safeParse(item)
    if (parsed.success) return [parsed.data]
    problems.push(`${name}/${index}: ${parsed.error.issues.map(issue => `${issue.path.join('/')} ${issue.message}`.trim()).join('; ')}`)
    return []
  })
}

function readCursor(value: unknown) {
  if (value == null) return null
  const cursor = photoCursorSchema.safeParse(value)
  if (!cursor.success) throw new PhotoSourceError('next must be text of up to 1000 characters, or null.')
  return cursor.data
}

/** Reads one answer to `browse` or `search`. */
export function readPhotoPage(handler: 'browse' | 'search', value: unknown, kinds: string[]): { page: PhotoPage; problems: string[] } {
  const given = answer(handler, value)
  const problems: string[] = []
  const collections = readList('collections', given.collections, photoCollectionSchema, problems, photoPageMax).filter(({ kind }) => {
    if (!kinds.includes(kind)) problems.push(`collections: declare ${kind} in runtime.photos.picks`)
    return kinds.includes(kind)
  })
  const photos = readList('photos', given.photos, photoThumbnailSchema, problems, photoPageMax)
  return { page: { collections, photos, next: readCursor(given.next) }, problems }
}

function readResolved(value: unknown, problems: string[]) {
  const given = answer('resolve', value)
  return {
    photos: readList('photos', given.photos, sourcePhotoSchema, problems), missing: readList('missing', given.missing, photoPickSchema, problems),
    next: readCursor(given.next),
  }
}

/** The most collections a preview looks into. */
const sampledPicksMax = 20

/** One photo of each shape from every collection, or from the chosen photos, without listing the rest; the first chosen photos; and the picks that are gone. */
export async function samplePhotos(picks: PhotoPick[], ask: (picks: PhotoPick[]) => ReturnType<Ask>): Promise<Omit<ResolvedPhotos, 'truncated'> & { chosen: SourcePhoto[]; problems: string[] }> {
  const some = picks.slice(0, sampledPicksMax)
  const one = some[0]?.kind === chosenPhotoKind
  const problems: string[] = [], photos: SourcePhoto[] = [], chosen: SourcePhoto[] = [], missing: PhotoPick[] = []
  for (const group of one ? [some] : some.map(pick => [pick])) {
    const { value, error } = await ask(group)
    if (error !== undefined) throw new PhotoSourceError(error)
    const found = readResolved(value, problems)
    const wide = found.photos.find(photo => photo.width >= photo.height), tall = found.photos.find(photo => photo.width < photo.height)
    photos.push(...[wide, tall].filter(photo => photo !== undefined))
    if (one) chosen.push(...found.photos)
    missing.push(...found.missing)
  }
  return { photos, chosen, missing, problems }
}

/**
 * Every photo in a selection, asking `resolve` for page after page. All or nothing: a page that fails fails the whole,
 * so a busy service never shrinks an album.
 */
export async function resolvePhotos(ask: Ask): Promise<ResolvedPhotos & { problems: string[] }> {
  const photos = new Map<string, SourcePhoto>()
  const missing = new Map<string, PhotoPick>()
  const problems: string[] = []
  const seen = new Set<string>()
  let cursor: string | null = null
  for (let call = 0; call < resolveCallsMax; call++) {
    const { value, error } = await ask(cursor)
    if (error !== undefined) throw new PhotoSourceError(error)
    const given = readResolved(value, problems)
    for (const photo of given.photos) if (!photos.has(photo.id)) photos.set(photo.id, photo)
    for (const pick of given.missing) missing.set(JSON.stringify([pick.kind, pick.id]), pick)
    cursor = given.next
    if (cursor === null || photos.size >= resolvedPhotosMax) break
    if (seen.has(cursor)) throw new PhotoSourceError('resolve gave the same page twice.')
    seen.add(cursor)
  }
  return { photos: [...photos.values()].slice(0, resolvedPhotosMax), missing: [...missing.values()], truncated: cursor !== null || photos.size > resolvedPhotosMax, problems }
}
