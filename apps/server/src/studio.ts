import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { builtinLight, draftConfigSchema, fieldIssues, publishedDisplaySchema, referenceProfile } from '@haku/contracts'
import type { DisplayDraft, DisplaySummary, DraftConfig } from '@haku/contracts'
import { requireOwner } from './auth.ts'
import { displayRow, revision, transaction } from './db.ts'
import type { DisplayRow } from './db.ts'
import { ApiError, input } from './http.ts'
import type { Lights } from './lights.ts'

const paramsSchema = z.object({ id: z.uuid() })
const expectedDraftVersion = z.int().nonnegative()
const expectedActiveRevisionId = z.uuid().nullable()

function draft(row: DisplayRow): DisplayDraft {
  return { version: 1, displayId: row.id, draftVersion: row.draft_version, activeRevisionId: row.active_revision_id, config: row.draft }
}

function checkDraft(row: DisplayRow, expected: number) {
  if (row.draft_version !== expected) throw new ApiError(409, 'DRAFT_CHANGED', 'The draft changed. Reload it before applying your changes.')
}

export function checkRevision(activeRevisionId: string | null, expected: string | null) {
  if (activeRevisionId !== expected) throw new ApiError(409, 'REVISION_CHANGED', 'The active publication changed. Reload it and try again.', { activeRevisionId })
}

