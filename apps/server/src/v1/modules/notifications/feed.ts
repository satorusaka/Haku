import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { v1NotificationReadSchema, type V1Notification } from '@haku/contracts'

type V1UpdateWaiting = 'major' | 'permissions' | 'settings' | 'releaseChanged' | 'releaseRemoved' | 'refused'
import { validate } from '../../http.ts'
import { requireSession } from '../identity/http.ts'
import { listDisplayRequests } from '../displays/display-requests.ts'
import { noticeStudio } from '../studio/changes.ts'

// Studio's notification tray (HAK-408, doc 01 in P-HAK-13). The server sends facts and Studio writes the words.
// Display requests come first, then recent events from the audit log and displays that went quiet, newest first.
// Extension updates (HAK-393) are the Owner's: what Haku did on its own, and updates waiting for the Owner.

const feedLimit = 50
/** A paired display not seen for this long is offline in the tray (Studio's own badge says offline after 2 minutes). */
const offlineAfter = "interval '10 minutes'"
const eventDays = 7

/** The displays this account can see: every one for the Owner, those in their Spaces for an Editor. */
const visibleDisplays = `
  SELECT display.id, display.name FROM haku_v1.displays AS display
  JOIN haku_v1.spaces AS space ON space.id = display.space_id AND NOT space.archived
  JOIN haku_v1.installation AS installation ON installation.singleton
  WHERE NOT display.archived AND (installation.owner_user_id = $1 OR EXISTS (
    SELECT FROM haku_v1.space_memberships AS membership WHERE membership.account_id = $1 AND membership.space_id = space.id))
`

