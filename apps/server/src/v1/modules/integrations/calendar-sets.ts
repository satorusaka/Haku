import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import type { AdapterV1Resource, V1RuntimeInputState } from '@haku/contracts'
import type { Pool, PoolClient } from 'pg'
import { z } from 'zod'
import { V1Problem } from '../../problem.ts'
import type { integrationCredentialCipher } from './credentials.ts'
import type { AdapterSessionOutcome, AdapterSessionUpdate } from './external-session.ts'

/**
 * Calendar sets (HA round-out, part 3): Owner-made lists of calendars from any integration that the server merges
 * into one calendar.events.v1 report. The sets are the resources of one built-in connection of kind 'calendar-sets',
 * so widgets bind a set like any other calendar. Nothing here knows where a calendar comes from.
 */
export const calendarCapability = 'calendar.events.v1'
export const calendarSetsKind = 'calendar-sets'
export const maxCalendarSets = 16
export const maxSetCalendars = 8
const maxEvents = 40
const refreshMs = 30000
const settleMs = 1000

export const calendarSetInput = z.strictObject({
  name: z.string().trim().min(1).max(120).refine(value => !/\p{Cc}/u.test(value)),
  sources: z.array(z.uuid().toLowerCase()).min(1).max(maxSetCalendars)
    .refine(sources => new Set(sources).size === sources.length),
})
export type CalendarSetInput = z.infer<typeof calendarSetInput>

type CredentialCipher = ReturnType<typeof integrationCredentialCipher>
type Availability = 'ready' | 'stale' | 'unavailable' | 'retired'
/** A set's calendar as the session reads it: where its reports live and whether its connection is up. */
export type SetSourceRow = {
  setId: string; position: number; resourceId: string; integrationId: string; label: string
  generation: string | null; connected: boolean; usable: boolean
}
type SetRow = { id: string; name: string }
type Event = { title: string; start: string; end: string; allDay: boolean; calendar?: string | null; calendarIndex?: number }
export type CalendarSource = { label: string; position: number; state: V1RuntimeInputState }

const sourceColumns = `source.set_id AS "setId", source.position, source.resource_id AS "resourceId",
  resource.integration_id AS "integrationId", resource.label, integration.connection_generation AS generation,
  integration.status = 'ready' AS connected,
  (integration.enabled AND integration.retired_at IS NULL AND resource.retired_at IS NULL
    AND resource.enablement_id IS NOT NULL) AS usable`

/** The built-in connection that serves the sets, made the first time the Owner saves one. */
export async function ensureCalendarSetsIntegration(db: PoolClient, cipher: CredentialCipher) {
  await db.query('SELECT pg_advisory_xact_lock(68426712::bigint)')
  const { rows: [existing] } = await db.query<{ id: string }>(`
    SELECT id FROM haku_v1.integrations WHERE kind = $1 AND retired_at IS NULL
  `, [calendarSetsKind])
  if (existing) return { id: existing.id, created: false }
  const id = randomUUID()
  await db.query(`
    INSERT INTO haku_v1.integrations (id, name, kind, endpoint, secret_envelope, provider_instance_id)
    VALUES ($1, 'Calendar sets', $2, 'haku://calendar-sets', $3, $4)
  `, [id, calendarSetsKind, cipher.seal(id, 'null'), randomUUID()])
  return { id, created: true }
}

export async function readCalendarSetsIntegration(db: Pool | PoolClient) {
  const { rows: [row] } = await db.query<{ id: string }>(`
    SELECT id FROM haku_v1.integrations WHERE kind = $1 AND retired_at IS NULL
  `, [calendarSetsKind])
  return row?.id ?? null
}

async function readSets(db: Pool | PoolClient) {
  const { rows } = await db.query<SetRow>('SELECT id, name FROM haku_v1.calendar_sets ORDER BY created_at, id')
  return rows
}

export async function readSetSources(db: Pool | PoolClient) {
  const { rows } = await db.query<SetSourceRow>(`
    SELECT ${sourceColumns} FROM haku_v1.calendar_set_sources AS source
    JOIN haku_v1.resources AS resource ON resource.id = source.resource_id
    JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id
    ORDER BY source.set_id, source.position
  `)
  return rows
}

function sourceAvailability(source: SetSourceRow, read: SourceReader): Availability {
  if (!source.usable) return 'unavailable'
  return read(source).availability
}

type SourceReader = (source: SetSourceRow) => V1RuntimeInputState

/** Every set with its calendars and how each one is doing, for Studio. */
export async function listCalendarSets(db: Pool | PoolClient, read: SourceReader) {
  const [sets, sources, integrationId] = await Promise.all([readSets(db), readSetSources(db), readCalendarSetsIntegration(db)])
  const { rows: resources } = integrationId ? await db.query<{ id: string; key: string }>(`
    SELECT id, external_key AS key FROM haku_v1.resources WHERE integration_id = $1 AND retired_at IS NULL
  `, [integrationId]) : { rows: [] }
  const resourceOf = new Map(resources.map(resource => [resource.key, resource.id]))
  return sets.map(set => ({
    id: set.id,
    name: set.name,
    resourceId: resourceOf.get(set.id) ?? null,
    sources: sources.filter(source => source.setId === set.id).map(source => ({
      resourceId: source.resourceId, label: source.label, availability: sourceAvailability(source, read),
    })),
  }))
}

