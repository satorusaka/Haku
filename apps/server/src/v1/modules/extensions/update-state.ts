import type { V1ExtensionUpdateState } from '@haku/contracts'
import type { Pool } from 'pg'
import { blockedSql } from './blocked.ts'
import { outdatedSql } from './outdated.ts'
import { coolingOffMs, effectivePolicySql } from './updates.ts'
import type { UpdatePolicy, UpdateWaiting } from './updates.ts'

// What Studio shows about an installed extension's updates (HAK-399): its policy, the update waiting and why,
// skipped versions, and the last thing Haku did on its own.

type Row = {
  id: string; outdated: boolean; blocked: string | null; override: UpdatePolicy | null; policy: UpdatePolicy; checkedAt: Date | null; problem: string | null
  skipped: string[]; candidateVersion: string | null; candidateSeenAt: Date | null; candidateWaiting: UpdateWaiting | null
  watchUntil: Date | null; eventKind: 'updated' | 'rolledBack' | null; eventFrom: string | null; eventTo: string | null; eventAt: Date | null
}

const query = `
  SELECT extension.id, ${outdatedSql} AS outdated, CASE WHEN ${blockedSql} THEN extension.blocked_reason END AS blocked, extension.update_policy AS override, ${effectivePolicySql} AS policy,
    extension.checked_at AS "checkedAt", extension.check_problem AS problem, extension.skipped_versions AS skipped,
    extension.candidate_version AS "candidateVersion", extension.candidate_seen_at AS "candidateSeenAt",
    extension.candidate_waiting AS "candidateWaiting", extension.watch_until AS "watchUntil",
    event.kind AS "eventKind", event.from_version AS "eventFrom", event.to_version AS "eventTo", event.at AS "eventAt"
  FROM haku_v1.extensions AS extension
  LEFT JOIN haku_v1.household_settings AS household ON household.singleton
  LEFT JOIN LATERAL (
    SELECT kind, from_version, to_version, at FROM haku_v1.extension_update_events
    WHERE extension_id = extension.id ORDER BY at DESC LIMIT 1
  ) AS event ON true
  WHERE extension.active_version IS NOT NULL`

function present(row: Row): V1ExtensionUpdateState {
  const { policy } = row
  return {
    policy, override: row.override, outdated: row.outdated, blocked: row.blocked,
    checkedAt: row.checkedAt?.toISOString() ?? null, problem: row.problem, skipped: row.skipped,
    candidate: row.candidateVersion && row.candidateSeenAt ? {
      version: row.candidateVersion, seenAt: row.candidateSeenAt.toISOString(), waiting: row.candidateWaiting,
      // When it may apply on its own: after the cooling-off period, in the next quiet window. An outdated extension
      // doesn't wait for either.
      appliesAfter: policy === 'automatic' && !row.candidateWaiting && !row.outdated ? new Date(row.candidateSeenAt.getTime() + coolingOffMs).toISOString() : null,
    } : null,
    watchUntil: row.watchUntil?.toISOString() ?? null,
    lastEvent: row.eventKind ? { kind: row.eventKind, from: row.eventFrom!, to: row.eventTo!, at: row.eventAt!.toISOString() } : null,
  }
}

export async function listUpdateStates(pool: Pool) {
  const { rows } = await pool.query<Row>(query)
  return new Map(rows.map(row => [row.id, present(row)]))
}

export async function readUpdateState(pool: Pool, id: string) {
  const { rows: [row] } = await pool.query<Row>(query + ' AND extension.id = $1', [id])
  return row ? present(row) : undefined
}
