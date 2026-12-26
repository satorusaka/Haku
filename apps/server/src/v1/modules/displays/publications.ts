import { randomUUID } from 'node:crypto'
import type { Pool, PoolClient } from 'pg'
import { v1ConfigurationSchema, v1PublicationIssues, withBuiltInCovers, withoutRemovedWidgets, withoutWorkBoard } from '@haku/contracts'
import type { V1Configuration, V1DraftParking } from '@haku/contracts'
import { inV1Transaction } from '../../database.ts'
import { V1Problem } from '../../problem.ts'
import { displayEventKinds } from '@haku/contracts/widgets'
import { lockActiveWidgetVersions } from '../widgets/catalog.ts'
import { recordAudit } from '../operations/audit.ts'
import type { AuditActor } from '../operations/audit.ts'
import { prepareRevisionBindings, writeRevisionBindings } from './revision-bindings.ts'
import { readDisplay, readDraft } from './store.ts'
import { backgroundPhotos, photoSourceIssue, recordDisplayPhotos, widgetPhotos } from '../photos/playlists.ts'
import { configurationImages, missingImages } from '../backgrounds/images.ts'

export const maximumDraftVersion = 2147483647
type RevisionSummary = { id: string; displayId: string; publishedAt: Date }
type Revision = RevisionSummary & { configuration: V1Configuration }
const revisionColumns = 'id, display_id AS "displayId", published_at AS "publishedAt"'

export async function saveDraft(db: PoolClient, accountId: string, displayId: string, expectedVersion: number,
  configuration: V1Configuration, suppliedParking?: V1DraftParking) {
  const current = await readDraft(db, accountId, displayId)
  if (expectedVersion === maximumDraftVersion) throw new V1Problem(409, 'DRAFT_LIMIT', 'Conflict')
  if (expectedVersion !== current.version) throw new V1Problem(409, 'DRAFT_CHANGED', 'Conflict')
  const locations = new Map(configuration.pages.flatMap(page => page.widgets.map(widget => [widget.id, page] as const)))
  const parking = (suppliedParking ?? current.parking ?? []).filter(point => {
    const page = locations.get(point.instanceId)
    return page && configuration.profiles[point.orientation] &&
      !page.layouts[point.orientation]?.placements.some(item => item.instanceId === point.instanceId)
  })
  const { rows: [draft] } = await db.query<{ version: number }>(`
    UPDATE haku_v1.display_drafts SET document = $3, parked_positions = $4, version = version + 1
    WHERE display_id = $1 AND version = $2 RETURNING version
  `, [displayId, expectedVersion, configuration, JSON.stringify(parking)])
  if (!draft) throw new V1Problem(409, 'DRAFT_CHANGED', 'Conflict')
  return { version: draft.version, configuration, activeRevisionId: current.activeRevisionId, ...(parking.length ? { parking } : {}) }
}

function checkPublicationVersion(activeRevisionId: string | null, currentVersion: number, expectedRevisionId: string | null, expectedVersion: number) {
  if (activeRevisionId !== expectedRevisionId) {
    throw new V1Problem(409, 'REVISION_CHANGED', 'Conflict', undefined, { currentRevisionId: activeRevisionId })
  }
  if (currentVersion !== expectedVersion) throw new V1Problem(409, 'DRAFT_CHANGED', 'Conflict')
}

