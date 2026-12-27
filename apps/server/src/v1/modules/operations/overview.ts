import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { validate } from '../../http.ts'
import { requireOwner } from '../identity/http.ts'
import { managedIntegrationSql } from '../integrations/providers.ts'
import type { ObservationCache } from '../integrations/observations.ts'
import { readOwnerDisplaySnapshot } from '../runtime/snapshot.ts'

/** A display reports through its stream every 15 seconds, so two minutes of silence means it is offline. */
const onlineWindow = "interval '2 minutes'"
const ranges = { '24h': { hours: 24, bucketMinutes: 15 }, '7d': { hours: 168, bucketMinutes: 60 }, '30d': { hours: 720, bucketMinutes: 360 } } as const
const rangeQuery = z.strictObject({ range: z.enum(['24h', '7d', '30d']).default('7d') })
const displayParams = z.strictObject({ displayId: z.uuid().toLowerCase() })
const liveQuery = z.strictObject({ known: z.uuid().toLowerCase().optional() })

type Current = {
  displaysTotal: number; displaysOnline: number; integrationsTotal: number; integrationsReady: number
  resourcesReady: number; resourcesStale: number; resourcesUnavailable: number
}

/** Fleet health now: display presence and integration status from the database, resource freshness from the observation cache. */
export async function readFleetHealth(pool: Pool, observations?: ObservationCache): Promise<Current> {
  const [{ rows: [counts] }, { rows: resources }] = await Promise.all([
    pool.query<Omit<Current, 'resourcesReady' | 'resourcesStale' | 'resourcesUnavailable'>>(`
      SELECT
        (SELECT count(*)::int FROM haku_v1.displays WHERE NOT archived) AS "displaysTotal",
        (SELECT count(DISTINCT display.id)::int FROM haku_v1.displays AS display
          JOIN haku_v1.display_pairings AS pairing ON pairing.display_id = display.id AND pairing.revoked_at IS NULL
          WHERE NOT display.archived AND pairing.last_seen_at > statement_timestamp() - ${onlineWindow}) AS "displaysOnline",
        (SELECT count(*)::int FROM haku_v1.integrations WHERE retired_at IS NULL AND enabled AND ${managedIntegrationSql()}) AS "integrationsTotal",
        (SELECT count(*)::int FROM haku_v1.integrations WHERE retired_at IS NULL AND enabled AND ${managedIntegrationSql()} AND status = 'ready') AS "integrationsReady"
    `),
    pool.query<{ id: string; integrationId: string; capabilities: string[]; connected: boolean; generation: string | null }>(`
      SELECT resource.id, resource.integration_id AS "integrationId", resource.capabilities,
        integration.status = 'ready' AS connected, integration.connection_generation AS generation
      FROM haku_v1.resources AS resource
      JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id
        AND integration.retired_at IS NULL AND integration.enabled AND ${managedIntegrationSql('integration')}
      WHERE resource.retired_at IS NULL
    `),
  ])
  let resourcesReady = 0
  let resourcesStale = 0
  for (const resource of resources) {
    const states = resource.capabilities.map(capability =>
      observations?.read(resource.integrationId, resource.generation, resource.id, capability, resource.connected).availability)
    if (states.includes('ready')) resourcesReady++
    else if (states.includes('stale')) resourcesStale++
  }
  return { ...counts, resourcesReady, resourcesStale, resourcesUnavailable: resources.length - resourcesReady - resourcesStale }
}

/** Records fleet health every five minutes and keeps 30 days. Stops when the app closes. */
export function startOverviewSampler(app: FastifyInstance, pool: Pool, observations?: ObservationCache, intervalMs = 5 * 60_000) {
  let closed = false
  async function sample() {
    if (closed) return
    try {
      const health = await readFleetHealth(pool, observations)
      await pool.query(`
        INSERT INTO haku_v1.overview_samples (displays_total, displays_online, integrations_total, integrations_ready,
          resources_ready, resources_stale, resources_unavailable)
        VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (at) DO NOTHING
      `, [health.displaysTotal, health.displaysOnline, health.integrationsTotal, health.integrationsReady,
        health.resourcesReady, health.resourcesStale, health.resourcesUnavailable])
      await pool.query("DELETE FROM haku_v1.overview_samples WHERE at < statement_timestamp() - interval '30 days'")
    } catch (error) {
      if (!closed) app.log.warn({ err: error }, 'Haku v1 could not record an Overview sample')
    }
  }
  // The first sample waits a little, so integrations can connect after a restart.
  const first = setTimeout(() => void sample(), Math.min(intervalMs, 30_000))
  const timer = setInterval(() => void sample(), intervalMs)
  first.unref()
  timer.unref()
  app.addHook('onClose', async () => {
    closed = true
    clearTimeout(first)
    clearInterval(timer)
  })
  return sample
}

