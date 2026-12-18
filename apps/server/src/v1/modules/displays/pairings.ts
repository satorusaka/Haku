import type { Pool, PoolClient } from 'pg'
import type { V1DisplayPresenceReport, V1DisplayScreen, V1ScreenClient } from '@haku/contracts'
import { V1Problem } from '../../problem.ts'
import { digestToken, isOpaqueToken } from '../identity/sessions.ts'
import { lockSpace } from '../spaces/store.ts'
import { readDisplay } from './store.ts'
import { noticeStudio } from '../studio/changes.ts'

type Pairing = { id: string; displayId: string; createdAt: Date; lastSeenAt: Date; revokedAt: Date | null }
type DisplaySession = { pairingId: string; displayId: string; displayName: string; activeRevisionId: string | null }
export const displayCookie = 'haku_display'

const onlineWindow = "interval '2 minutes'"

/** What a paired screen reports when its page changes and on each reconnect (HAK-412). Studio hears when it shows something new. */
export async function reportPresence(db: Pick<PoolClient, 'query'>, pairingId: string, report: V1DisplayPresenceReport) {
  const { rows: [row] } = await db.query<{ displayId: string; changed: boolean }>(`
    WITH before AS (
      SELECT id, showing_revision_id, showing_page_id, showing_since, screen, app_version
      FROM haku_v1.display_pairings WHERE id = $1 AND revoked_at IS NULL
    )
    UPDATE haku_v1.display_pairings AS pairing SET screen = $2, app_version = $3,
      showing_since = CASE WHEN pairing.showing_since IS NOT NULL AND pairing.showing_revision_id IS NOT DISTINCT FROM $4::uuid
        AND pairing.showing_page_id IS NOT DISTINCT FROM $5 THEN pairing.showing_since ELSE statement_timestamp() END,
      showing_revision_id = $4, showing_page_id = $5
    FROM before WHERE pairing.id = before.id
    RETURNING pairing.display_id AS "displayId",
      (before.showing_since IS NULL OR before.showing_revision_id IS DISTINCT FROM $4::uuid OR before.showing_page_id IS DISTINCT FROM $5
        OR before.screen IS DISTINCT FROM $2::jsonb OR before.app_version IS DISTINCT FROM $3) AS changed
  `, [pairingId, report.screen, report.appVersion, report.revisionId, report.pageId])
  if (row?.changed) noticeStudio(db, { topic: 'screen', ids: [row.displayId], audience: 'owner' })
}

/** The browser paired with a display, for Studio's overview; null when none is. */
export async function readDisplayScreen(db: PoolClient, accountId: string, displayId: string): Promise<V1DisplayScreen> {
  await readDisplay(db, accountId, displayId)
  const { rows: [row] } = await db.query<{
    pairingId: string; pairedAt: Date; lastSeenAt: Date; online: boolean; client: V1ScreenClient | null
    screen: NonNullable<V1DisplayScreen>['screen']; appVersion: string | null
    revisionId: string | null; pageId: string | null; since: Date | null
  }>(`
    SELECT id AS "pairingId", created_at AS "pairedAt", last_seen_at AS "lastSeenAt",
      last_seen_at > statement_timestamp() - ${onlineWindow} AS online, client, screen, app_version AS "appVersion",
      showing_revision_id AS "revisionId", showing_page_id AS "pageId", showing_since AS since
    FROM haku_v1.display_pairings WHERE display_id = $1 AND revoked_at IS NULL
  `, [displayId])
  if (!row) return null
  return {
    pairingId: row.pairingId, pairedAt: row.pairedAt.toISOString(), lastSeenAt: row.lastSeenAt.toISOString(), online: row.online,
    // Pairings made with links before device-first pairing didn't record their browser.
    client: row.client ?? { browser: 'Browser', os: 'Unknown', address: 'unknown' },
    screen: row.screen, appVersion: row.appVersion,
    showing: row.since ? { revisionId: row.revisionId, pageId: row.pageId, since: row.since.toISOString() } : null,
  }
}