export async function publishDisplay(
  pool: Pool, accountId: string, displayId: string, expectedVersion: number, expectedRevisionId: string | null, audit: AuditActor
) {
  // Authorize and read the candidate before opening the transaction that locks definitions before the Space.
  const draft = await inV1Transaction(pool, db => readDraft(db, accountId, displayId))
  checkPublicationVersion(draft.activeRevisionId, draft.version, expectedRevisionId, expectedVersion)
  // Widgets on the work board stay in the draft: nothing about them is checked or published (HAK-730).
  const configuration = withoutWorkBoard(await withoutRetiredWidgets(pool, v1ConfigurationSchema.parse(draft.configuration)))
  const issues = v1PublicationIssues(configuration, true)
  // A background image must still exist; the draft keeps it from being deleted, but it may predate an upload's removal.
  const missing = new Set(await missingImages(pool, configurationImages(configuration)))
  if (missing.size) {
    const backgrounds = configuration.pages.map((page, index) => [`/configuration/pages/${index}/background`, page.background] as const)
    for (const [path, background] of backgrounds) {
      if (background?.type === 'image' && missing.has(background.imageId)) {
        issues.push({ path, code: 'IMAGE_MISSING', message: 'Choose a background image that is still in the library.' })
      }
    }
  }
  for (const [index, page] of configuration.pages.entries()) {
    const path = `/configuration/pages/${index}`
    const chosen = [{ photos: backgroundPhotos(page.background), path: path + '/background' },
      ...widgetPhotos(page.widgets).map(widget => ({ photos: widget.photos, path: `${path}/widgets/${widget.index}/settings/${widget.key}` }))]
    for (const { photos, path } of chosen) {
      const issue = await photoSourceIssue(pool, photos, path)
      if (issue) issues.push(issue)
    }
  }
  if (issues.length) throw new V1Problem(422, 'INVALID_PUBLICATION', 'Unprocessable Content', undefined, { issues })
  // A Full Page widget's complications (doc 29) pin their own versions too, and so do the built-in covers (HAK-417).
  const builtInKeys = new Map((await pool.query<{ key: string; id: string }>(
    'SELECT key, id FROM haku_v1.widget_definitions WHERE key = ANY($1::text[]) AND NOT retired',
    [Object.values(displayEventKinds).flatMap(kind => 'builtInCover' in kind ? [kind.builtInCover] : [])],
  )).rows.map(row => [row.key, row.id]))
  const builtIns = withBuiltInCovers(configuration, key => builtInKeys.get(key)).pages.flatMap(page => page.widgets.map(widget => widget.definitionId))
  const definitionIds = [...new Set([...builtIns, ...configuration.pages.flatMap(page => page.widgets.flatMap(widget =>
    [widget.definitionId, ...Object.values(widget.complications ?? {}).map(item => item.definitionId)]))])]
  return inV1Transaction(pool, async db => {
    const versions = await lockActiveWidgetVersions(db, definitionIds)
    const { activeRevisionId } = await readDisplay(db, accountId, displayId)
    const { rows: [stored] } = await db.query<{ version: number }>(
      'SELECT version FROM haku_v1.display_drafts WHERE display_id = $1', [displayId],
    )
    if (!stored) throw new Error('Registered display has no draft.')
    checkPublicationVersion(activeRevisionId, stored.version, expectedRevisionId, expectedVersion)
    // A kind with a built-in cover (Now playing for media) covers the display without anyone adding a cover (HAK-417).
    const active = new Set(versions.map(version => version.definitionId))
    const published = withBuiltInCovers(configuration, key => {
      const id = builtInKeys.get(key)
      return id && active.has(id) ? id : undefined
    })
    const bindings = await prepareRevisionBindings(db, displayId, published, versions)
    const revision = await appendRevision(db, displayId, published, bindings)
    await recordAudit(db, audit, 'display.publish', [displayId, revision.id])
    return revision
  })
}

/** A retired widget, such as a built-in Haku no longer ships, leaves the display when it is next published. */
export async function withoutRetiredWidgets(pool: Pool | PoolClient, configuration: V1Configuration) {
  const referenced = [...new Set(configuration.pages.flatMap(page => page.widgets.flatMap(widget =>
    [widget.definitionId, ...Object.values(widget.complications ?? {}).map(item => item.definitionId)])))]
  if (!referenced.length) return configuration
  const { rows } = await pool.query<{ id: string }>(
    'SELECT id FROM haku_v1.widget_definitions WHERE id = ANY($1::uuid[]) AND retired', [referenced],
  )
  const retired = new Set(rows.map(row => row.id))
  return retired.size ? withoutRemovedWidgets(configuration, item => retired.has(item.definitionId)) : configuration
}

export async function appendRevision(
  db: PoolClient, displayId: string, configuration: V1Configuration, bindings: Awaited<ReturnType<typeof prepareRevisionBindings>>,
  /** Made by a test build, so the next one takes its place in the display's history (HAK-618). */
  testBuild = false,
) {
  const id = randomUUID()
  const { rows: [revision] } = await db.query<Revision>(`
    INSERT INTO haku_v1.display_revisions (display_id, id, format_version, document, test_build)
    VALUES ($1, $2, $3, $4, $5)
    RETURNING ${revisionColumns}, document AS configuration
  `, [displayId, id, configuration.formatVersion, configuration, testBuild])
  await writeRevisionBindings(db, displayId, id, bindings)
  await db.query('UPDATE haku_v1.displays SET active_revision_id = $2 WHERE id = $1', [displayId, id])
  await recordDisplayPhotos(db, displayId)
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
