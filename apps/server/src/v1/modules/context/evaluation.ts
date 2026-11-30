import type { AdapterV1FromAdapter, V1RuleDraft } from '@haku/contracts'
import type { Pool, PoolClient } from 'pg'
import { inV1Transaction } from '../../database.ts'
import { lockSpace } from '../spaces/store.ts'

type EventValue = Extract<AdapterV1FromAdapter, { type: 'event' }>['value']
type Event = { id: string; integration_id: string; provider_instance_id: string; generation: string; expires_at: Date; value: EventValue }
type Job = {
  activationId: string
  ruleId: string
  version: number
  displayId: string
  revisionId: string | null
  pageId: string
  priority: number
  holdSeconds: number
  predicate: V1RuleDraft['predicate']
  eligible: boolean
  manualOverride: boolean
}
type Run = { rule_id: string; rule_version: number; outcome: 'applied' | 'skipped' | 'expired' | 'superseded'; reason: string | null }

function matches(value: EventValue, predicate: V1RuleDraft['predicate']) {
  if (!predicate) return true
  if (predicate.field === 'isOn') return 'isOn' in value && value.isOn === predicate.value
  if (!('value' in value)) return false
  if (predicate.field === 'unit') return value.unit === predicate.value
  if (predicate.comparison === 'gt') return typeof value.value === 'number' && value.value > predicate.value
  if (predicate.comparison === 'lt') return typeof value.value === 'number' && value.value < predicate.value
  return value.value === predicate.value
}

async function writeNavigation(db: PoolClient, eventId: string, job: Job) {
  const { rows: [current] } = await db.query<{ rule_id: string; priority: number }>(`
    SELECT active.rule_id, definition.priority FROM haku_v1.context_navigation_intents AS intent
    JOIN haku_v1.context_rule_activations AS active ON active.id = intent.activation_id
    JOIN haku_v1.context_rule_versions AS definition ON definition.rule_id = active.rule_id AND definition.version = active.version
    JOIN haku_v1.context_events AS event ON event.id = intent.event_id
    JOIN haku_v1.integrations AS integration ON integration.id = event.integration_id AND integration.connection_generation = event.generation
    WHERE intent.display_id = $1 AND intent.revision_id = $2 AND intent.expires_at > clock_timestamp()
      AND integration.enabled AND integration.status = 'ready' AND integration.retired_at IS NULL
  `, [job.displayId, job.revisionId])
  if (current && (current.priority > job.priority || (current.priority === job.priority && current.rule_id < job.ruleId))) return false
  await db.query('DELETE FROM haku_v1.context_navigation_intents WHERE display_id = $1', [job.displayId])
  await db.query(`
    INSERT INTO haku_v1.context_navigation_intents (display_id, activation_id, event_id, revision_id, page_id, expires_at)
    VALUES ($1, $2, $3, $4, $5, clock_timestamp() + make_interval(secs => $6))
  `, [job.displayId, job.activationId, eventId, job.revisionId, job.pageId, job.holdSeconds])
  return true
}

