import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { calibratedConfiguration, v1ConfigurationSchema, type GridProfile, type V1DraftParking } from '@haku/contracts'
import { recordDisplayPhotos } from '../photos/playlists.ts'
import { V1Problem } from '../../problem.ts'
import { requireSpaceAccess } from '../spaces/store.ts'

export type Display = {
  id: string
  spaceId: string
  name: string
  activeRevisionId: string | null
  lastSeenAt: Date | null
  archived: boolean
}

const displayColumns = `
  id, space_id AS "spaceId", name, active_revision_id AS "activeRevisionId", archived,
  GREATEST(last_seen_at, (SELECT max(pairing.last_seen_at)
    FROM haku_v1.display_pairings AS pairing WHERE pairing.display_id = displays.id)) AS "lastSeenAt"
`

function notFound() {
  return new V1Problem(404, 'NOT_FOUND', 'Not Found')
}

export async function readDisplay(db: PoolClient, accountId: string, displayId: string) {
  const { rows: [location] } = await db.query<{ space_id: string }>(
    'SELECT space_id FROM haku_v1.displays WHERE id = $1 AND NOT archived', [displayId],
  )
  if (!location) throw notFound()
  await requireSpaceAccess(db, accountId, location.space_id)
  const { rows: [display] } = await db.query<Display>(
    `SELECT ${displayColumns} FROM haku_v1.displays WHERE id = $1 AND NOT archived`, [displayId],
  )
  if (!display) throw notFound()
  return display
}

export async function listDisplays(db: PoolClient, accountId: string, spaceId: string, after: string | null, limit: number) {
  await requireSpaceAccess(db, accountId, spaceId)
  const { rows } = await db.query<Display & {
    publishedAt: Date | null; profile: GridProfile | null; publishedControlCount: number; widgetsToPlace: number
  }>(`
    WITH selected AS (
      SELECT ${displayColumns} FROM haku_v1.displays
      WHERE space_id = $1 AND NOT archived AND ($2::uuid IS NULL OR id > $2)
      ORDER BY id LIMIT $3
    )
    SELECT selected.*, revision.published_at AS "publishedAt",
      config.document #> ARRAY['profiles', config.document->>'defaultOrientation'] AS profile,
      (SELECT count(*)::integer FROM haku_v1.display_revision_bindings AS binding
        WHERE binding.display_id = selected.id AND binding.revision_id = selected."activeRevisionId"
          AND cardinality(binding.actions) > 0) AS "publishedControlCount",
      -- Widgets a refit left out have no position on the work board yet (HAK-731).
      (SELECT count(DISTINCT point->>'instanceId')::integer FROM jsonb_array_elements(draft.parked_positions) AS point
        WHERE point->'x' IS NULL) AS "widgetsToPlace"
    FROM selected
    LEFT JOIN haku_v1.display_drafts AS draft ON draft.display_id = selected.id
    LEFT JOIN haku_v1.display_revisions AS revision ON revision.display_id = selected.id AND revision.id = selected."activeRevisionId"
    CROSS JOIN LATERAL (SELECT COALESCE(revision.document, draft.document) AS document) AS config
    ORDER BY selected.id`, [spaceId, after, limit])
  return rows
}

export async function createDisplay(db: PoolClient, accountId: string, spaceId: string, name: string,
  screen?: { widthCssPx: number; heightCssPx: number }) {
  await requireSpaceAccess(db, accountId, spaceId)
  const id = randomUUID()
  const pageId = randomUUID()
  const { rows: [display] } = await db.query<Display>(
    `INSERT INTO haku_v1.displays (id, space_id, name) VALUES ($1, $2, $3) RETURNING ${displayColumns}`,
    [id, spaceId, name],
  )
  const document = {
    formatVersion: 1,
    defaultOrientation: 'landscape',
    // No screen size yet: calibrating the display on first pairing sets it, or Studio picks one (ADR-028).
    profiles: {},
    homePageId: pageId,
    pageOrder: [pageId],
    pages: [{ id: pageId, name: 'Home', background: null, widgets: [], layouts: {} }],
  }
  const sized = screen ? calibratedConfiguration(v1ConfigurationSchema.parse(document), screen) : null
  if (screen && !sized) throw new V1Problem(422, 'SCREEN_TOO_SMALL', 'Unprocessable Content')
  await db.query('INSERT INTO haku_v1.display_drafts (display_id, document) VALUES ($1, $2)', [id, sized?.configuration ?? document])
  return display
}

export async function renameDisplay(db: PoolClient, accountId: string, displayId: string, name: string) {
  await readDisplay(db, accountId, displayId)
  const { rows: [display] } = await db.query<Display>(
    `UPDATE haku_v1.displays SET name = $2 WHERE id = $1 RETURNING ${displayColumns}`, [displayId, name],
  )
  return display
}

/** Move a display to another Space. The pairing stays; the stream reads the new Space's shares on the next change. */
export async function moveDisplay(db: PoolClient, accountId: string, displayId: string, spaceId: string) {
  const current = await readDisplay(db, accountId, displayId)
  if (current.spaceId === spaceId) return { display: current, from: null }
  await requireSpaceAccess(db, accountId, spaceId)
  const { rows: [display] } = await db.query<Display>(
    `UPDATE haku_v1.displays SET space_id = $2 WHERE id = $1 RETURNING ${displayColumns}`, [displayId, spaceId],
  )
  return { display, from: current.spaceId }
}

export async function archiveDisplay(db: PoolClient, accountId: string, displayId: string) {
  await readDisplay(db, accountId, displayId)
  await db.query('UPDATE haku_v1.displays SET archived = true WHERE id = $1', [displayId])
  await recordDisplayPhotos(db, displayId)
  await db.query('DELETE FROM haku_v1.display_requests WHERE display_id = $1', [displayId])
  await db.query('UPDATE haku_v1.display_pairings SET revoked_at = clock_timestamp() WHERE display_id = $1 AND revoked_at IS NULL', [displayId])
}

export async function readDraft(db: PoolClient, accountId: string, displayId: string) {
  const { activeRevisionId } = await readDisplay(db, accountId, displayId)
  const { rows: [draft] } = await db.query<{ version: number; configuration: unknown; parking: V1DraftParking }>(
    'SELECT version, document AS configuration, parked_positions AS parking FROM haku_v1.display_drafts WHERE display_id = $1', [displayId],
  )
  if (!draft) throw new Error('Registered display has no draft.')
  return { version: draft.version, configuration: draft.configuration, activeRevisionId,
    ...(draft.parking.length ? { parking: draft.parking } : {}) }
}
