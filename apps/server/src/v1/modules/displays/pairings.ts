import { randomUUID } from 'node:crypto'
import type { Pool, PoolClient } from 'pg'
import { V1Problem } from '../../problem.ts'
import { digestToken, isOpaqueToken, opaqueToken } from '../identity/sessions.ts'
import { lockSpace } from '../spaces/store.ts'
import { readDisplay } from './store.ts'

type Pairing = { id: string; displayId: string; createdAt: Date; lastSeenAt: Date; revokedAt: Date | null }
type DisplaySession = { pairingId: string; displayId: string; displayName: string; activeRevisionId: string | null }
export const displayCookie = 'haku_display'

function invalidLink() {
  return new V1Problem(403, 'INVALID_PAIRING_LINK', 'Forbidden')
}

export async function createPairingLink(db: PoolClient, accountId: string, displayId: string, origin: string) {
  await readDisplay(db, accountId, displayId)
  const code = opaqueToken()
  const { rows: [link] } = await db.query<{ expiresAt: Date }>(`
    INSERT INTO haku_v1.display_pairing_links (display_id, code_digest, expires_at)
    VALUES ($1, $2, clock_timestamp() + interval '10 minutes')
    ON CONFLICT (display_id) DO UPDATE SET code_digest = EXCLUDED.code_digest, expires_at = EXCLUDED.expires_at
    RETURNING expires_at AS "expiresAt"
  `, [displayId, digestToken(code)])
  const launchUrl = new URL('/display/' + displayId, origin)
  const pairingUrl = new URL(launchUrl)
  pairingUrl.hash = new URLSearchParams({ pair: code }).toString()
  return { launchUrl: launchUrl.href, pairingUrl: pairingUrl.href, expiresAt: link.expiresAt }
}

export async function redeemPairingLink(db: PoolClient, displayId: string, code: string) {
  const { rows: [location] } = await db.query<{ space_id: string }>(
    'SELECT space_id FROM haku_v1.displays WHERE id = $1 AND NOT archived', [displayId],
  )
  if (!location) throw invalidLink()
  await lockSpace(db, location.space_id)
  const { rows: [current] } = await db.query<{ activeRevisionId: string | null; displayName: string }>(
    'SELECT active_revision_id AS "activeRevisionId", name AS "displayName" FROM haku_v1.displays WHERE id = $1 AND NOT archived', [displayId],
  )
  if (!current) throw invalidLink()
  const redeemed = await db.query(`
    DELETE FROM haku_v1.display_pairing_links
    WHERE display_id = $1 AND code_digest = $2 AND expires_at > clock_timestamp()
  `, [displayId, digestToken(code)])
  if (redeemed.rowCount !== 1) throw invalidLink()

  await db.query('UPDATE haku_v1.display_pairings SET revoked_at = clock_timestamp() WHERE display_id = $1 AND revoked_at IS NULL', [displayId])
  const pairingId = randomUUID()
  const token = opaqueToken()
  await db.query(`
    INSERT INTO haku_v1.display_pairings (id, display_id, token_digest) VALUES ($1, $2, $3)
  `, [pairingId, displayId, digestToken(token)])
  return { token, session: { pairingId, displayId, displayName: current.displayName, activeRevisionId: current.activeRevisionId } }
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
  const { rows: [session] } = await pool.query<DisplaySession>(`
    UPDATE haku_v1.display_pairings AS pairing
    SET last_seen_at = GREATEST(pairing.last_seen_at, statement_timestamp())
    FROM haku_v1.displays AS display
    WHERE pairing.token_digest = $1 AND pairing.revoked_at IS NULL
      AND pairing.display_id = display.id AND NOT display.archived
    RETURNING pairing.id AS "pairingId", pairing.display_id AS "displayId", display.name AS "displayName",
      display.active_revision_id AS "activeRevisionId"
  `, [digest])
  if (session) return session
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