export async function readNotificationFeed(pool: Pool, account: { id: string; role: 'owner' | 'editor' }) {
  const { rows: [marker] } = await pool.query<{ readThrough: Date }>(
    'SELECT read_through AS "readThrough" FROM haku_v1.account_notification_reads WHERE account_id = $1', [account.id],
  )
  const readThrough = marker?.readThrough ?? null
  const unread = (at: Date) => !readThrough || at > readThrough

  const requests: V1Notification[] = account.role === 'owner'
    ? (await listDisplayRequests(pool)).map(request => ({
      id: `request:${request.id}`, at: request.createdAt, unread: unread(new Date(request.createdAt)), kind: 'displayRequest', request,
    }))
    : []

  const { rows: paired } = await pool.query<{ sequence: string; at: Date; id: string; name: string }>(`
    WITH visible AS (${visibleDisplays})
    SELECT audit.sequence::text, audit.at, visible.id, visible.name
    FROM haku_v1.audit_history AS audit JOIN visible ON visible.id = audit.target_ids[1]
    WHERE audit.action = 'pairing.claim' AND audit.at > statement_timestamp() - interval '${eventDays} days'
    ORDER BY audit.at DESC LIMIT ${feedLimit}
  `, [account.id])

  const { rows: offline } = await pool.query<{ id: string; name: string; lastSeenAt: Date; at: Date }>(`
    WITH visible AS (${visibleDisplays})
    SELECT visible.id, visible.name, pairing.last_seen_at AS "lastSeenAt", pairing.last_seen_at + ${offlineAfter} AS at
    FROM haku_v1.display_pairings AS pairing JOIN visible ON visible.id = pairing.display_id
    WHERE pairing.revoked_at IS NULL AND pairing.last_seen_at <= statement_timestamp() - ${offlineAfter}
    ORDER BY pairing.last_seen_at DESC LIMIT ${feedLimit}
  `, [account.id])

  const owner = account.role === 'owner'
  const { rows: updateEvents } = owner ? await pool.query<{ id: string; at: Date; kind: 'updated' | 'rolledBack'; from: string; to: string; extensionId: string; title: string; repository: string }>(`
    SELECT event.id, event.at, event.kind, event.from_version AS from, event.to_version AS to, extension.id AS "extensionId", extension.repository,
      release.manifest ->> 'title' AS title
    FROM haku_v1.extension_update_events AS event
    JOIN haku_v1.extensions AS extension ON extension.id = event.extension_id AND extension.active_version IS NOT NULL
    JOIN haku_v1.extension_releases AS release ON release.extension_id = extension.id AND release.version = extension.active_version
    WHERE event.at > statement_timestamp() - interval '${eventDays} days'
    ORDER BY event.at DESC LIMIT ${feedLimit}
  `) : { rows: [] }
  // An update waiting for the Owner: one that can't apply on its own, or any under the "notify" policy.
  const { rows: waiting } = owner ? await pool.query<{ extensionId: string; title: string; repository: string; version: string; seenAt: Date; reason: V1UpdateWaiting | null }>(`
    SELECT extension.id AS "extensionId", extension.repository, release.manifest ->> 'title' AS title, extension.candidate_version AS version,
      extension.candidate_seen_at AS "seenAt", extension.candidate_waiting AS reason
    FROM haku_v1.extensions AS extension
    LEFT JOIN haku_v1.household_settings AS household ON household.singleton
    JOIN haku_v1.extension_releases AS release ON release.extension_id = extension.id AND release.version = extension.active_version
    WHERE extension.candidate_version IS NOT NULL AND (extension.candidate_waiting IS NOT NULL
      OR COALESCE(extension.update_policy, household.extension_update_policy, 'automatic') = 'notify')
    ORDER BY extension.candidate_seen_at DESC LIMIT ${feedLimit}
  `) : { rows: [] }

  const events: V1Notification[] = [
    ...updateEvents.map(row => ({
      id: `extension-event:${row.id}`, at: row.at.toISOString(), unread: unread(row.at),
      kind: row.kind === 'updated' ? 'extensionUpdated' as const : 'extensionRolledBack' as const,
      extension: { id: row.extensionId, label: row.title, repository: row.repository }, from: row.from, to: row.to,
    })),
    ...waiting.map(row => ({
      // A new id when the reason changes, so a release that moved under Haku is news even if the version was known.
      id: `extension-update:${row.extensionId}:${row.version}:${row.reason ?? 'notify'}`, at: row.seenAt.toISOString(), unread: unread(row.seenAt),
      kind: 'extensionUpdateAvailable' as const, extension: { id: row.extensionId, label: row.title, repository: row.repository }, version: row.version, reason: row.reason,
    })),
    ...paired.map(row => ({
      id: `paired:${row.sequence}`, at: row.at.toISOString(), unread: unread(row.at), kind: 'displayPaired' as const,
      display: { id: row.id, name: row.name }, code: null,
    })),
    ...offline.map(row => ({
      // A new id each time it goes offline, so going quiet again is news again.
      id: `offline:${row.id}:${row.lastSeenAt.getTime()}`, at: row.at.toISOString(), unread: unread(row.at), kind: 'displayOffline' as const,
      display: { id: row.id, name: row.name }, lastSeenAt: row.lastSeenAt.toISOString(),
    })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at))

  const items = [...requests, ...events].slice(0, feedLimit)
  return { items, unreadCount: items.filter(item => item.unread).length, readThrough: readThrough?.toISOString() ?? null }
}

export function registerNotificationRoutes(app: FastifyInstance, pool: Pool) {
  app.get('/api/v1/notifications', async request => readNotificationFeed(pool, await requireSession(pool, request)))

  // Mark all read: the marker only moves forward, and never past now.
  app.put('/api/v1/notifications/read', { bodyLimit: 1024 }, async (request, reply) => {
    const account = await requireSession(pool, request)
    const { readThrough } = validate(v1NotificationReadSchema, request.body)
    await pool.query(`
      INSERT INTO haku_v1.account_notification_reads (account_id, read_through) VALUES ($1, LEAST($2::timestamptz, statement_timestamp()))
      ON CONFLICT (account_id) DO UPDATE SET read_through = GREATEST(account_notification_reads.read_through, EXCLUDED.read_through)
    `, [account.id, readThrough])
    // The account's other tabs clear their badge too.
    noticeStudio(null, { topic: 'notifications', ids: [], audience: { accountId: account.id } })
    return reply.code(204).send()
  })
}
