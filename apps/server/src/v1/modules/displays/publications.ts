import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { v1ConfigurationSchema, v1PublicationIssues } from '@haku/contracts'
import type { V1Configuration } from '@haku/contracts'
import { V1Problem } from '../../problem.ts'
import { readDisplay } from './store.ts'

export const maximumDraftVersion = 2147483647
type RevisionSummary = { id: string; displayId: string; publishedAt: Date }
type Revision = RevisionSummary & { configuration: V1Configuration }
const revisionColumns = 'id, display_id AS "displayId", published_at AS "publishedAt"'

export async function saveDraft(db: PoolClient, accountId: string, displayId: string, expectedVersion: number, configuration: V1Configuration) {
  const { activeRevisionId } = await readDisplay(db, accountId, displayId)
  if (expectedVersion === maximumDraftVersion) throw new V1Problem(409, 'DRAFT_LIMIT', 'Conflict')
  const { rows: [draft] } = await db.query<{ version: number }>(`
    UPDATE haku_v1.display_drafts SET document = $3, version = version + 1
    WHERE display_id = $1 AND version = $2 RETURNING version
  `, [displayId, expectedVersion, configuration])
  if (!draft) throw new V1Problem(409, 'DRAFT_CHANGED', 'Conflict')
  return { version: draft.version, configuration, activeRevisionId }
}

export async function publishDisplay(db: PoolClient, accountId: string, displayId: string, expectedVersion: number, expectedRevisionId: string | null) {
  const { activeRevisionId } = await readDisplay(db, accountId, displayId)
  if (activeRevisionId !== expectedRevisionId) {
    throw new V1Problem(409, 'REVISION_CHANGED', 'Conflict', undefined, { currentRevisionId: activeRevisionId })
  }
  const { rows: [draft] } = await db.query<{ version: number; document: unknown }>(
    'SELECT version, document FROM haku_v1.display_drafts WHERE display_id = $1', [displayId],
  )
  if (!draft) throw new Error('Registered display has no draft.')
  if (draft.version !== expectedVersion) throw new V1Problem(409, 'DRAFT_CHANGED', 'Conflict')
  const configuration = v1ConfigurationSchema.parse(draft.document)
  const issues = v1PublicationIssues(configuration)
  if (issues.length) throw new V1Problem(422, 'INVALID_PUBLICATION', 'Unprocessable Content', undefined, { issues })
  if (configuration.pages.some(page => page.widgets.length)) {
    throw new V1Problem(422, 'WIDGET_CATALOG_REQUIRED', 'Unprocessable Content', undefined, { issues: [
      { path: '/configuration/pages', code: 'WIDGET_CATALOG_REQUIRED', message: 'Publishing widgets requires catalog and resource validation.' },
    ] })
  }

  const id = randomUUID()
  const { rows: [revision] } = await db.query<Revision>(`
    INSERT INTO haku_v1.display_revisions (display_id, id, format_version, document)
    VALUES ($1, $2, $3, $4)
    RETURNING ${revisionColumns}, document AS configuration
  `, [displayId, id, configuration.formatVersion, configuration])
  await db.query('UPDATE haku_v1.displays SET active_revision_id = $2 WHERE id = $1', [displayId, id])
  return revision
}

export async function listRevisions(db: PoolClient, accountId: string, displayId: string, after: string | null, limit: number) {
  await readDisplay(db, accountId, displayId)
  const { rows } = await db.query<RevisionSummary>(`
    SELECT ${revisionColumns} FROM haku_v1.display_revisions
    WHERE display_id = $1 AND ($2::uuid IS NULL OR id > $2)
    ORDER BY id LIMIT $3
  `, [displayId, after, limit])
  return rows
}

export async function readRevision(db: PoolClient, accountId: string, displayId: string, revisionId: string) {
  await readDisplay(db, accountId, displayId)
  const { rows: [revision] } = await db.query<Revision>(`
    SELECT ${revisionColumns}, document AS configuration FROM haku_v1.display_revisions
    WHERE display_id = $1 AND id = $2
  `, [displayId, revisionId])
  if (!revision) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  return revision
}