/** Calendars the Owner may add to a set: any enabled calendar.events.v1 resource that isn't itself a set. */
export async function listCalendarSources(db: Pool | PoolClient) {
  const { rows } = await db.query<{ resourceId: string; label: string; integrationName: string }>(`
    SELECT resource.id AS "resourceId", resource.label, integration.name AS "integrationName"
    FROM haku_v1.resources AS resource
    JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id
      AND integration.retired_at IS NULL AND integration.kind <> $2
    WHERE resource.retired_at IS NULL AND resource.enablement_id IS NOT NULL AND $1 = ANY(resource.capabilities)
    ORDER BY integration.name, resource.label, resource.id LIMIT 200
  `, [calendarCapability, calendarSetsKind])
  return rows
}

async function checkSources(db: PoolClient, sources: string[]) {
  const { rows } = await db.query<{ id: string }>(`
    SELECT resource.id FROM haku_v1.resources AS resource
    JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id
      AND integration.retired_at IS NULL AND integration.kind <> $3
    WHERE resource.id = ANY($1::uuid[]) AND resource.retired_at IS NULL AND $2 = ANY(resource.capabilities)
  `, [sources, calendarCapability, calendarSetsKind])
  if (rows.length !== sources.length) throw new V1Problem(422, 'CALENDAR_SOURCE_UNAVAILABLE', 'Unprocessable Content')
}

async function writeSources(db: PoolClient, setId: string, sources: string[]) {
  await db.query('DELETE FROM haku_v1.calendar_set_sources WHERE set_id = $1', [setId])
  await db.query(`
    INSERT INTO haku_v1.calendar_set_sources (set_id, position, resource_id)
    SELECT $1, source.position - 1, source.id FROM unnest($2::uuid[]) WITH ORDINALITY AS source(id, position)
  `, [setId, sources])
}

export async function createCalendarSet(db: PoolClient, cipher: CredentialCipher, input: CalendarSetInput) {
  const integration = await ensureCalendarSetsIntegration(db, cipher)
  const { rows: [count] } = await db.query<{ count: number }>('SELECT count(*)::int AS count FROM haku_v1.calendar_sets')
  if (count.count >= maxCalendarSets) throw new V1Problem(409, 'CALENDAR_SET_LIMIT', 'Conflict')
  await checkSources(db, input.sources)
  const id = randomUUID()
  await db.query('INSERT INTO haku_v1.calendar_sets (id, name) VALUES ($1, $2)', [id, input.name])
  await writeSources(db, id, input.sources)
  return { id, integrationId: integration.id }
}

export async function updateCalendarSet(db: PoolClient, cipher: CredentialCipher, id: string, input: CalendarSetInput) {
  const integration = await ensureCalendarSetsIntegration(db, cipher)
  const { rowCount } = await db.query('UPDATE haku_v1.calendar_sets SET name = $2 WHERE id = $1', [id, input.name])
  if (!rowCount) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  await checkSources(db, input.sources)
  await writeSources(db, id, input.sources)
  return { id, integrationId: integration.id }
}

/** Removes a set unless a published display still shows it. */
export async function deleteCalendarSet(db: PoolClient, cipher: CredentialCipher, id: string) {
  const integration = await ensureCalendarSetsIntegration(db, cipher)
  // Publication locks the provider row before validating bindings, as retiring a connection does.
  await db.query('SELECT 1 FROM haku_v1.integrations WHERE id = $1 FOR UPDATE', [integration.id])
  const { rows: [set] } = await db.query<{ id: string }>('SELECT id FROM haku_v1.calendar_sets WHERE id = $1 FOR UPDATE', [id])
  if (!set) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  const { rows } = await db.query<{ id: string }>(`
    SELECT DISTINCT display.id FROM haku_v1.display_revision_bindings AS binding
    JOIN haku_v1.resources AS resource ON resource.id = binding.resource_id
    JOIN haku_v1.displays AS display ON display.id = binding.display_id AND display.active_revision_id = binding.revision_id
    WHERE resource.integration_id = $1 AND resource.external_key = $2 AND resource.retired_at IS NULL AND NOT display.archived
    ORDER BY display.id LIMIT 500
  `, [integration.id, id])
  if (rows.length) {
    throw new V1Problem(409, 'CALENDAR_SET_IN_USE', 'Conflict', undefined, { affectedDisplayIds: rows.map(row => row.id) })
  }
  await db.query('DELETE FROM haku_v1.calendar_sets WHERE id = $1', [id])
  return { id, integrationId: integration.id }
}

function eventsOf(value: unknown): Event[] {
  const events = value && typeof value === 'object' ? (value as { events?: unknown }).events : undefined
  return Array.isArray(events) ? events as Event[] : []
}

/**
 * One calendar.events.v1 report from a set's calendars: events not yet over, earliest first, at most 40, each named and
 * numbered by its calendar's place in the set. It is fresh only while every calendar is; a stale calendar still adds the
 * events it last reported. Null when no calendar has reported.
 */
