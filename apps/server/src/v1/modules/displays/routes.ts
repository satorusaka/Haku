import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { inV1Transaction } from '../../database.ts'
import { createPaging, namedEntity, validate } from '../../http.ts'
import { requireOwner, requireSession } from '../identity/http.ts'
import { archiveDisplay, createDisplay, listDisplays, readDisplay, readDraft, renameDisplay } from './store.ts'

const spaceParams = z.strictObject({ spaceId: z.uuid().toLowerCase() })
const displayParams = z.strictObject({ displayId: z.uuid().toLowerCase() })

export function registerDisplayRoutes(app: FastifyInstance, pool: Pool, cursorKey: Buffer) {
  const { readPage, pageOf } = createPaging(cursorKey)
  app.get('/api/v1/spaces/:spaceId/displays', async request => {
    const actor = await requireSession(pool, request)
    const { spaceId } = validate(spaceParams, request.params)
    const page = readPage(`displays:${actor.id}:${spaceId}`, request)
    const rows = await inV1Transaction(pool, db => listDisplays(db, actor.id, spaceId, page.after, page.count))
    return pageOf(page, rows)
  })

  app.post('/api/v1/spaces/:spaceId/displays', { bodyLimit: 4096 }, async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { spaceId } = validate(spaceParams, request.params)
    const { name } = validate(namedEntity, request.body)
    const display = await inV1Transaction(pool, db => createDisplay(db, owner.id, spaceId, name))
    return reply.code(201).send(display)
  })

  app.get('/api/v1/displays/:displayId', async request => {
    const actor = await requireSession(pool, request)
    const { displayId } = validate(displayParams, request.params)
    return inV1Transaction(pool, db => readDisplay(db, actor.id, displayId))
  })

  app.patch('/api/v1/displays/:displayId', { bodyLimit: 4096 }, async request => {
    const owner = await requireOwner(pool, request)
    const { displayId } = validate(displayParams, request.params)
    const { name } = validate(namedEntity, request.body)
    return inV1Transaction(pool, db => renameDisplay(db, owner.id, displayId, name))
  })

  app.delete('/api/v1/displays/:displayId', async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { displayId } = validate(displayParams, request.params)
    await inV1Transaction(pool, db => archiveDisplay(db, owner.id, displayId))
    return reply.code(204).send()
  })

  app.get('/api/v1/displays/:displayId/draft', async request => {
    const actor = await requireSession(pool, request)
    const { displayId } = validate(displayParams, request.params)
    return inV1Transaction(pool, db => readDraft(db, actor.id, displayId))
  })
}
