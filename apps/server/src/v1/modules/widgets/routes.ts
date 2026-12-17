import { fieldIssues, v2WidgetPackageMaxBytes, v2WidgetPackageSchemaFor } from '@haku/contracts'
import type { FieldIssue } from '@haku/contracts'
import { developmentEnvelope, parseManifest } from '@haku/contracts/v3'
import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { inV1Transaction } from '../../database.ts'
import { auditedChange, humanAudit, recordAudit } from '../operations/audit.ts'
import { createPaging, validate } from '../../http.ts'
import { V1Problem } from '../../problem.ts'
import { readCapabilityRegistry, readExtensionCapabilities } from '../extensions/capabilities.ts'
import { requireOwner, requireSession } from '../identity/http.ts'
import type { RuntimeChanges } from '../runtime/changes.ts'
import { activateWidgetVersion, retireWidgetDefinition } from './activation.ts'
import { listWidgets, listWidgetVersions, readWidgetVersion, stageWidgetVersion } from './catalog.ts'
import type { WidgetPackage } from './catalog.ts'
import { readV3Registry, v2Publishing } from './format.ts'
import type { WidgetFormat, WidgetPublishing } from './format.ts'

const id = z.uuid().toLowerCase()
const definitionParams = z.strictObject({ definitionId: id })
const versionParams = definitionParams.extend({ versionId: id })
const activationRequest = z.strictObject({ versionId: id, expectedActiveVersionId: id.nullable() })

const packageIssues = (issues: FieldIssue[]) => issues.slice(0, 100).map(issue => ({
  ...issue, path: issue.path.slice(0, 512), message: issue.message.slice(0, 256),
}))

/** Checks an uploaded package in the server's widget format; an imported widget may use any installed extension's capabilities. */
async function parsePackage(pool: Pool, format: WidgetFormat, source: string): Promise<WidgetPackage> {
  if (format === 3) {
    // The shared v3 parser reads the source itself, so duplicate members and the size envelope are checked too.
    const { manifest, diagnostics } = parseManifest(source, await readV3Registry(pool))
    const errors = diagnostics.filter(item => item.severity === 'error')
    if (!manifest || errors.length) {
      throw new V1Problem(422, 'INVALID_WIDGET_PACKAGE', 'Unprocessable Content', undefined, {
        issues: packageIssues(errors.map(item => ({ path: item.path, code: item.code, message: item.hint }))),
      })
    }
    // Complications (doc 29) are stored beside widgets: a Full Page widget's slots pin them. They have no layouts, so
    // publication refuses one placed as a widget (NOT_A_WIDGET) and Studio's catalog lists widgets only.
    return manifest as WidgetPackage
  }
  let body: unknown
  try { body = JSON.parse(source) } catch { throw new V1Problem(400, 'INVALID_INPUT', 'Bad Request') }
  const manifest = v2WidgetPackageSchemaFor(await readCapabilityRegistry(pool)).safeParse(body)
  if (!manifest.success) {
    throw new V1Problem(422, 'INVALID_WIDGET_PACKAGE', 'Unprocessable Content', undefined, { issues: packageIssues(fieldIssues(manifest.error)) })
  }
  return manifest.data
}

export function registerWidgetRoutes(
  app: FastifyInstance, pool: Pool, cursorKey: Buffer, changes: RuntimeChanges, publishing: WidgetPublishing = v2Publishing,
) {
  const { readPage, pageOf } = createPaging(cursorKey)
  const { format } = publishing

  app.get('/api/v1/widgets', async request => {
    const actor = await requireSession(pool, request)
    const page = readPage(`widgets:${actor.id}`, request)
    return pageOf(page, await listWidgets(pool, page.after, page.count, format))
  })

  // The import keeps the request body as text, so the package parser sees exactly what was sent.
  app.register(async scope => {
    scope.removeContentTypeParser('application/json')
    scope.addContentTypeParser('application/json', { parseAs: 'string' }, (_request, body, done) => done(null, body))
    scope.post('/api/v1/widgets/imports', { bodyLimit: Math.max(v2WidgetPackageMaxBytes, developmentEnvelope.bytes) }, async (request, reply) => {
      const owner = await requireOwner(pool, request)
      if (!/^application\/json\b/i.test(request.headers['content-type'] ?? '')) throw new V1Problem(415, 'UNSUPPORTED_CONTENT_TYPE', 'Unsupported Media Type')
      if (typeof request.body !== 'string') throw new V1Problem(400, 'INVALID_INPUT', 'Bad Request')
      const manifest = await parsePackage(pool, format, request.body)
      const version = await inV1Transaction(pool, async db => {
        const staged = await stageWidgetVersion(db, manifest)
        await recordAudit(db, humanAudit(owner, request.id), 'widget.stage', [staged.definitionId, staged.id])
        return staged
      })
      return reply.code(201).send(version)
    })
  })

  // The extension capabilities installed widgets may read, so Studio draws their previews against the same registry as
  // displays (HAK-362). Anyone signed in sees the widgets, so they may see what the widgets read.
  app.get('/api/v1/capabilities', async request => {
    await requireSession(pool, request)
    return { items: await readExtensionCapabilities(pool) }
  })

  app.get('/api/v1/widgets/:definitionId/versions', async request => {
    const owner = await requireOwner(pool, request)
    const { definitionId } = validate(definitionParams, request.params)
    const page = readPage(`widget-versions:${owner.id}:${definitionId}`, request)
    return pageOf(page, await listWidgetVersions(pool, definitionId, page.after, page.count, format))
  })

  app.get('/api/v1/widgets/:definitionId/versions/:versionId', async request => {
    const actor = await requireSession(pool, request)
    const { definitionId, versionId } = validate(versionParams, request.params)
    return readWidgetVersion(pool, definitionId, versionId, actor.role === 'owner', format)
  })

  app.put('/api/v1/widgets/:definitionId/active', { bodyLimit: 4096 }, async request => {
    const owner = await requireOwner(pool, request)
    const { definitionId } = validate(definitionParams, request.params)
    const { versionId, expectedActiveVersionId } = validate(activationRequest, request.body)
    const result = await auditedChange(pool, humanAudit(owner, request.id), 'widget.activate', [definitionId, versionId],
      db => activateWidgetVersion(db, definitionId, versionId, expectedActiveVersionId, publishing))
    for (const displayId of result.affectedDisplayIds) changes.emit('display', displayId)
    return result.definition
  })

  app.delete('/api/v1/widgets/:definitionId', async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { definitionId } = validate(definitionParams, request.params)
    await auditedChange(pool, humanAudit(owner, request.id), 'widget.retire', [definitionId], db => retireWidgetDefinition(db, definitionId, format))
    return reply.code(204).send()
  })
}
