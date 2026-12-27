import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { v1NotificationReadSchema, type V1Notification } from '@haku/contracts'

type V1UpdateWaiting = 'major' | 'permissions' | 'settings' | 'releaseChanged' | 'releaseRemoved' | 'refused'
import { validate } from '../../http.ts'
import { requireSession } from '../identity/http.ts'
import { listDisplayRequests } from '../displays/display-requests.ts'
import { noticeStudio } from '../studio/changes.ts'
import type { WaitingBuild } from '../extensions/computers.ts'
import { blockedSql } from '../extensions/blocked.ts'
import { outdatedSql } from '../extensions/outdated.ts'
import { effectivePolicySql } from '../extensions/updates.ts'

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

export async function readNotificationFeed(pool: Pool, account: { id: string; role: 'owner' | 'editor' }, waitingBuilds: () => Promise<WaitingBuild[]>) {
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

  // Displays that kept an older widget version (HAK-463), while their active revision still pins it.
  const { rows: held } = await pool.query<{ id: string; name: string; at: Date; definitionId: string; heldVersionId: string; label: string; kept: string; latest: string; problem: { code: string; message: string } | null }>(`
    WITH visible AS (${visibleDisplays})
    SELECT visible.id, visible.name, hold.held_at AS at, hold.definition_id AS "definitionId", hold.held_version_id AS "heldVersionId",
      COALESCE(target.artifact ->> 'title', 'A widget') AS label, COALESCE(kept.artifact ->> 'release', '') AS kept,
      COALESCE(target.artifact ->> 'release', '') AS latest,
      CASE WHEN jsonb_array_length(hold.issues) > 0 THEN jsonb_build_object('code', hold.issues -> 0 ->> 'code', 'message', hold.issues -> 0 ->> 'message') END AS problem
    FROM haku_v1.display_widget_holds AS hold
    JOIN visible ON visible.id = hold.display_id
    JOIN haku_v1.displays AS display ON display.id = hold.display_id
    JOIN haku_v1.widget_definitions AS definition ON definition.id = hold.definition_id AND definition.active_version_id = hold.target_version_id
    JOIN haku_v1.widget_versions AS target ON target.definition_id = hold.definition_id AND target.id = hold.target_version_id
    JOIN haku_v1.widget_versions AS kept ON kept.definition_id = hold.definition_id AND kept.id = hold.held_version_id
    WHERE EXISTS (SELECT FROM haku_v1.display_revision_widgets AS widget WHERE widget.display_id = hold.display_id
      AND widget.revision_id = display.active_revision_id AND widget.definition_id = hold.definition_id AND widget.version_id = hold.held_version_id)
    ORDER BY hold.held_at DESC LIMIT ${feedLimit}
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
      OR ${effectivePolicySql} = 'notify' AND NOT ${outdatedSql})
    ORDER BY extension.candidate_seen_at DESC LIMIT ${feedLimit}
  `) : { rows: [] }

  // Extensions a Haku update left with widgets it can't draw (HAK-713), unless one is about to update on its own.
  const { rows: outdated } = owner ? await pool.query<{ extensionId: string; title: string; repository: string; version: string; since: Date }>(`
    SELECT extension.id AS "extensionId", extension.repository, release.manifest ->> 'title' AS title, extension.active_version AS version,
      extension.outdated_since AS since
    FROM haku_v1.extensions AS extension
    LEFT JOIN haku_v1.household_settings AS household ON household.singleton
    JOIN haku_v1.extension_releases AS release ON release.extension_id = extension.id AND release.version = extension.active_version
    WHERE ${outdatedSql} AND (extension.active_version LIKE '%+%' OR ${effectivePolicySql} = 'notify' OR extension.candidate_waiting IS NOT NULL
      OR extension.candidate_version IS NULL AND extension.next_check_at IS NOT NULL)
    ORDER BY extension.outdated_since DESC LIMIT ${feedLimit}
  `) : { rows: [] }

  const { rows: blocked } = owner ? await pool.query<{ extensionId: string; title: string; repository: string; version: string; reason: string; since: Date }>(`
    SELECT extension.id AS "extensionId", extension.repository, release.manifest ->> 'title' AS title, extension.active_version AS version,
      extension.blocked_reason AS reason, extension.blocked_since AS since
    FROM haku_v1.extensions AS extension
    JOIN haku_v1.extension_releases AS release ON release.extension_id = extension.id AND release.version = extension.active_version
    WHERE ${blockedSql} ORDER BY extension.blocked_since DESC LIMIT ${feedLimit}
  `) : { rows: [] }

  const builds = owner ? await waitingBuilds() : []

  const events: V1Notification[] = [
    ...builds.map(build => ({
      id: `extension-build:${build.computerId}:${Date.parse(build.since)}`, at: build.since, unread: unread(new Date(build.since)), kind: 'extensionBuildWaiting' as const,
      extension: { id: build.extension.id, label: build.extension.title, repository: build.extension.repository }, computer: build.computer, first: build.first,
    })),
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
    ...outdated.map(row => ({
      id: `extension-outdated:${row.extensionId}:${row.version}`, at: row.since.toISOString(), unread: unread(row.since), kind: 'extensionOutdated' as const,
      extension: { id: row.extensionId, label: row.title, repository: row.repository }, version: row.version,
    })),
    ...blocked.map(row => ({
      id: `extension-blocked:${row.extensionId}:${row.version}`, at: row.since.toISOString(), unread: unread(row.since), kind: 'extensionBlocked' as const,
      extension: { id: row.extensionId, label: row.title, repository: row.repository }, reason: row.reason,
    })),
    ...held.map(row => ({
      id: `held:${row.id}:${row.definitionId}:${row.heldVersionId}`, at: row.at.toISOString(), unread: unread(row.at), kind: 'displayHeldBack' as const,
      display: { id: row.id, name: row.name }, widget: { label: row.label.slice(0, 80) }, kept: row.kept.slice(0, 64), latest: row.latest.slice(0, 64),
      problem: row.problem ? { code: row.problem.code.slice(0, 64), message: row.problem.message.slice(0, 512) } : null,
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

export function registerNotificationRoutes(app: FastifyInstance, pool: Pool, waitingBuilds: () => Promise<WaitingBuild[]>) {
  app.get('/api/v1/notifications', async request => readNotificationFeed(pool, await requireSession(pool, request), waitingBuilds))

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
