import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { inV1Transaction } from '../../database.ts'
import { createPaging, validate } from '../../http.ts'
import { requireOwner, requireSession } from '../identity/http.ts'
import type { ObservationCache } from '../integrations/observations.ts'
import { auditedChange, humanAudit } from '../operations/audit.ts'
import type { RuntimeChanges } from '../runtime/changes.ts'
import { listIntegrationResources, listSpaceResources, revokeResourceShare, shareResource } from './resources.ts'

const id = z.uuid().toLowerCase()
const spaceParams = z.strictObject({ spaceId: id })
const shareParams = spaceParams.extend({ resourceId: id })
const integrationParams = z.strictObject({ integrationId: id })

export function registerResourceRoutes(app: FastifyInstance, pool: Pool, cursorKey: Buffer, changes: RuntimeChanges, observations?: ObservationCache) {
  const { readPage, pageOf } = createPaging(cursorKey)

  app.get('/api/v1/integrations/:integrationId/resources', async request => {
    const owner = await requireOwner(pool, request)
    const { integrationId } = validate(integrationParams, request.params)
    const page = readPage(`catalog:${owner.id}:${integrationId}`, request)
    const rows = await inV1Transaction(pool, db => listIntegrationResources(db, integrationId, page.after, page.count, observations))
    return pageOf(page, rows)
  })

  app.get('/api/v1/spaces/:spaceId/resources', async request => {
    const actor = await requireSession(pool, request)
    const { spaceId } = validate(spaceParams, request.params)
    const page = readPage(`resource-shares:${actor.id}:${spaceId}`, request)
    const rows = await inV1Transaction(pool, db => listSpaceResources(db, actor.id, spaceId, page.after, page.count, observations))
    return pageOf(page, rows)
  })

  app.put('/api/v1/spaces/:spaceId/resources/:resourceId', async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { spaceId, resourceId } = validate(shareParams, request.params)
    await auditedChange(pool, humanAudit(owner, request.id), 'resource.share', [spaceId, resourceId],
      db => shareResource(db, owner.id, spaceId, resourceId))
    changes.emit('space', spaceId)
    return reply.code(204).send()
  })

  app.delete('/api/v1/spaces/:spaceId/resources/:resourceId', async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { spaceId, resourceId } = validate(shareParams, request.params)
    await auditedChange(pool, humanAudit(owner, request.id), 'resource.unshare', [spaceId, resourceId],
      db => revokeResourceShare(db, owner.id, spaceId, resourceId))
    changes.emit('space', spaceId)
    return reply.code(204).send()
  })
}