export function studioRoutes(app: FastifyInstance, pool: Pool, lights: Lights, changed: (displayId: string) => void) {
  app.get('/api/v1/studio/displays', async (request) => {
    await requireOwner(pool, request)
    const { rows } = await pool.query<DisplaySummary>(`SELECT d.id,d.name,d.active_revision_id AS "activeRevisionId",
      d.last_seen_at AS "lastSeenAt", p.id AS "pairingId" FROM haku_display d
      LEFT JOIN haku_pairing p ON p.display_id=d.id AND p.revoked_at IS NULL ORDER BY d.created_at,d.id`)
    return rows
  })

  app.post('/api/v1/studio/displays', async (request, reply) => {
    await requireOwner(pool, request)
    const { name } = input(z.strictObject({ name: z.string().trim().min(1).max(80) }), request.body)
    const id = randomUUID()
    const pageId = randomUUID()
    const config: DraftConfig = {
      defaultOrientation: 'landscape', profiles: { landscape: referenceProfile }, homePageId: pageId, pageOrder: [pageId],
      pages: [{ id: pageId, title: 'Home', background: null, widgets: [], layouts: { landscape: { type: 'grid', placements: [] } } }],
    }
    await pool.query('INSERT INTO haku_display(id,name,draft) VALUES($1,$2,$3)', [id, name, config])
    return reply.code(201).send({ id, name, activeRevisionId: null, pairingId: null, lastSeenAt: null })
  })

  app.get('/api/v1/studio/displays/:id/draft', async (request) => {
    await requireOwner(pool, request)
    const { id } = input(paramsSchema, request.params)
    return draft(await displayRow(pool, id))
  })
  app.put('/api/v1/studio/displays/:id/draft', async (request) => {
    await requireOwner(pool, request)
    const { id } = input(paramsSchema, request.params)
    const body = input(z.strictObject({ expectedDraftVersion, config: draftConfigSchema }), request.body)
    return transaction(pool, async (db) => {
      const row = await displayRow(db, id, true)
      checkDraft(row, body.expectedDraftVersion)
      const { rows: [saved] } = await db.query<DisplayRow>('UPDATE haku_display SET draft=$2,draft_version=draft_version+1 WHERE id=$1 RETURNING *', [id, body.config])
      return draft(saved)
    })
  })
  app.post('/api/v1/studio/displays/:id/publish', async (request, reply) => {
    await requireOwner(pool, request)
    const { id } = input(paramsSchema, request.params)
    const body = input(z.strictObject({ expectedDraftVersion, expectedActiveRevisionId }), request.body)
    const published = await transaction(pool, async (db) => {
      const row = await displayRow(db, id, true)
      checkDraft(row, body.expectedDraftVersion)
      checkRevision(row.active_revision_id, body.expectedActiveRevisionId)
      const parsed = publishedDisplaySchema.safeParse({
        version: 1, displayId: id, revisionId: randomUUID(), publishedAt: new Date().toISOString(),
        config: row.draft, definitions: [builtinLight],
      })
      if (!parsed.success) throw new ApiError(422, 'INVALID_PUBLICATION', 'Resolve the publication issues first.', { issues: fieldIssues(parsed.error) })
      const known = new Set((await lights.resources(db)).map(({ id }) => id))
      const bindings = parsed.data.config.pages.flatMap((page, pageIndex) => page.widgets.map((widget, widgetIndex) => ({
        instance_id: widget.id, resource_id: widget.bindings.light,
        path: `/config/pages/${pageIndex}/widgets/${widgetIndex}/bindings/light`,
      })))
      const invalid = bindings.filter(({ resource_id }) => !known.has(resource_id))
      if (invalid.length) throw new ApiError(422, 'INVALID_PUBLICATION', 'Resolve the light bindings first.', {
        issues: invalid.map(({ path }) => ({ path, code: 'UNKNOWN_LIGHT', message: 'Choose a light from the current integration.' })),
      })
      const { revisionId, publishedAt } = parsed.data
      await db.query('INSERT INTO haku_revision(display_id,id,document) VALUES($1,$2,$3)', [id, revisionId, parsed.data])
      await db.query('UPDATE haku_display SET active_revision_id=$2 WHERE id=$1', [id, revisionId])
      await db.query(`DELETE FROM haku_control_grant g WHERE g.display_id=$1 AND NOT EXISTS
        (SELECT 1 FROM jsonb_to_recordset($2::jsonb) AS b(instance_id text,resource_id text)
        WHERE b.instance_id=g.instance_id AND b.resource_id=g.resource_id)`, [id, JSON.stringify(bindings)])
      return { revisionId, publishedAt }
    })
    changed(id)
    return reply.code(201).send(published)
  })

  app.get('/api/v1/studio/displays/:id/published', async (request) => {
    await requireOwner(pool, request)
    const { id } = input(paramsSchema, request.params)
    const { rows: [row] } = await pool.query(`SELECT r.document AS display,
      ARRAY(SELECT instance_id FROM haku_control_grant WHERE display_id=d.id) AS grants
      FROM haku_display d LEFT JOIN haku_revision r ON r.display_id=d.id AND r.id=d.active_revision_id WHERE d.id=$1`, [id])
    if (!row) throw new ApiError(404, 'DISPLAY_NOT_FOUND', 'This display does not exist.')
    return row
  })
  app.put('/api/v1/studio/displays/:id/control-grants/:instanceId', async (request, reply) => {
    await requireOwner(pool, request)
    const { id, instanceId } = input(paramsSchema.extend({ instanceId: z.string().min(1).max(128) }), request.params)
    const body = input(z.strictObject({ expectedActiveRevisionId: z.uuid(), resourceId: z.string().min(1).max(128), action: z.literal('setPower'), enabled: z.boolean() }), request.body)
    await transaction(pool, async (db) => {
      const row = await displayRow(db, id, true)
      checkRevision(row.active_revision_id, body.expectedActiveRevisionId)
      const published = await revision(db, id, body.expectedActiveRevisionId)
      const widget = published?.config.pages.flatMap((page) => page.widgets).find((item) => item.id === instanceId)
      if (!widget || widget.bindings.light !== body.resourceId) throw new ApiError(409, 'BINDING_CHANGED', 'The published light binding changed.')
      if (body.enabled) {
        if (!(await lights.resources(db)).some(({ id }) => id === body.resourceId)) {
          throw new ApiError(409, 'BINDING_CHANGED', 'This light must be rebound before granting control.')
        }
        await db.query('INSERT INTO haku_control_grant(display_id,instance_id,resource_id,action) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING', [id, instanceId, body.resourceId, body.action])
      } else {
        await db.query('DELETE FROM haku_control_grant WHERE display_id=$1 AND instance_id=$2 AND resource_id=$3 AND action=$4', [id, instanceId, body.resourceId, body.action])
      }
    })
    changed(id)
    return reply.code(204).send()
  })

  app.get('/api/v1/studio/resources', async (request) => {
    await requireOwner(pool, request)
    input(z.strictObject({ capability: z.literal('light.v1') }), request.query)
    return lights.resources()
  })
}
