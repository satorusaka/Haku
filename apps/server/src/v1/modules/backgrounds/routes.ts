import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { readCookie } from '../../address.ts'
import { inV1Transaction } from '../../database.ts'
import { createPaging, validate } from '../../http.ts'
import { V1Problem } from '../../problem.ts'
import { displayCookie, readDisplaySession } from '../displays/pairings.ts'
import { requireSession } from '../identity/http.ts'
import { auditedChange, humanAudit, recordAudit } from '../operations/audit.ts'
import {
  deleteImage, displayShowsImage, imageUsage, listImages, maximumUploadBytes, readBackground, readImage, renderImage,
  storeImage, uploadTypes,
} from './images.ts'

const imageParams = z.strictObject({ imageId: z.uuid().toLowerCase() })
// The screen size to cover, in device pixels: a width in the path and an optional height.
export const screenPixels = z.coerce.number().int().min(0).max(16_384)
const renditionParams = imageParams.extend({ width: screenPixels })
// The background's blur (0 to 100): the server makes the blurred copy, so a display never blurs a full-screen image.
export const renditionQuery = z.strictObject({ height: screenPixels.default(0), blur: z.coerce.number().int().min(0).max(100).multipleOf(5).default(0) })
const uploadQuery = z.strictObject({ label: z.string().trim().min(1).max(120).refine(value => !/[\p{Cc}\p{Cs}]/u.test(value)) })
// Renditions never change, so the browser and the display's service worker can keep them.
export const immutable = 'private, max-age=31536000, immutable'

export function registerBackgroundRoutes(app: FastifyInstance, pool: Pool, cursorKey: Buffer) {
  const { readPage, pageOf } = createPaging(cursorKey)
  app.addContentTypeParser([...uploadTypes], { parseAs: 'buffer', bodyLimit: maximumUploadBytes }, (_request, body, done) => done(null, body))

  app.get('/api/v1/background-images', async request => {
    const actor = await requireSession(pool, request)
    const page = readPage(`background-images:${actor.id}`, request)
    return pageOf(page, await listImages(pool, page.after, page.count))
  })

  app.get('/api/v1/background-images/usage', async request => {
    await requireSession(pool, request)
    return imageUsage(pool)
  })

  app.post('/api/v1/background-images', { bodyLimit: maximumUploadBytes }, async (request, reply) => {
    const actor = await requireSession(pool, request)
    const { label } = validate(uploadQuery, request.query)
    if (!Buffer.isBuffer(request.body)) throw new V1Problem(415, 'UNSUPPORTED_CONTENT_TYPE', 'Unsupported Media Type')
    const rendered = await renderImage(request.body)
    const image = await inV1Transaction(pool, async db => {
      const stored = await storeImage(db, actor.id, label, rendered)
      await recordAudit(db, humanAudit(actor, request.id), 'background.upload', [stored.id])
      return stored
    })
    return reply.code(201).send(image)
  })

  app.get('/api/v1/background-images/:imageId', async request => {
    await requireSession(pool, request)
    const { imageId } = validate(imageParams, request.params)
    return readImage(pool, imageId)
  })

  app.delete('/api/v1/background-images/:imageId', async (request, reply) => {
    const actor = await requireSession(pool, request)
    const { imageId } = validate(imageParams, request.params)
    await auditedChange(pool, humanAudit(actor, request.id), 'background.delete', [imageId], db => deleteImage(db, imageId))
    return reply.code(204).send()
  })

  app.get('/api/v1/background-images/:imageId/renditions/:width', async (request, reply) => {
    await requireSession(pool, request)
    const { imageId, width } = validate(renditionParams, request.params)
    const { height, blur } = validate(renditionQuery, request.query)
    const data = await readBackground(pool, imageId, width, height, blur)
    return reply.header('Cache-Control', immutable).type('image/webp').send(data)
  })

  // A paired display may load only the images its active revision shows.
  app.get('/api/v1/runtime/background-images/:imageId/renditions/:width', async (request, reply) => {
    const session = await readDisplaySession(pool, readCookie(request, displayCookie))
    const { imageId, width } = validate(renditionParams, request.params)
    const { height, blur } = validate(renditionQuery, request.query)
    if (!await displayShowsImage(pool, session.displayId, imageId)) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
    const data = await readBackground(pool, imageId, width, height, blur)
    return reply.header('Cache-Control', immutable).type('image/webp').send(data)
  })
}