export async function evaluateNextContextEvent(pool: Pool, onNavigation = (_displayId: string) => {}) {
  const changed = await inV1Transaction(pool, async db => {
    const { rows: [event] } = await db.query<Event>(`
      SELECT id, integration_id, generation, provider_instance_id, value, expires_at
      FROM haku_v1.context_events WHERE finished_at IS NULL
      ORDER BY received_at, id LIMIT 1 FOR UPDATE SKIP LOCKED
    `)
    if (!event) return null
    const { rows: spaces } = await db.query<{ space_id: string }>(`
      SELECT DISTINCT display.space_id FROM haku_v1.context_event_jobs AS job
      JOIN haku_v1.displays AS display ON display.id = job.display_id WHERE job.event_id = $1 ORDER BY display.space_id
    `, [event.id])
    for (const space of spaces) await lockSpace(db, space.space_id)
    const source = await db.query(`
      SELECT 1 FROM haku_v1.integrations
      WHERE id = $1 AND connection_generation = $2 AND provider_instance_id = $3 AND enabled AND status = 'ready' AND retired_at IS NULL
      FOR SHARE
    `, [event.integration_id, event.generation, event.provider_instance_id])
    const { rows: jobs } = await db.query<Job>(`
      SELECT job.rule_id AS "ruleId", job.rule_version AS version, job.display_id AS "displayId", job.activation_id AS "activationId",
        definition.target_page_id AS "pageId", definition.priority, definition.hold_seconds AS "holdSeconds", definition.predicate,
        display.active_revision_id AS "revisionId", (
          active.id IS NOT NULL AND NOT display.archived AND NOT space.archived AND EXISTS (
            SELECT 1 FROM haku_v1.display_revisions AS revision,
              jsonb_array_elements(revision.document -> 'pages') AS page
            WHERE revision.display_id = display.id AND revision.id = display.active_revision_id
              AND page ->> 'id' = definition.target_page_id::text
          )
        ) AS eligible, COALESCE(manual.recorded_at >= event.received_at, false) AS "manualOverride"
      FROM haku_v1.context_event_jobs AS job
      JOIN haku_v1.context_events AS event ON event.id = job.event_id
      JOIN haku_v1.context_rule_versions AS definition ON definition.rule_id = job.rule_id AND definition.version = job.rule_version
      JOIN haku_v1.displays AS display ON display.id = job.display_id
      JOIN haku_v1.spaces AS space ON space.id = display.space_id
      LEFT JOIN haku_v1.context_rule_activations AS active ON active.id = job.activation_id
      LEFT JOIN haku_v1.context_manual_navigation AS manual ON manual.display_id = job.display_id
      WHERE job.event_id = $1 ORDER BY job.display_id, definition.priority DESC, job.rule_id
    `, [event.id])
    const results: Run[] = []
    const decided = new Set<string>()
    const navigated = new Set<string>()
    for (const job of jobs) {
      let outcome: Run['outcome'] = 'skipped'
      let reason: string | null
      if (Date.now() >= event.expires_at.getTime()) { outcome = 'expired'; reason = 'event_expired' }
      else if (!source.rowCount) reason = 'provider_changed'
      else if (!job.eligible) reason = 'scope_changed'
      else if (job.manualOverride) reason = 'manual_override'
      else if (!matches(event.value, job.predicate)) reason = 'predicate_false'
      else if (decided.has(job.displayId) || !await writeNavigation(db, event.id, job)) {
        outcome = 'superseded'
        reason = 'higher_priority'
        decided.add(job.displayId)
      } else {
        outcome = 'applied'
        reason = null
        decided.add(job.displayId)
        navigated.add(job.displayId)
      }
      results.push({ rule_id: job.ruleId, rule_version: job.version, outcome, reason })
    }
    await db.query(`
      INSERT INTO haku_v1.context_rule_runs (event_id, rule_id, rule_version, outcome, reason)
      SELECT $1, rule_id, rule_version, outcome, reason FROM jsonb_to_recordset($2::jsonb)
        AS run(rule_id uuid, rule_version integer, outcome text, reason text)
    `, [event.id, JSON.stringify(results)])
    await db.query('UPDATE haku_v1.context_events SET finished_at = clock_timestamp() WHERE id = $1', [event.id])
    return navigated
  })
  if (!changed) return false
  for (const displayId of changed) onNavigation(displayId)
  return true
}

export function createContextEvaluator(pool: Pool, reportFailure: () => void) {
  const pollMs = 250
  const pruneMs = 60000
  let stopped = false
  let timer: NodeJS.Timeout | undefined
  let tick: Promise<void> | undefined
  let nextPrune = 0
  const listeners = new Set<(displayId: string) => void>()

  function notify(displayId: string) {
    for (const listener of listeners) listener(displayId)
  }

  async function drain() {
    for (let count = 0; count < 8 && !stopped; count++) {
      if (!await evaluateNextContextEvent(pool, notify)) break
    }
    if (stopped || performance.now() < nextPrune) return
    await pool.query('DELETE FROM haku_v1.context_navigation_intents WHERE expires_at <= clock_timestamp()')
    await pool.query(`
      DELETE FROM haku_v1.context_events WHERE id IN (
        SELECT id FROM haku_v1.context_events
        WHERE finished_at IS NOT NULL AND received_at < statement_timestamp() - interval '10 minutes'
        ORDER BY received_at, id LIMIT 500 FOR UPDATE SKIP LOCKED
      )
    `)
    await pool.query(`
      DELETE FROM haku_v1.context_rule_runs WHERE id IN (
        SELECT id FROM haku_v1.context_rule_runs WHERE at < statement_timestamp() - interval '7 days'
        ORDER BY at, id LIMIT 1000
      ) OR id IN (
        SELECT id FROM haku_v1.context_rule_runs ORDER BY at DESC, id DESC OFFSET 50000 LIMIT 8192
      )
    `)
    nextPrune = performance.now() + pruneMs
  }

  function wake() {
    if (tick || stopped) return
    clearTimeout(timer)
    tick = drain().catch(reportFailure).finally(() => {
      tick = undefined
      if (stopped) return
      timer = setTimeout(wake, pollMs)
      timer.unref()
    })
  }

  return {
    subscribe(listener: (displayId: string) => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    wake,
    async close() {
      stopped = true
      clearTimeout(timer)
      await tick
    },
  }
}
