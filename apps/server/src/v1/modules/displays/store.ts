import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { referenceProfile } from '@haku/contracts'
import { V1Problem } from '../../problem.ts'
import { lockSpace } from '../spaces/store.ts'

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

// Linearizes visibility with membership changes, display archive, and Space archive.
export async function requireDisplaySpace(db: PoolClient, accountId: string, spaceId: string) {
  await lockSpace(db, spaceId)
  const result = await db.query(`
    SELECT 1 FROM haku_v1.spaces AS space
    JOIN haku_v1.accounts AS account ON account.id = $1 AND account.enabled
    JOIN haku_v1.installation AS installation ON installation.singleton
    WHERE space.id = $2 AND NOT space.archived AND (
      installation.owner_user_id = account.id OR EXISTS (
        SELECT FROM haku_v1.space_memberships AS membership
        WHERE membership.account_id = account.id AND membership.space_id = space.id
      )
    )`, [accountId, spaceId])
  if (!result.rowCount) throw notFound()
}

export async function readDisplay(db: PoolClient, accountId: string, displayId: string) {
  const { rows: [location] } = await db.query<{ space_id: string }>(
    'SELECT space_id FROM haku_v1.displays WHERE id = $1 AND NOT archived', [displayId],
  )
  if (!location) throw notFound()
  await requireDisplaySpace(db, accountId, location.space_id)
  const { rows: [display] } = await db.query<Display>(
    `SELECT ${displayColumns} FROM haku_v1.displays WHERE id = $1 AND NOT archived`, [displayId],
  )
  if (!display) throw notFound()
  return display
}

export async function listDisplays(db: PoolClient, accountId: string, spaceId: string, after: string | null, limit: number) {
  await requireDisplaySpace(db, accountId, spaceId)
  const { rows } = await db.query<Display>(`
    SELECT ${displayColumns} FROM haku_v1.displays
    WHERE space_id = $1 AND NOT archived AND ($2::uuid IS NULL OR id > $2)
    ORDER BY id LIMIT $3`, [spaceId, after, limit])
  return rows
}

export async function createDisplay(db: PoolClient, accountId: string, spaceId: string, name: string) {
  await requireDisplaySpace(db, accountId, spaceId)
  const id = randomUUID()
  const pageId = randomUUID()
  const { rows: [display] } = await db.query<Display>(
    `INSERT INTO haku_v1.displays (id, space_id, name) VALUES ($1, $2, $3) RETURNING ${displayColumns}`,
    [id, spaceId, name],
  )
  const document = {
    formatVersion: 1,
    defaultOrientation: 'landscape',
    profiles: { landscape: referenceProfile },
    homePageId: pageId,
    pageOrder: [pageId],
    pages: [{ id: pageId, name: 'Home', background: null, widgets: [], layouts: { landscape: { type: 'grid', placements: [] } } }],
  }
  await db.query('INSERT INTO haku_v1.display_drafts (display_id, document) VALUES ($1, $2)', [id, document])
  return display
}

export async function renameDisplay(db: PoolClient, accountId: string, displayId: string, name: string) {
  await readDisplay(db, accountId, displayId)
  const { rows: [display] } = await db.query<Display>(
    `UPDATE haku_v1.displays SET name = $2 WHERE id = $1 RETURNING ${displayColumns}`, [displayId, name],
  )
  return display
}

export async function archiveDisplay(db: PoolClient, accountId: string, displayId: string) {
  await readDisplay(db, accountId, displayId)
  await db.query('UPDATE haku_v1.displays SET archived = true WHERE id = $1', [displayId])
  await db.query('DELETE FROM haku_v1.display_pairing_links WHERE display_id = $1', [displayId])
  await db.query('UPDATE haku_v1.display_pairings SET revoked_at = clock_timestamp() WHERE display_id = $1 AND revoked_at IS NULL', [displayId])
}

export async function readDraft(db: PoolClient, accountId: string, displayId: string) {
  const { activeRevisionId } = await readDisplay(db, accountId, displayId)
  const { rows: [draft] } = await db.query<{ version: number; configuration: unknown }>(
    'SELECT version, document AS configuration FROM haku_v1.display_drafts WHERE display_id = $1', [displayId],
  )
  if (!draft) throw new Error('Registered display has no draft.')
  return { ...draft, activeRevisionId }
}
