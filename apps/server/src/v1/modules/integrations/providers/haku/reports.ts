// What Haku says about itself to widgets (HAK-607): its integrations, displays and updates, as the haku.* capabilities.
import { hakuReportItems } from '@haku/contracts'
import type { IconName, V1AboutReleases } from '@haku/contracts'
import type { Pool } from 'pg'
import { effectivePolicySql } from '../../../extensions/updates.ts'
import type { UpdatePolicy, UpdateWaiting } from '../../../extensions/updates.ts'
import { isProviderKind, managedIntegrationSql, providerOf } from '../../providers.ts'
import type { Status } from '../../lifecycle-store.ts'

/** Haku's version, and its check for a newer one. `checkedAt` is when GitHub last answered. */
export type HakuReleases = { version: string; check: () => Promise<V1AboutReleases>; checkedAt: () => Date | null }

type Item = { icon: string; name: string; detail: string; state: 'ok' | 'warn' | 'down'; word: string; since: string | null }
/**
 * A connection may take this long to come back before it counts as trouble, so a restart or a short network drop
 * doesn't turn a wall display red.
 */
export const reconnectGraceMs = 60_000
/** As Studio's Online badge: a display reports every 15 seconds. */
const onlineWindow = "interval '2 minutes'"

const plain = (value: string, length = 64) => {
  const text = value.replace(/[\p{Cc}\p{Cs}]/gu, ' ').trim()
  return text.length > length ? text.slice(0, length - 1).replace(/[\uD800-\uDBFF]$/, '') + '…' : text
}
const counted = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`
const byTrouble = (items: Item[]) => [...items.filter(item => item.state !== 'ok'), ...items.filter(item => item.state === 'ok')]

/** An integration's status in the widget's words. `since` is when it stopped being ready. */
export function integrationTrouble(status: Status, since: Date | null, now: number): Pick<Item, 'state' | 'word' | 'since'> & { detail?: string } {
  if (status === 'ready') return { state: 'ok', word: 'Connected', since: null }
  const at = since?.toISOString() ?? null
  if (status === 'invalidCredentials') return { state: 'warn', word: 'Sign in again', since: at, detail: 'Its sign-in was refused' }
  if (status === 'incompatible') return { state: 'warn', word: 'Can’t connect', since: at, detail: 'Check it in Studio' }
  if (since && now - since.getTime() < reconnectGraceMs) return { state: 'ok', word: 'Connecting', since: null }
  return { state: 'down', word: 'Offline', since: at, detail: 'Can’t be reached' }
}

async function readIntegrations(pool: Pool, now: number): Promise<Item[]> {
  const { rows } = await pool.query<{ name: string; kind: string; status: Status; since: Date | null; icon: IconName | null; resources: number; calendars: number }>(`
    SELECT integration.name, integration.kind, integration.status, integration.not_ready_since AS since, release.manifest ->> 'icon' AS icon,
      count(resource.id)::int AS resources,
      count(resource.id) FILTER (WHERE 'calendar.events.v1' = ANY(resource.capabilities))::int AS calendars
    FROM haku_v1.integrations AS integration
    LEFT JOIN haku_v1.extensions AS extension ON extension.id = integration.extension_id
    LEFT JOIN haku_v1.extension_releases AS release ON release.extension_id = extension.id AND release.version = extension.active_version
    LEFT JOIN haku_v1.resources AS resource ON resource.integration_id = integration.id AND resource.retired_at IS NULL
    WHERE integration.enabled AND integration.retired_at IS NULL AND ${managedIntegrationSql('integration')}
    GROUP BY integration.id, release.manifest ->> 'icon' ORDER BY lower(integration.name), integration.id
  `)
  return byTrouble(rows.map(row => {
    const { detail, ...trouble } = integrationTrouble(row.status, row.since, now)
    return {
      icon: row.icon ?? (isProviderKind(row.kind) ? providerOf(row.kind).icon : null) ?? 'hub', name: plain(row.name),
      detail: detail ?? counted(row.resources, row.resources && row.calendars === row.resources ? 'calendar' : 'resource'), ...trouble,
    }
  }))
}

/** Every display with a screen paired to it. One that has none yet isn't in trouble, so it is left out. */
async function readDisplays(pool: Pool): Promise<Item[]> {
  const { rows } = await pool.query<{ name: string; online: boolean; lastSeenAt: Date; page: string | null }>(`
    SELECT display.name, pairing.last_seen_at > statement_timestamp() - ${onlineWindow} AS online, pairing.last_seen_at AS "lastSeenAt", (
      SELECT page ->> 'name' FROM haku_v1.display_revisions AS revision
      CROSS JOIN LATERAL jsonb_array_elements(revision.document -> 'pages') AS page
      WHERE revision.display_id = display.id AND revision.id = pairing.showing_revision_id AND page ->> 'id' = pairing.showing_page_id::text LIMIT 1
    ) AS page
    FROM haku_v1.displays AS display
    JOIN haku_v1.display_pairings AS pairing ON pairing.display_id = display.id AND pairing.revoked_at IS NULL
    WHERE NOT display.archived ORDER BY lower(display.name), display.id
  `)
  return byTrouble(rows.map(row => ({
    icon: 'tv_displays', name: plain(row.name),
    detail: row.page ? plain(`${row.online ? 'Showing' : 'Last showed'} ${row.page}`) : row.online ? 'Online' : 'Not seen lately',
    state: row.online ? 'ok' : 'down', word: row.online ? 'Online' : 'Offline', since: row.online ? null : row.lastSeenAt.toISOString(),
  })))
}

async function readUpdates(pool: Pool, haku: HakuReleases) {
  const [releases, { rows }, { rows: [looked] }] = await Promise.all([
    haku.check(),
    pool.query<{ title: string; icon: IconName | null; from: string; to: string; waiting: UpdateWaiting | null; policy: UpdatePolicy }>(`
      SELECT release.manifest ->> 'title' AS title, release.manifest ->> 'icon' AS icon, extension.active_version AS from,
        extension.candidate_version AS to, extension.candidate_waiting AS waiting, ${effectivePolicySql} AS policy
      FROM haku_v1.extensions AS extension LEFT JOIN haku_v1.household_settings AS household ON household.singleton
      JOIN haku_v1.extension_releases AS release ON release.extension_id = extension.id AND release.version = extension.active_version
      WHERE extension.candidate_version IS NOT NULL ORDER BY lower(release.manifest ->> 'title'), extension.id
    `),
    pool.query<{ at: Date | null }>('SELECT max(checked_at) AS at FROM haku_v1.extensions WHERE active_version IS NOT NULL'),
  ])
  const newer = releases.status === 'available' && releases.latest ? releases.latest.version : null
  const items = [
    ...newer ? [{ icon: 'deployed_code_update', name: 'Haku', from: plain(haku.version), to: plain(newer), note: 'Back up first' }] : [],
    ...rows.map(row => ({
      icon: row.icon ?? 'extension', name: plain(row.title), from: plain(row.from), to: plain(row.to),
      note: row.waiting || row.policy === 'notify' ? 'Waiting for you' : 'Installs by itself',
    })),
  ]
  const checked = haku.checkedAt() ?? looked?.at ?? null
  return {
    version: plain(haku.version), latest: newer ?? (releases.status === 'current' ? plain(haku.version) : null), haku: Boolean(newer),
    fresh: !items.length, count: items.length, checked: checked?.toISOString() ?? null,
    // Haku only says it is up to date when it could look.
    headline: items.length ? counted(items.length, 'update') : releases.status === 'unknown' ? 'Couldn’t check' : 'Up to date',
    note: newer ? `${plain(newer, 20)} is ready` : releases.status === 'current' ? 'Latest version' : releases.status === 'source' ? 'Built from source' : 'Couldn’t check',
    items: items.slice(0, hakuReportItems),
  }
}

const health = (items: Item[]) => {
  const down = items.filter(item => item.state !== 'ok').length
  return { ready: items.length - down, total: items.length, down, items: items.slice(0, hakuReportItems) }
}

/** The reports of the wanted capabilities. Releases are only looked up for the two that show them. */
export async function readHakuReports(pool: Pool, haku: HakuReleases, wanted: ReadonlySet<string>, now = Date.now()): Promise<Map<string, object>> {
  const status = wanted.has('haku.status.v1')
  const [integrations, displays, updates] = await Promise.all([
    status || wanted.has('haku.integrations.v1') ? readIntegrations(pool, now) : [],
    status || wanted.has('haku.displays.v1') ? readDisplays(pool) : [],
    status || wanted.has('haku.updates.v1') ? readUpdates(pool, haku) : undefined,
  ])
  const reports = new Map<string, object>()
  if (wanted.has('haku.integrations.v1')) reports.set('haku.integrations.v1', health(integrations))
  if (wanted.has('haku.displays.v1')) reports.set('haku.displays.v1', health(displays))
  if (wanted.has('haku.updates.v1') && updates) reports.set('haku.updates.v1', updates)
  if (status && updates) {
    const trouble = [...integrations, ...displays].filter(item => item.state !== 'ok')
    const [first] = trouble
    reports.set('haku.status.v1', {
      ok: !first, trouble: trouble.length, headline: first ? counted(trouble.length, 'problem') : 'All good',
      detail: !first ? `Haku ${updates.version}` : trouble.length > 1 ? `${first.name} +${trouble.length - 1}` : first.name,
      ready: health(integrations).ready, integrations: integrations.length, online: health(displays).ready, displays: displays.length,
      updates: updates.count, version: updates.version, items: trouble.slice(0, hakuReportItems),
    })
  }
  return reports
}
