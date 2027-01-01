import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { PhotoImage, PhotoPageView, PhotoPick, PhotoPreview, PhotoSource } from '@haku/contracts'
import { householdDate } from '@haku/extension-host/photos'
import type { PhotoPage } from '@haku/extension-host/photos'
import type { Pool } from 'pg'
import { inV1Transaction } from '../../database.ts'
import { V1Problem } from '../../problem.ts'
import { blurRendition } from '../backgrounds/images.ts'
import { readHousehold } from '../displays/settings.ts'
import type { createIntegrationLifecycle } from '../integrations/lifecycle.ts'
import { createPhotoCache } from './cache.ts'
import { duePlaylists, photoSourcesSql, postponePlaylist, savePlaylist } from './playlists.ts'
import type { StoredPhoto } from './playlists.ts'
import { photoWidth, previewWidth, renderPhoto, renderThumbnail } from './render.ts'

export type PhotoOptions = {
  /** Where the photo cache lives; the system's temporary folder when left out. */
  directory?: string
  maximumBytes?: number
  /** How often to look for lists that are due; a minute unless a test needs it sooner. */
  checkMs?: number
}
type Photos = Pick<ReturnType<typeof createIntegrationLifecycle>, 'photos'>
type Source = NonNullable<ReturnType<Photos['photos']>>

/** How long a photo may wait for its turn. Someone scrolling fast through an album can ask for hundreds. */
const fetchDeadlineMs = 60_000
/** Decoding a large photo takes a lot of memory, so few are made at once. */
const rendersAtOnce = 2
/** Thumbnails Studio may still ask for. It asks right after it gets a page. */
const thumbnailReferences = 5000

function createTurns(limit: number) {
  let running = 0
  const waiting: (() => void)[] = []
  return async <T>(work: () => Promise<T>) => {
    if (running < limit) running++
    else await new Promise<void>(resolve => waiting.push(resolve))
    try { return await work() }
    finally {
      const next = waiting.shift()
      if (next) next()
      else running--
    }
  }
}

