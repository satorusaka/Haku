import { v1ConfigurationSchema } from '@haku/contracts'
import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { inV1Transaction } from '../../database.ts'
import { createPaging, namedEntity, validate } from '../../http.ts'
import { requireOwner, requireSession } from '../identity/http.ts'
import { listRevisions, maximumDraftVersion, publishDisplay, readRevision, saveDraft } from './publications.ts'
import { archiveDisplay, createDisplay, listDisplays, readDisplay, readDraft, renameDisplay } from './store.ts'

const spaceParams = z.strictObject({ spaceId: z.uuid().toLowerCase() })
const displayParams = z.strictObject({ displayId: z.uuid().toLowerCase() })
const revisionParams = displayParams.extend({ revisionId: z.uuid().toLowerCase() })
const expectedVersion = z.int().min(0).max(maximumDraftVersion)
const writeDraft = z.strictObject({ expectedVersion, configuration: v1ConfigurationSchema })
const publicationRequest = z.strictObject({ expectedVersion, expectedRevisionId: z.uuid().toLowerCase().nullable() })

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

  app.put('/api/v1/displays/:displayId/draft', async request => {
    const actor = await requireSession(pool, request)
    const { displayId } = validate(displayParams, request.params)
    const { expectedVersion, configuration } = validate(writeDraft, request.body)
    return inV1Transaction(pool, db => saveDraft(db, actor.id, displayId, expectedVersion, configuration))
  })

  app.post('/api/v1/displays/:displayId/publications', { bodyLimit: 4096 }, async (request, reply) => {
    const actor = await requireSession(pool, request)
    const { displayId } = validate(displayParams, request.params)
    const { expectedVersion, expectedRevisionId } = validate(publicationRequest, request.body)
    const revision = await inV1Transaction(pool, db => publishDisplay(db, actor.id, displayId, expectedVersion, expectedRevisionId))
    return reply.code(201).send(revision)
  })

  app.get('/api/v1/displays/:displayId/publications', async request => {
    const actor = await requireSession(pool, request)
    const { displayId } = validate(displayParams, request.params)
    const page = readPage(`revisions:${actor.id}:${displayId}`, request)
    const rows = await inV1Transaction(pool, db => listRevisions(db, actor.id, displayId, page.after, page.count))
    return pageOf(page, rows)
  })

  app.get('/api/v1/displays/:displayId/publications/:revisionId', async request => {
    const actor = await requireSession(pool, request)
    const { displayId, revisionId } = validate(revisionParams, request.params)
    return inV1Transaction(pool, db => readRevision(db, actor.id, displayId, revisionId))
  })
}
