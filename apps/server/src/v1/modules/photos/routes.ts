import { photoCursorSchema, photoPathSchema, photoPreviewRequestSchema } from '@haku/contracts'
import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { readCookie } from '../../address.ts'
import { validate } from '../../http.ts'
import { immutable, renditionQuery, screenPixels } from '../backgrounds/routes.ts'
import { displayCookie, readDisplaySession } from '../displays/pairings.ts'
import { requireSession } from '../identity/http.ts'
import { readDisplayPhoto, readDisplayPlaylist } from './playlists.ts'
import type { PhotoService } from './service.ts'

const sourceParams = z.strictObject({ integrationId: z.uuid().toLowerCase() })
const imageParams = sourceParams.extend({ key: z.string().regex(/^[\w-]{43}$/) })
const previewQuery = renditionQuery.pick({ blur: true })
const browseQuery = z.strictObject({ path: photoPathSchema.optional(), cursor: photoCursorSchema.optional() })
const searchQuery = z.strictObject({ query: z.string().trim().min(1).max(200), cursor: photoCursorSchema.optional() })
const playlistParams = z.strictObject({ playlistId: z.uuid().toLowerCase() })
// Each Photos widget has a shuffle of its own, so two on one album don't show the same photos.
const playlistQuery = z.strictObject({ order: z.enum(['shuffle', 'newest', 'oldest']).default('shuffle'), widget: z.uuid().toLowerCase().optional() })
const photoParams = z.strictObject({ photoId: z.uuid().toLowerCase(), width: screenPixels })

/** Photos from connections (HAK-543): Studio's pickers, for Editors too, and what paired displays show. */
export function registerPhotoRoutes(app: FastifyInstance, pool: Pool, photos: PhotoService) {
  app.get('/api/v1/photo-sources', async request => {
    await requireSession(pool, request)
    return { items: await photos.sources() }
  })

  app.get('/api/v1/photo-sources/:integrationId/browse', async request => {
    await requireSession(pool, request)
    const { integrationId } = validate(sourceParams, request.params)
    const { path, cursor } = validate(browseQuery, request.query)
    return photos.page(integrationId, (source, today) => source.browse(path ?? null, cursor ?? null, today))
  })

  app.get('/api/v1/photo-sources/:integrationId/search', async request => {
    await requireSession(pool, request)
    const { integrationId } = validate(sourceParams, request.params)
    const { query, cursor } = validate(searchQuery, request.query)
    return photos.page(integrationId, source => source.search(query, cursor ?? null))
  })

  app.get('/api/v1/photo-sources/:integrationId/thumbnails/:key', async (request, reply) => {
    await requireSession(pool, request)
    const { integrationId, key } = validate(imageParams, request.params)
    return reply.header('Cache-Control', 'private, max-age=3600').type('image/webp').send(await photos.thumbnail(integrationId, key))
  })

  app.post('/api/v1/photo-sources/:integrationId/preview', async request => {
    await requireSession(pool, request)
    const { integrationId } = validate(sourceParams, request.params)
    const { picks } = validate(photoPreviewRequestSchema, request.body)
    return photos.preview(integrationId, picks.map(({ kind, id }) => id === undefined ? { kind } : { kind, id }))
  })

  app.get('/api/v1/photo-sources/:integrationId/previews/:key', async (request, reply) => {
    await requireSession(pool, request)
    const { integrationId, key } = validate(imageParams, request.params)
    const { blur } = validate(previewQuery, request.query)
    return reply.header('Cache-Control', 'private, max-age=3600').type('image/webp').send(await photos.previewImage(integrationId, key, blur))
  })

  app.get('/api/v1/runtime/photo-playlists/:playlistId', async request => {
    const session = await readDisplaySession(pool, readCookie(request, displayCookie))
    const { playlistId } = validate(playlistParams, request.params)
    const { order, widget } = validate(playlistQuery, request.query)
    return readDisplayPlaylist(pool, session.displayId, playlistId, order, widget)
  })

  // A paired display may load only the photos in its own lists.
  app.get('/api/v1/runtime/photos/:photoId/renditions/:width', async (request, reply) => {
    const session = await readDisplaySession(pool, readCookie(request, displayCookie))
    const { photoId, width } = validate(photoParams, request.params)
    const { height, blur } = validate(renditionQuery, request.query)
    const data = await photos.rendition(await readDisplayPhoto(pool, session.displayId, photoId), { width, height }, blur)
    return reply.header('Cache-Control', immutable).type('image/webp').send(data)
  })
}