/** Keeps photo lists up to date and serves the photos in them (HAK-543). */
export function createPhotoService(pool: Pool, integrations: Photos, options: PhotoOptions, { changed, warn }: {
  /** A display's photos changed. */
  changed: (displayId: string) => void
  warn: (message: string, error?: unknown) => void
}) {
  const cache = createPhotoCache({
    directory: options.directory ?? join(tmpdir(), 'haku-photos'), maximumBytes: options.maximumBytes,
    onProblem: () => warn('Haku can’t write to its photo cache folder, so photos are fetched each time'),
  })
  const closing = new AbortController()
  const inTurn = createTurns(rendersAtOnce)
  const asking = new Map<string, ReturnType<typeof createTurns>>()
  const thumbnails = new Map<string, { integrationId: string; image: PhotoImage }>()

  const today = async () => householdDate((await readHousehold(pool)).timeZone, Date.now())

  /** One pass over the lists that are due. Passes never overlap; a wake during one starts another after it. */
  async function check() {
    for (const playlist of await duePlaylists(pool)) {
      if (closing.signal.aborted) return
      const source = integrations.photos(playlist.integrationId)
      if (!source) continue
      let resolved
      try { resolved = await source.resolve(playlist.picks, await today()) }
      catch (error) {
        await postponePlaylist(pool, playlist, error instanceof Error ? error.message : 'The extension could not find its photos.')
        continue
      }
      if (!resolved || closing.signal.aborted) continue
      const answer = resolved
      for (const displayId of await inV1Transaction(pool, db => savePlaylist(db, playlist, answer))) changed(displayId)
    }
  }
  let running: Promise<void> | undefined
  let again = false
  function wake() {
    if (closing.signal.aborted) return
    if (running) { again = true; return }
    running = check().catch((error: unknown) => { if (!closing.signal.aborted) warn('Haku could not update its photo lists', error) }).finally(() => {
      running = undefined
      if (again) { again = false; wake() }
    })
  }
  const timer = setInterval(wake, options.checkMs ?? 60_000)
  timer.unref()

  async function fetchFrom(integrationId: string, image: PhotoImage, render: (input: Buffer) => Promise<Buffer | undefined>) {
    const original = await integrations.photos(integrationId)?.fetch(image, AbortSignal.any([closing.signal, AbortSignal.timeout(fetchDeadlineMs)]))
      .catch(() => undefined)
    return original && inTurn(() => render(original))
  }
  /** The photo `sharp` makes, kept under `key`, and a blurred copy of it when a background asks for one. */
  const blurred = async (key: string, blur: number, sharp: () => Promise<Buffer | undefined>) => {
    const kept = () => cache.get(key, sharp)
    return blur <= 0 ? kept() : cache.get(`${key}-b${blur}`, async () => {
      const data = await kept()
      return data && inTurn(() => blurRendition(data, blur))
    })
  }
  const found = (data: Buffer | undefined) => {
    if (!data) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
    return data
  }

  /** The key Studio loads an image by, so it never sees where the image comes from. */
  function reference(integrationId: string, image: PhotoImage) {
    const key = createHash('sha256').update(JSON.stringify([integrationId, image])).digest('base64url')
    thumbnails.delete(key)
    thumbnails.set(key, { integrationId, image })
    if (thumbnails.size > thumbnailReferences) thumbnails.delete(thumbnails.keys().next().value!)
    return key
  }
  function referenced(integrationId: string, key: string) {
    const found = thumbnails.get(key)
    if (found?.integrationId !== integrationId) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
    return found.image
  }
  const thumbnail = (integrationId: string, image: PhotoImage) => `/api/v1/photo-sources/${integrationId}/thumbnails/${reference(integrationId, image)}`

  /**
   * Asks a connection something for Studio, one question at a time: a page of Photos widgets asks for every preview at
   * once, more requests than a module may have in flight. Its own reason for failing reaches the person who asked.
   */
  async function answerOf<T>(integrationId: string, ask: (source: Source, today: string) => Promise<T | undefined>) {
    const source = integrations.photos(integrationId)
    let answer
    if (!asking.has(integrationId)) asking.set(integrationId, createTurns(1))
    const date = await today()
    try { answer = source && await asking.get(integrationId)!(() => ask(source, date)) }
    catch (error) {
      throw new V1Problem(422, 'PHOTO_SOURCE_FAILED', 'Unprocessable Content', undefined,
        { testMessage: error instanceof Error ? error.message : 'The extension could not list its photos.' })
    }
    if (!answer) throw new V1Problem(409, 'INTEGRATION_NOT_CONNECTED', 'Conflict')
    return answer
  }
  /** The kinds of pick a connection offers. */
  async function offered(integrationId: string) {
    const { rows: [source] } = await pool.query<{ picks: string[] }>(`
      SELECT release.manifest #> '{runtime,photos,picks}' AS picks ${photoSourcesSql} AND integration.id = $1
    `, [integrationId])
    if (!source) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
    return source.picks
  }

  return {
    wake,
    async close() {
      closing.abort()
      clearInterval(timer)
      await running
    },

    async sources(): Promise<PhotoSource[]> {
      const { rows } = await pool.query<PhotoSource>(`
        SELECT integration.id AS "integrationId", integration.name, release.manifest ->> 'title' AS title, release.manifest ->> 'icon' AS icon,
          integration.enabled AND integration.status = 'ready' AS ready, release.manifest #> '{runtime,photos,picks}' AS picks,
          COALESCE((release.manifest #>> '{runtime,photos,search}')::boolean, false) AS search
        ${photoSourcesSql} ORDER BY lower(integration.name), integration.id
      `)
      return rows
    },

    /** What a source answers to `browse` or `search`, with thumbnails Studio loads from Haku. */
    async page(integrationId: string, ask: (source: Source, today: string) => Promise<PhotoPage | undefined>): Promise<PhotoPageView> {
      await offered(integrationId)
      const page = await answerOf(integrationId, ask)
      return {
        collections: page.collections.map(({ thumbnail: image, ...collection }) => ({ ...collection, ...(image ? { thumbnail: thumbnail(integrationId, image) } : {}) })),
        photos: page.photos.map(({ image, ...photo }) => ({ ...photo, thumbnail: thumbnail(integrationId, image) })),
        next: page.next,
      }
    },

    async thumbnail(integrationId: string, key: string) {
      const image = referenced(integrationId, key)
      return found(await cache.get('t-' + key, () => fetchFrom(integrationId, image, renderThumbnail)))
    },

    /** What a selection would show, for Studio while it is being chosen: displays only get photos once it is saved or published. */
    async preview(integrationId: string, picks: PhotoPick[]): Promise<PhotoPreview> {
      const kinds = await offered(integrationId)
      if (picks.some(({ kind }) => !kinds.includes(kind))) throw new V1Problem(422, 'PHOTO_PICK_UNKNOWN', 'Unprocessable Content')
      const { photos, chosen, missing } = await answerOf(integrationId, (source, date) => source.sample(picks, date))
      return {
        photos: photos.map(({ image, id: _, people: __, ...photo }) => ({
          ...photo, image: `/api/v1/photo-sources/${integrationId}/previews/${reference(integrationId, image)}`,
        })),
        missing,
        chosen: chosen.map(({ id, image }) => ({ id, thumbnail: thumbnail(integrationId, image) })),
      }
    },
    /** A photo a preview named. Studio asks for it blurred to draw a filter over it, and blurs it with CSS otherwise. */
    async previewImage(integrationId: string, key: string, blur: number) {
      const image = referenced(integrationId, key)
      return found(await blurred('p-' + key, blur, () => fetchFrom(integrationId, image, input => renderPhoto(input, previewWidth))))
    },

    /** A photo for a screen, blurred when its background asks for it, made the same way as an uploaded image. */
    async rendition(photo: StoredPhoto, screen: { width: number; height: number }, blur: number) {
      const width = photoWidth(photo, screen)
      const key = `${photo.id}-${width}`
      return found(await blurred(key, blur, () => fetchFrom(photo.integrationId, photo.image, input => renderPhoto(input, width))))
    },
  }
}
export type PhotoService = ReturnType<typeof createPhotoService>
