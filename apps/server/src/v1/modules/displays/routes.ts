import { v1ConfigurationSchema } from '@haku/contracts'
import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { inV1Transaction } from '../../database.ts'
import { createPaging, namedEntity, validate } from '../../http.ts'
import { requireOwner, requireSession } from '../identity/http.ts'
import type { RuntimeChanges } from '../runtime/changes.ts'
import { auditedChange, humanAudit, recordAudit } from '../operations/audit.ts'
import { listControlGrants, setControlGrant } from './control-grants.ts'
import { listRevisions, maximumDraftVersion, publishDisplay, readRevision, saveDraft } from './publications.ts'
import { archiveDisplay, createDisplay, listDisplays, readDisplay, readDraft, renameDisplay } from './store.ts'

const spaceParams = z.strictObject({ spaceId: z.uuid().toLowerCase() })
const displayParams = z.strictObject({ displayId: z.uuid().toLowerCase() })
const revisionParams = displayParams.extend({ revisionId: z.uuid().toLowerCase() })
const expectedVersion = z.int().min(0).max(maximumDraftVersion)
const controlName = z.string().regex(/^[A-Za-z][A-Za-z0-9._-]{0,99}$/)
const writeDraft = z.strictObject({ expectedVersion, configuration: v1ConfigurationSchema })
const publicationRequest = z.strictObject({ expectedVersion, expectedRevisionId: z.uuid().toLowerCase().nullable() })
const grantWrite = z.strictObject({
  expectedRevisionId: z.uuid().toLowerCase(),
  enabled: z.boolean(),
  grant: z.strictObject({
    instanceId: z.uuid().toLowerCase(),
    inputKey: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/),
    resourceId: z.uuid().toLowerCase(),
    capability: controlName,
    action: controlName,
  }),
})

export function registerDisplayRoutes(app: FastifyInstance, pool: Pool, cursorKey: Buffer, changes: RuntimeChanges) {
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
    const display = await inV1Transaction(pool, async db => {
      const created = await createDisplay(db, owner.id, spaceId, name)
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
    const { expectedVersion, configuration } = validate(writeDraft, request.body)
    return inV1Transaction(pool, db => saveDraft(db, actor.id, displayId, expectedVersion, configuration))
  })

  app.post('/api/v1/displays/:displayId/publications', { bodyLimit: 4096 }, async (request, reply) => {
    const actor = await requireSession(pool, request)
    const { displayId } = validate(displayParams, request.params)
    const { expectedVersion, expectedRevisionId } = validate(publicationRequest, request.body)
    const revision = await publishDisplay(pool, actor.id, displayId, expectedVersion, expectedRevisionId, humanAudit(actor, request.id))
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

  app.get('/api/v1/displays/:displayId/control-grants', async request => {
    const actor = await requireSession(pool, request)
    const { displayId } = validate(displayParams, request.params)
    const page = readPage(`control-grants:${actor.id}:${displayId}`, request)
    const rows = await inV1Transaction(pool, db => listControlGrants(db, actor.id, displayId, page.after, page.count))
    const { items, nextCursor } = pageOf(page, rows)
    return { items: items.map(({ id: _id, ...grant }) => grant), nextCursor }
  })

  app.put('/api/v1/displays/:displayId/control-grants', { bodyLimit: 4096 }, async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { displayId } = validate(displayParams, request.params)
    const { expectedRevisionId, grant, enabled } = validate(grantWrite, request.body)
    await auditedChange(pool, humanAudit(owner, request.id), enabled ? 'control.grant' : 'control.revoke',
      [displayId, expectedRevisionId, grant.instanceId, grant.resourceId],
      db => setControlGrant(db, owner.id, displayId, expectedRevisionId, grant, enabled))
    changes.emit('display', displayId)
    return reply.code(204).send()
  })
}
