import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { inV1Transaction } from '../../database.ts'
import { createPaging, validate } from '../../http.ts'
import { requireOwner, requireSession } from '../identity/http.ts'
import type { ObservationCache } from '../integrations/observations.ts'
import type { ResourceUse } from '../integrations/resource-use.ts'
import { humanAudit, recordAudit } from '../operations/audit.ts'
import type { RuntimeChanges } from '../runtime/changes.ts'
import { listIntegrationResources, listSpaceResources, setResourceColor, setResourceEnabled } from './resources.ts'
import { calendarColors } from '@haku/contracts/v3'

const id = z.uuid().toLowerCase()
const spaceParams = z.strictObject({ spaceId: id })
const integrationParams = z.strictObject({ integrationId: id })
const resourceParams = integrationParams.extend({ resourceId: id })
const enabledInput = z.strictObject({ enabled: z.boolean() })
// A calendar's colour (HAK-371), or null to leave it automatic.
const colorInput = z.strictObject({ color: z.enum(calendarColors).nullable() })
const filterQuery = z.looseObject({
  q: z.string().trim().max(128).optional().transform(value => value || undefined),
  capability: z.string().max(128).optional(),
  // values=true adds each capability's current report, for the editor's live preview.
  values: z.enum(['true', 'false']).optional().transform(value => value === 'true'),
})

/** A connection can list 10,000 resources (HAK-561), so Studio reads them in larger pages than other lists. */
const largestResourcePage = 1000

export function registerResourceRoutes(app: FastifyInstance, pool: Pool, cursorKey: Buffer, changes: RuntimeChanges, observations?: ObservationCache, use?: ResourceUse) {
  const { readPage, pageOf } = createPaging(cursorKey)

  app.get('/api/v1/integrations/:integrationId/resources', async request => {
    const owner = await requireOwner(pool, request)
    const { integrationId } = validate(integrationParams, request.params)
    const page = readPage(`catalog:${owner.id}:${integrationId}`, request, request.query, largestResourcePage)
    const rows = await inV1Transaction(pool, db => listIntegrationResources(db, integrationId, page.after, page.count, observations))
    return pageOf(page, rows)
  })

  app.put('/api/v1/integrations/:integrationId/resources/:resourceId/enabled', { bodyLimit: 4096 }, async request => {
    const owner = await requireOwner(pool, request)
    const { integrationId, resourceId } = validate(resourceParams, request.params)
    const { enabled } = validate(enabledInput, request.body)
    const result = await inV1Transaction(pool, async db => {
      const change = await setResourceEnabled(db, integrationId, resourceId, enabled)
      if (change.changed) {
        await recordAudit(db, humanAudit(owner, request.id), enabled ? 'resource.enable' : 'resource.disable', [integrationId, resourceId])
      }
      return change
    })
    if (result.changed) {
      changes.emit('integration', integrationId)
      use?.changed()
    }
    return { id: resourceId, enabled }
  })

  // The Owner sets a calendar's colour once, for every widget that shows it (HAK-371).
  app.put('/api/v1/integrations/:integrationId/resources/:resourceId/color', { bodyLimit: 4096 }, async request => {
    const owner = await requireOwner(pool, request)
    const { integrationId, resourceId } = validate(resourceParams, request.params)
    const { color } = validate(colorInput, request.body)
    const { changed, ...result } = await inV1Transaction(pool, async db => {
      const change = await setResourceColor(db, integrationId, resourceId, color)
      if (change.changed) await recordAudit(db, humanAudit(owner, request.id), 'resource.color', [integrationId, resourceId])
      return change
    })
    if (changed) changes.emit('integration', integrationId)
    return result
  })

  app.get('/api/v1/spaces/:spaceId/resources', async request => {
    const actor = await requireSession(pool, request)
    const { spaceId } = validate(spaceParams, request.params)
    const { q, capability, values, ...paging } = validate(filterQuery, request.query)
    const page = readPage(`resources:${actor.id}:${spaceId}:${capability ?? ''}:${q ?? ''}:${values}`, request, paging, largestResourcePage)
    const rows = await inV1Transaction(pool, db =>
      listSpaceResources(db, actor.id, spaceId, page.after, page.count, { q, capability, values }, observations))
    if (values) use?.studio()
    return pageOf(page, rows)
  })
}