export async function listPairings(db: PoolClient, accountId: string, displayId: string, after: string | null, limit: number) {
  await readDisplay(db, accountId, displayId)
  const { rows } = await db.query<Pairing>(`
    SELECT id, display_id AS "displayId", created_at AS "createdAt", last_seen_at AS "lastSeenAt", revoked_at AS "revokedAt"
    FROM haku_v1.display_pairings
    WHERE display_id = $1 AND ($2::uuid IS NULL OR id > $2)
    ORDER BY id LIMIT $3`, [displayId, after, limit])
  return rows
}

export async function revokePairing(db: PoolClient, accountId: string, displayId: string, pairingId: string) {
  await readDisplay(db, accountId, displayId)
  const result = await db.query(`
    UPDATE haku_v1.display_pairings SET revoked_at = COALESCE(revoked_at, clock_timestamp())
    WHERE display_id = $1 AND id = $2
  `, [displayId, pairingId])
  if (result.rowCount !== 1) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
}

/** A paired display unpairs itself from its settings page. */
export async function endOwnPairing(db: PoolClient, pairingId: string) {
  await db.query('UPDATE haku_v1.display_pairings SET revoked_at = COALESCE(revoked_at, clock_timestamp()) WHERE id = $1', [pairingId])
}

/** A pairing ends when it's revoked, or when the Owner retires its display (which also revokes it); the display says which. */
function ended(retired: boolean) {
  return new V1Problem(410, retired ? 'DISPLAY_RETIRED' : 'PAIRING_REVOKED', 'Gone')
}

export async function readDisplaySession(pool: Pool | PoolClient, token: string | undefined) {
  if (!isOpaqueToken(token)) throw new V1Problem(401, 'PAIRING_REQUIRED', 'Unauthorized')
  const digest = digestToken(token)
  const { rows: [session] } = await pool.query<DisplaySession & { cameOnline: boolean }>(`
    WITH before AS (SELECT id, last_seen_at FROM haku_v1.display_pairings WHERE token_digest = $1 AND revoked_at IS NULL)
    UPDATE haku_v1.display_pairings AS pairing
    SET last_seen_at = GREATEST(pairing.last_seen_at, statement_timestamp())
    FROM haku_v1.displays AS display, before
    WHERE pairing.id = before.id AND pairing.display_id = display.id AND NOT display.archived
    RETURNING pairing.id AS "pairingId", pairing.display_id AS "displayId", display.name AS "displayName",
      display.active_revision_id AS "activeRevisionId", before.last_seen_at <= statement_timestamp() - ${onlineWindow} AS "cameOnline"
  `, [digest])
  if (session) {
    const { cameOnline, ...rest } = session
    // A screen that was offline is back: its overview and the tray's offline row change (HAK-424).
    if (cameOnline) noticeStudio(pool, { topic: 'screen', ids: [rest.displayId], audience: 'owner' }, { topic: 'notifications', ids: [rest.displayId] })
    return rest
  }
  const { rows: [known] } = await pool.query<{ retired: boolean }>(`
    SELECT display.archived AS retired
    FROM haku_v1.display_pairings AS pairing JOIN haku_v1.displays AS display ON display.id = pairing.display_id
    WHERE pairing.token_digest = $1
  `, [digest])
  if (known) throw ended(known.retired)
  throw new V1Problem(401, 'PAIRING_REQUIRED', 'Unauthorized')
}

export async function lockDisplaySession(db: PoolClient, token: string | undefined) {
  if (!isOpaqueToken(token)) throw new V1Problem(401, 'PAIRING_REQUIRED', 'Unauthorized')
  const { rows: [position] } = await db.query<{ space_id: string; revoked: boolean; retired: boolean }>(`
    SELECT display.space_id, (pairing.revoked_at IS NOT NULL OR display.archived) AS revoked,
      display.archived AS retired
    FROM haku_v1.display_pairings AS pairing JOIN haku_v1.displays AS display ON display.id = pairing.display_id
    WHERE pairing.token_digest = $1
  `, [digestToken(token)])
  if (!position) throw new V1Problem(401, 'PAIRING_REQUIRED', 'Unauthorized')
  if (position.revoked) throw ended(position.retired)
  await lockSpace(db, position.space_id)
  return { ...await readDisplaySession(db, token), spaceId: position.space_id }
}
