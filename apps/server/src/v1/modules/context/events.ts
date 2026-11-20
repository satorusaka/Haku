import { adapterV1EventSchema } from '@haku/contracts'
import type { Pool } from 'pg'
import { inV1Transaction } from '../../database.ts'

const maxRetained = 4096
const maxPending = 256
const maxJobs = 8192
const maxBurst = 8

export function createContextIngress(pool: Pool, monotonic = () => performance.now(), onAccepted = () => {}) {
  const allowances = new Map<string, { tokens: number; at: number }>()

  function take(integrationId: string) {
    const now = monotonic()
    const prior = allowances.get(integrationId)
    if (!prior && allowances.size >= 32) {
      for (const [id, bucket] of allowances) if (now - bucket.at >= 1000) allowances.delete(id)
      if (allowances.size >= 32) return false
    }
    const tokens = prior ? Math.min(maxBurst, prior.tokens + (now - prior.at) * maxBurst / 1000) : maxBurst
    if (tokens < 1) return false
    allowances.set(integrationId, { tokens: tokens - 1, at: now })
    return true
  }

  return async (integrationId: string, message: unknown) => {
    const parsed = adapterV1EventSchema.safeParse(message)
    if (!parsed.success || !take(integrationId)) return
    const event = parsed.data
    const age = Date.now() - Date.parse(event.occurredAt)
    if (!Number.isFinite(age) || age > 30000 || age < -5000) return
    const accepted = await inV1Transaction(pool, async db => {
      const { rows: [source] } = await db.query<{ provider_instance_id: string }>(`
        SELECT provider_instance_id FROM haku_v1.integrations
        WHERE id = $1 AND connection_generation = $2 AND provider_instance_id IS NOT NULL
          AND retired_at IS NULL AND enabled AND status = 'ready'
        FOR SHARE
      `, [integrationId, event.generation])
      if (!source) return
      const { rows: targets } = await db.query<{
        activation_id: string; rule_id: string; rule_version: number; display_id: string; resource_id: string
      }>(`
        SELECT active.id AS activation_id, active.rule_id, active.version AS rule_version, active.display_id, resource.id AS resource_id
        FROM haku_v1.resources AS resource
        JOIN haku_v1.context_rule_activations AS active ON active.resource_id = resource.id
        JOIN haku_v1.context_rule_versions AS definition ON definition.rule_id = active.rule_id AND definition.version = active.version
        WHERE resource.integration_id = $1 AND resource.external_key = $2 AND resource.retired_at IS NULL
          AND $3 = ANY(resource.capabilities) AND definition.capability = $3 AND definition.event_name = $4
        ORDER BY active.rule_id LIMIT 256
      `, [integrationId, event.key, event.capability, event.name])
      if (!targets.length) return
      await db.query('SELECT pg_advisory_xact_lock(68426715::bigint)')
      await db.query(`
        DELETE FROM haku_v1.context_events WHERE id IN (
          SELECT id FROM haku_v1.context_events WHERE received_at < statement_timestamp() - interval '10 minutes'
          ORDER BY received_at, id LIMIT 100 FOR UPDATE SKIP LOCKED
        )
      `)
      const { rows: [capacity] } = await db.query<{ full: boolean }>(`
        SELECT count(*) >= $1 OR count(*) FILTER (WHERE finished_at IS NULL AND expires_at > statement_timestamp()) >= $2
          OR (SELECT count(*) FROM haku_v1.context_event_jobs) + $3 > $4 AS full
        FROM haku_v1.context_events
      `, [maxRetained, maxPending, targets.length, maxJobs])
      if (capacity.full) return
      const { rows: [received] } = await db.query<{ id: string }>(`
        INSERT INTO haku_v1.context_events (
          integration_id, provider_instance_id, provider_event_id, generation, resource_id, capability, event_name, value, occurred_at
        )
        SELECT $1, $2, $3, $4, $5, $6, $7, $8, $9::timestamptz
        WHERE $9::timestamptz BETWEEN statement_timestamp() - interval '30 seconds' AND statement_timestamp() + interval '5 seconds'
        ON CONFLICT (integration_id, provider_instance_id, provider_event_id) DO NOTHING RETURNING id
      `, [integrationId, source.provider_instance_id, event.eventId, event.generation, targets[0].resource_id,
        event.capability, event.name, event.value, event.occurredAt])
      if (!received) return
      await db.query(`
        INSERT INTO haku_v1.context_event_jobs (event_id, activation_id, rule_id, rule_version, display_id)
        SELECT $1, activation_id, rule_id, rule_version, display_id FROM jsonb_to_recordset($2::jsonb)
          AS target(activation_id uuid, rule_id uuid, rule_version integer, display_id uuid)
      `, [received.id, JSON.stringify(targets)])
      return true
    })
    if (accepted) onAccepted()
  }
}