/** Audit actions grouped into the activity chart's categories. */
const categories = `CASE
  WHEN action = 'display.publish' THEN 'publishing'
  WHEN action LIKE 'resource.%' OR action LIKE 'membership.%' THEN 'sharing'
  WHEN action LIKE 'account.%' OR action LIKE 'invitation.%' OR action LIKE 'owner.%' THEN 'people'
  WHEN action LIKE 'integration.%' OR action LIKE 'extension.%' OR action LIKE 'widget.%' THEN 'integrations'
  WHEN action LIKE 'display.%' OR action LIKE 'pairing.%' THEN 'displays'
  ELSE 'other' END`

export function registerOwnerOverview(app: FastifyInstance, pool: Pool, observations?: ObservationCache) {
  // Studio's previews: a display's active revision with live widget states, read-only. Studio asks again with every value,
  // naming the revision whose widget packages it has.
  app.get('/api/v1/owner/displays/:displayId/live', async request => {
    await requireOwner(pool, request)
    const { displayId } = validate(displayParams, request.params)
    const { known } = validate(liveQuery, request.query)
    const snapshot = await readOwnerDisplaySnapshot(pool, displayId, observations)
    if (!snapshot || snapshot.revisionId !== known) return { displayId, snapshot }
    const { definitions: _, ...live } = snapshot
    return { displayId, snapshot: live }
  })

  app.get('/api/v1/owner/overview', async request => {
    await requireOwner(pool, request)
    const { range } = validate(rangeQuery, request.query)
    const { hours, bucketMinutes } = ranges[range]
    const [current, samples, activity, commands] = await Promise.all([
      readFleetHealth(pool, observations),
      pool.query(`
        SELECT to_timestamp(floor(extract(epoch FROM at) / $2) * $2) AS at,
          round(avg(displays_online), 2)::float AS "displaysOnline", max(displays_total) AS "displaysTotal",
          round(avg(integrations_ready), 2)::float AS "integrationsReady", max(integrations_total) AS "integrationsTotal",
          round(avg(resources_ready), 2)::float AS "resourcesReady", round(avg(resources_stale), 2)::float AS "resourcesStale",
          round(avg(resources_unavailable), 2)::float AS "resourcesUnavailable"
        FROM haku_v1.overview_samples
        WHERE at > statement_timestamp() - make_interval(hours => $1)
        GROUP BY 1 ORDER BY 1
      `, [hours, bucketMinutes * 60]),
      pool.query(`
        SELECT to_char(date_trunc('day', at), 'YYYY-MM-DD') AS day, ${categories} AS category, count(*)::int AS count
        FROM haku_v1.audit_history
        WHERE at > statement_timestamp() - make_interval(hours => $1) AND result = 'success'
        GROUP BY 1, 2 ORDER BY 1
      `, [Math.max(hours, 168)]),
      pool.query<{ status: string; count: number }>(`
        SELECT status, count(*)::int AS count FROM haku_v1.runtime_commands
        WHERE created_at > statement_timestamp() - interval '24 hours' GROUP BY status
      `),
    ])
    const byStatus = Object.fromEntries(commands.rows.map(row => [row.status, row.count]))
    const activityDays = new Map<string, Record<string, number>>()
    for (const row of activity.rows as { day: string; category: string; count: number }[]) {
      const day = activityDays.get(row.day) ?? { publishing: 0, sharing: 0, people: 0, integrations: 0, displays: 0, other: 0 }
      day[row.category] = row.count
      activityDays.set(row.day, day)
    }
    return {
      range, generatedAt: new Date().toISOString(), current,
      samples: samples.rows.map(row => ({ ...row, at: (row.at as Date).toISOString() })),
      activity: [...activityDays].map(([day, counts]) => ({ day, ...counts })),
      commands: {
        confirmed: byStatus.confirmed ?? 0, different: byStatus.different ?? 0, failed: byStatus.failed ?? 0,
        unknown: byStatus.unknown ?? 0, canceled: byStatus.canceled ?? 0,
        pending: (byStatus.accepted ?? 0) + (byStatus.dispatching ?? 0),
      },
    }
  })
}