export function mergeCalendars(sources: CalendarSource[], now = Date.now()) {
  const ordered = [...sources].sort((left, right) => left.position - right.position)
  const merged: (Event & { at: number; until: number })[] = []
  let reported = false
  for (const source of ordered) {
    if (source.state.availability === 'unavailable' || source.state.value === null) continue
    reported = true
    for (const event of eventsOf(source.state.value)) {
      const at = Date.parse(event.start)
      const until = Date.parse(event.end)
      if (!Number.isFinite(at) || !Number.isFinite(until) || until <= now) continue
      merged.push({ ...event, calendar: source.label, calendarIndex: source.position, at, until })
    }
  }
  const fresh = ordered.length > 0 && ordered.every(source => source.state.availability === 'ready')
  if (!reported) return { value: null, fresh }
  merged.sort((left, right) => left.at - right.at || left.until - right.until || left.calendarIndex! - right.calendarIndex!)
  return {
    value: {
      events: merged.slice(0, maxEvents).map(({ at: _at, until: _until, ...event }) => event),
      calendars: ordered.map(source => source.label),
    },
    fresh,
  }
}

type SessionDependencies = {
  pool: Pool
  providerInstanceId: string
  generation: string
  /** A calendar's latest report from the observation cache. */
  read: SourceReader
  /** Marks a set's merged report stale once recorded. */
  markStale: (setId: string) => void
  /** Calls back with a connection's id whenever its reports, catalog or status change. */
  subscribe: (listener: (integrationId: string) => void) => () => void
}

/** The session behind the calendar-sets connection: its catalog is the sets, its reports their merged calendars. */
export function connectCalendarSets(
  dependencies: SessionDependencies, onUpdate: (update: AdapterSessionUpdate, signal: AbortSignal) => Promise<void>,
) {
  const { pool, providerInstanceId, generation, read, markStale, subscribe } = dependencies
  const lifetime = new AbortController()
  const signal = lifetime.signal
  let watched = new Set<string>()
  let nudge: AbortController | undefined
  let settling: NodeJS.Timeout | undefined
  const unsubscribe = subscribe(integrationId => {
    if (!watched.has(integrationId) || settling) return
    settling = setTimeout(() => {
      settling = undefined
      nudge?.abort()
    }, settleMs)
  })
  const emit = (update: AdapterSessionUpdate) => {
    signal.throwIfAborted()
    return onUpdate(update, signal)
  }
  const last = new Map<string, { json: string; reportedAt: string }>()

  async function report(sets: SetRow[], connected: boolean) {
    const sources = await readSetSources(pool)
    watched = new Set(sources.map(source => source.integrationId))
    const observations = []
    const stale: string[] = []
    const now = Date.now()
    for (const set of sets) {
      const { value, fresh } = mergeCalendars(sources.filter(source => source.setId === set.id).map(source => ({
        label: source.label, position: source.position,
        state: source.usable ? read(source) : { availability: 'unavailable', receivedAt: null, value: null },
      })), now)
      // The time only moves when the merged report changes, so an unchanged report keeps its version on displays.
      const json = JSON.stringify(value)
      const previous = last.get(set.id)
      const reportedAt = previous?.json === json ? previous.reportedAt : new Date(now).toISOString()
      last.set(set.id, { json, reportedAt })
      observations.push({ key: set.id, capability: calendarCapability, reportedAt, value,
        availability: value === null ? 'unavailable' as const : 'ready' as const })
      if (value !== null && !fresh) stale.push(set.id)
    }
    if (observations.length) await emit({ v: 1, generation, seq: ++seq, type: 'observations', baseline: !connected, observations })
    return stale
  }

  let seq = 0
  const closed = (async (): Promise<AdapterSessionOutcome> => {
    try {
      const snapshotId = randomUUID()
      await emit({ v: 1, generation, seq: ++seq, type: 'ready', major: 1, adapterName: 'Haku calendar sets', adapterVersion: '1',
        providerInstanceId, capabilities: [calendarCapability] })
      const sets = await readSets(pool)
      const resources: AdapterV1Resource[] = sets.map(set => ({
        key: set.id, label: set.name, capabilities: [calendarCapability], icon: 'calendar',
      }))
      await emit({ type: 'catalog.complete', snapshotId, seq: ++seq, resources } as AdapterSessionUpdate)
      let stale = await report(sets, false)
      await emit({ v: 1, generation, seq: ++seq, type: 'baseline.end', snapshotId })
      while (!signal.aborted) {
        for (const setId of stale) markStale(setId)
        nudge = new AbortController()
        await sleep(refreshMs, undefined, { signal: AbortSignal.any([signal, nudge.signal]) }).catch(() => undefined)
        if (signal.aborted) break
        stale = await report(sets, true)
      }
      return 'stopped'
    } catch {
      return signal.aborted ? 'stopped' : 'offline'
    } finally {
      clearTimeout(settling)
      unsubscribe()
    }
  })()
  return { closed, invoke: () => false, close: () => lifetime.abort() }
}
