import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { requireOwner } from '../identity/http.ts'
import { listIntegrations } from '../integrations/lifecycle-store.ts'

export function registerOwnerDiagnostics(
  app: FastifyInstance, pool: Pool, serverVersion: string, socketCount: () => number, rejectedReports: (id: string) => number = () => 0,
) {
  app.get('/api/v1/owner/diagnostics', async request => {
    await requireOwner(pool, request)
    const [summary, integrations] = await Promise.all([
      pool.query<{ schemaVersion: number; pendingCommands: number; pendingRules: number }>(`
        SELECT
          (SELECT max(left(name, 4)::int) FROM haku_v1.migrations) AS "schemaVersion",
          (SELECT count(*)::int FROM haku_v1.runtime_commands WHERE status IN ('accepted', 'dispatching')) AS "pendingCommands",
          (SELECT count(*)::int FROM haku_v1.context_event_jobs AS job
            JOIN haku_v1.context_events AS event ON event.id = job.event_id WHERE event.finished_at IS NULL) AS "pendingRules"
      `),
      listIntegrations(pool, null, 100),
    ])
    return {
      serverVersion, ...summary.rows[0], socketCount: socketCount(), storageReady: true,
      integrations: integrations.map(item => ({ ...item, rejectedReports: rejectedReports(item.id) })),
    }
  })
}
