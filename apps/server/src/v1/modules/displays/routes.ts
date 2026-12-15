import { v1ConfigurationSchema, v1DraftParkingSchema, v1ViewportSchema } from '@haku/contracts'
import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { inV1Transaction } from '../../database.ts'
import { createPaging, namedEntity, validate } from '../../http.ts'
import { requireOwner, requireSession } from '../identity/http.ts'
import type { RuntimeChanges } from '../runtime/changes.ts'
import { auditedChange, humanAudit, recordAudit } from '../operations/audit.ts'
import { v2Publishing } from '../widgets/format.ts'
import type { WidgetPublishing } from '../widgets/format.ts'
import { listRevisions, maximumDraftVersion, publishDisplay, readRevision, saveDraft } from './publications.ts'
import { archiveDisplay, createDisplay, listDisplays, readDisplay, readDraft, renameDisplay } from './store.ts'

const spaceParams = z.strictObject({ spaceId: z.uuid().toLowerCase() })
const displayParams = z.strictObject({ displayId: z.uuid().toLowerCase() })
const revisionParams = displayParams.extend({ revisionId: z.uuid().toLowerCase() })
const expectedVersion = z.int().min(0).max(maximumDraftVersion)
const writeDraft = z.strictObject({ expectedVersion, configuration: v1ConfigurationSchema, parking: v1DraftParkingSchema.optional() })
const publicationRequest = z.strictObject({ expectedVersion, expectedRevisionId: z.uuid().toLowerCase().nullable() })
/** A new display's name and, optionally, its screen size; without one, calibrating the display sets it. */
const displayCreation = namedEntity.extend({ screen: v1ViewportSchema.optional() })

export function registerDisplayRoutes(
  app: FastifyInstance, pool: Pool, cursorKey: Buffer, changes: RuntimeChanges, publishing: WidgetPublishing = v2Publishing,
) {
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
    const { name, screen } = validate(displayCreation, request.body)
    const display = await inV1Transaction(pool, async db => {
      const created = await createDisplay(db, owner.id, spaceId, name, screen)
      await recordAudit(db, humanAudit(owner, request.id), 'display.create', [created.id, spaceId])
      return created
    })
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
    return auditedChange(pool, humanAudit(owner, request.id), 'display.rename', [displayId],
      db => renameDisplay(db, owner.id, displayId, name))
  })

  app.delete('/api/v1/displays/:displayId', async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { displayId } = validate(displayParams, request.params)
    await auditedChange(pool, humanAudit(owner, request.id), 'display.archive', [displayId], db => archiveDisplay(db, owner.id, displayId))
    changes.emit('display', displayId)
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
    const { expectedVersion, configuration, parking } = validate(writeDraft, request.body)
    return inV1Transaction(pool, db => saveDraft(db, actor.id, displayId, expectedVersion, configuration, parking))
  })

  app.post('/api/v1/displays/:displayId/publications', { bodyLimit: 4096 }, async (request, reply) => {
    const actor = await requireSession(pool, request)
    const { displayId } = validate(displayParams, request.params)
    const { expectedVersion, expectedRevisionId } = validate(publicationRequest, request.body)
    const revision = await publishDisplay(pool, actor.id, displayId, expectedVersion, expectedRevisionId, humanAudit(actor, request.id), publishing)
    changes.emit('display', displayId)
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
