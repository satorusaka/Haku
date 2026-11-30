import { fieldIssues, v2WidgetPackageMaxBytes, v2WidgetPackageSchemaFor } from '@haku/contracts'
import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { inV1Transaction } from '../../database.ts'
import { auditedChange, humanAudit, recordAudit } from '../operations/audit.ts'
import { createPaging, validate } from '../../http.ts'
import { V1Problem } from '../../problem.ts'
import { readCapabilityRegistry } from '../extensions/capabilities.ts'
import { requireOwner, requireSession } from '../identity/http.ts'
import type { RuntimeChanges } from '../runtime/changes.ts'
import { activateWidgetVersion, retireWidgetDefinition } from './activation.ts'
import { listWidgets, listWidgetVersions, readWidgetVersion, stageWidgetVersion } from './catalog.ts'

const id = z.uuid().toLowerCase()
const definitionParams = z.strictObject({ definitionId: id })
const versionParams = definitionParams.extend({ versionId: id })
const activationRequest = z.strictObject({ versionId: id, expectedActiveVersionId: id.nullable() })

export function registerWidgetRoutes(app: FastifyInstance, pool: Pool, cursorKey: Buffer, changes: RuntimeChanges) {
  const { readPage, pageOf } = createPaging(cursorKey)

  app.get('/api/v1/widgets', async request => {
    const actor = await requireSession(pool, request)
    const page = readPage(`widgets:${actor.id}`, request)
    return pageOf(page, await listWidgets(pool, page.after, page.count))
  })

  app.post('/api/v1/widgets/imports', { bodyLimit: v2WidgetPackageMaxBytes }, async (request, reply) => {
    const owner = await requireOwner(pool, request)
    // An imported widget may use the capabilities of any installed extension.
    const manifest = v2WidgetPackageSchemaFor(await readCapabilityRegistry(pool)).safeParse(request.body)
    if (!manifest.success) {
      const issues = fieldIssues(manifest.error).slice(0, 100).map(issue => ({
        ...issue, path: issue.path.slice(0, 512), message: issue.message.slice(0, 256),
      }))
      throw new V1Problem(422, 'INVALID_WIDGET_PACKAGE', 'Unprocessable Content', undefined, { issues })
    }
    const version = await inV1Transaction(pool, async db => {
      const staged = await stageWidgetVersion(db, manifest.data)
      await recordAudit(db, humanAudit(owner, request.id), 'widget.stage', [staged.definitionId, staged.id])
      return staged
    })
    return reply.code(201).send(version)
  })

  app.get('/api/v1/widgets/:definitionId/versions', async request => {
    const owner = await requireOwner(pool, request)
    const { definitionId } = validate(definitionParams, request.params)
    const page = readPage(`widget-versions:${owner.id}:${definitionId}`, request)
    return pageOf(page, await listWidgetVersions(pool, definitionId, page.after, page.count))
  })

  app.get('/api/v1/widgets/:definitionId/versions/:versionId', async request => {
    const actor = await requireSession(pool, request)
    const { definitionId, versionId } = validate(versionParams, request.params)
    return readWidgetVersion(pool, definitionId, versionId, actor.role === 'owner')
  })

  app.put('/api/v1/widgets/:definitionId/active', { bodyLimit: 4096 }, async request => {
    const owner = await requireOwner(pool, request)
    const { definitionId } = validate(definitionParams, request.params)
    const { versionId, expectedActiveVersionId } = validate(activationRequest, request.body)
    const result = await auditedChange(pool, humanAudit(owner, request.id), 'widget.activate', [definitionId, versionId],
      db => activateWidgetVersion(db, definitionId, versionId, expectedActiveVersionId))
    for (const displayId of result.affectedDisplayIds) changes.emit('display', displayId)
    return result.definition
  })

  app.delete('/api/v1/widgets/:definitionId', async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { definitionId } = validate(definitionParams, request.params)
    await auditedChange(pool, humanAudit(owner, request.id), 'widget.retire', [definitionId], db => retireWidgetDefinition(db, definitionId))
    return reply.code(204).send()
  })
}
