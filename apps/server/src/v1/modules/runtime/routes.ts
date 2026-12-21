import { v1CommandRequestSchema, v1ManualNavigationSchema } from '@haku/contracts'
import type { FastifyInstance, FastifyReply } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { validate } from '../../http.ts'
import { V1Problem } from '../../problem.ts'
import { inV1Transaction } from '../../database.ts'
import { displayCookie, readDisplaySession } from '../displays/pairings.ts'
import { requireOwner, requireSession } from '../identity/http.ts'
import { requireSpaceAccess } from '../spaces/store.ts'
import { calendarColor } from '../spaces/resources.ts'
import type { CalendarColor } from '@haku/contracts/v3'
import type { ObservationCache } from '../integrations/observations.ts'
import type { DisplayEvents } from '../display-events/engine.ts'
import { checkManualNavigation } from '../display-events/manual.ts'
import { artworkVersion, createArtworkCache, servesArtworkSql } from './artwork.ts'
import { readHousehold } from '../displays/settings.ts'
import { createHistoryCache, historyQuery } from './history.ts'
import type { HistorySource } from './history.ts'
import { calendarIds, calendarRangeQuery, createCalendarRangeCache, readCalendarRanges } from './calendar-range.ts'
import type { CalendarRangeSource } from './calendar-range.ts'
import type { RuntimeChanges } from './changes.ts'
import type { createRuntimeCommands } from './commands.ts'
import { createRuntimeProjection } from './snapshot.ts'
import { registerDisplayStream } from './stream.ts'

const snapshotQuery = z.strictObject({ revisionId: z.uuid().toLowerCase() })
const commandParams = z.strictObject({ commandId: z.uuid().toLowerCase() })
const artworkParams = z.strictObject({ resourceId: z.uuid().toLowerCase() })
const spaceArtworkParams = z.strictObject({ spaceId: z.uuid().toLowerCase(), resourceId: z.uuid().toLowerCase() })
const calendarParams = z.strictObject({ resourceIds: calendarIds })
const spaceCalendarParams = z.strictObject({ spaceId: z.uuid().toLowerCase(), resourceIds: calendarIds })
const artworkQuery = z.strictObject({ v: z.string().regex(/^[0-9a-f]{16}$/) })

/** Fetches a media resource's cover art from its connection (HAK-132). */
export type ArtworkSource = (integrationId: string, generation: string, key: string, reference: string, signal: AbortSignal) => Promise<Buffer | undefined>

export function registerRuntimeRoutes(
  app: FastifyInstance, pool: Pool, origin: string, changes: RuntimeChanges, observations?: ObservationCache,
  commands?: ReturnType<typeof createRuntimeCommands>, artwork?: ArtworkSource, displayEvents?: DisplayEvents, history?: HistorySource,
  calendarRange?: CalendarRangeSource,
) {
  const artworkCache = createArtworkCache()
  const historyCache = createHistoryCache()
  const calendarCache = createCalendarRangeCache()
  const projection = createRuntimeProjection(pool, observations, displayEvents)
  const socketCount = registerDisplayStream(app, pool, origin, projection, changes)

  app.get('/api/v1/runtime/snapshot', async request => {
    const { revisionId } = validate(snapshotQuery, request.query)
    return projection.snapshot(request.cookies[displayCookie], revisionId)
  })
  app.post('/api/v1/runtime/navigation', { bodyLimit: 2048 }, async (request, reply) => {
    const navigation = validate(v1ManualNavigationSchema, request.body)
    const displayId = await checkManualNavigation(pool, request.cookies[displayCookie], navigation)
    displayEvents?.manual(displayId, navigation.revisionId, navigation.pageId)
    return reply.code(204).send()
  })

  type MediaSource = { key: string; integrationId: string; generation: string | null; connected: boolean }
  const notFound = () => new V1Problem(404, 'NOT_FOUND', 'Not Found')

  /** Serves a media resource's current artwork at the version asked for, fetched once through its connection. */
  async function sendArtwork(reply: FastifyReply, resourceId: string, v: string, source: MediaSource | undefined) {
    if (!source?.generation || !observations || !artwork) throw notFound()
    const { generation, integrationId, key } = source
    const report = observations.read(integrationId, generation, resourceId, 'media.playback.v1', source.connected).value
    const reference = report && typeof report === 'object' && 'artwork' in report ? report.artwork : null
    if (typeof reference !== 'string' || artworkVersion(reference) !== v) throw notFound()
    const data = await artworkCache.get(resourceId, reference,
      (wanted, signal) => artwork(integrationId, generation, key, wanted, signal), AbortSignal.timeout(8000))
    if (!data) throw notFound()
    // The path changes with the picture, so the browser can keep it.
    return reply.header('Cache-Control', 'private, max-age=86400, immutable').type('image/webp').send(data)
  }

  /** An enabled media resource of a connection that serves artwork, as Studio's previews list it (spaces/resources.ts). */
  const studioMediaSource = `
    SELECT resource.external_key AS key, integration.id AS "integrationId", integration.connection_generation AS generation,
      integration.status = 'ready' AS connected
    FROM haku_v1.resources AS resource
    JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id
      AND integration.retired_at IS NULL AND integration.enabled AND ${servesArtworkSql}
    WHERE resource.id = $1 AND resource.retired_at IS NULL AND resource.enablement_id IS NOT NULL
      AND 'media.playback.v1' = ANY(resource.capabilities)
  `

  // Studio's editor preview loads artwork with a session that can edit the Space, as it reads the Space's resources.
  app.get('/api/v1/spaces/:spaceId/media-artwork/:resourceId', async (request, reply) => {
    const actor = await requireSession(pool, request)
    const { spaceId, resourceId } = validate(spaceArtworkParams, request.params)
    const { v } = validate(artworkQuery, request.query)
    const source = await inV1Transaction(pool, async db => {
      await requireSpaceAccess(db, actor.id, spaceId)
      return (await db.query<MediaSource>(studioMediaSource, [resourceId])).rows[0]
    })
    return sendArtwork(reply, resourceId, v, source)
  })

  // The Owner's Overview shows displays live, artwork included.
  app.get('/api/v1/owner/media-artwork/:resourceId', async (request, reply) => {
    await requireOwner(pool, request)
    const { resourceId } = validate(artworkParams, request.params)
    const { v } = validate(artworkQuery, request.query)
    const { rows: [source] } = await pool.query<MediaSource>(studioMediaSource, [resourceId])
    return sendArtwork(reply, resourceId, v, source)
  })

  // A paired display may load the artwork of a media resource its active revision binds, at the version it was given.
  app.get('/api/v1/runtime/media-artwork/:resourceId', async (request, reply) => {
    const session = await readDisplaySession(pool, request.cookies[displayCookie])
    const { resourceId } = validate(artworkParams, request.params)
    const { v } = validate(artworkQuery, request.query)
    if (!session.activeRevisionId) throw notFound()
    const { rows: [bound] } = await pool.query<MediaSource>(`
      SELECT resource.external_key AS key, integration.id AS "integrationId", integration.connection_generation AS generation,
        integration.status = 'ready' AS connected
      FROM haku_v1.display_revision_bindings AS binding
      JOIN haku_v1.resources AS resource ON resource.id = binding.resource_id
        AND resource.retired_at IS NULL AND resource.enablement_id IS NOT NULL AND 'media.playback.v1' = ANY(resource.capabilities)
      JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id
        AND integration.retired_at IS NULL AND integration.enabled AND ${servesArtworkSql}
      WHERE binding.display_id = $1 AND binding.revision_id = $2 AND binding.resource_id = $3
      LIMIT 1
    `, [session.displayId, session.activeRevisionId, resourceId])
    return sendArtwork(reply, resourceId, v, bound)
  })

  type HistoryResource = { key: string; integrationId: string; generation: string | null }
  /**
   * A resource of an enabled connection that reports history: one that runs extension code (HAK-211), or a Home
   * Assistant resource that offers a history capability (HAK-328).
   */
  const runtimeResource = `
    SELECT resource.external_key AS key, integration.id AS "integrationId", integration.connection_generation AS generation
    FROM haku_v1.resources AS resource
    JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id
      AND integration.retired_at IS NULL AND integration.enabled
      AND ((integration.kind = 'external' AND integration.endpoint LIKE 'haku-runtime:%')
        OR (integration.kind = 'home-assistant' AND resource.capabilities && ARRAY['history.sample.v1', 'history.envelope.v1', 'history.delta.v1', 'history.state.v1']))
    WHERE resource.id = $1 AND resource.retired_at IS NULL AND resource.enablement_id IS NOT NULL
  `
  /** A resource's bounded history in the household's zone, shared by every reader until the report's freshUntil. */
  async function sendHistory(resourceId: string, query: unknown, source: HistoryResource | undefined) {
    const request = validate(historyQuery, query)
    if (!source?.generation || !history) throw notFound()
    const { generation, integrationId, key } = source
    const { timeZone } = await readHousehold(pool)
    const { compare: _compare, ...profile } = request
    return historyCache.get(resourceId, request, at => history(integrationId, generation, key, profile, timeZone, at), timeZone)
  }

  // Studio's editor preview reads history with a session that can edit the Space, as it reads the Space's resources.
  app.get('/api/v1/spaces/:spaceId/resource-history/:resourceId', async request => {
    const actor = await requireSession(pool, request)
    const { spaceId, resourceId } = validate(spaceArtworkParams, request.params)
    const source = await inV1Transaction(pool, async db => {
      await requireSpaceAccess(db, actor.id, spaceId)
      return (await db.query<HistoryResource>(runtimeResource, [resourceId])).rows[0]
    })
    return sendHistory(resourceId, request.query, source)
  })
  app.get('/api/v1/owner/resource-history/:resourceId', async request => {
    await requireOwner(pool, request)
    const { resourceId } = validate(artworkParams, request.params)
    const { rows: [source] } = await pool.query<HistoryResource>(runtimeResource, [resourceId])
    return sendHistory(resourceId, request.query, source)
  })
  // A paired display may read the history of a resource its active revision binds.
  app.get('/api/v1/runtime/resource-history/:resourceId', async request => {
    const session = await readDisplaySession(pool, request.cookies[displayCookie])
    const { resourceId } = validate(artworkParams, request.params)
    if (!session.activeRevisionId) throw notFound()
    const { rows: [source] } = await pool.query<HistoryResource>(`
      ${runtimeResource}
        AND EXISTS (SELECT 1 FROM haku_v1.display_revision_bindings AS binding
          WHERE binding.display_id = $2 AND binding.revision_id = $3 AND binding.resource_id = resource.id)
    `, [resourceId, session.displayId, session.activeRevisionId])
    return sendHistory(resourceId, request.query, source)
  })

  type CalendarResource = { id: string; label: string; color: CalendarColor | null; key: string; integrationId: string; generation: string | null; holiday: boolean }
  /** Enabled resources of enabled connections that offer calendar ranges (HAK-322). */
  const calendarResources = `
    SELECT resource.id, resource.label, ${calendarColor} AS color, resource.external_key AS key, integration.id AS "integrationId",
      integration.connection_generation AS generation,
      -- The household's holidays calendar (P-HAK-17) shows its days as holidays.
      resource.id IS NOT DISTINCT FROM (SELECT holiday_calendar_id FROM haku_v1.household_settings WHERE singleton) AS holiday
    FROM haku_v1.resources AS resource
    JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id
      AND integration.retired_at IS NULL AND integration.enabled
    WHERE resource.id = ANY($1::uuid[]) AND resource.retired_at IS NULL AND resource.enablement_id IS NOT NULL
      AND 'calendar.range.v1' = ANY(resource.capabilities)
  `
  /**
   * The calendar range a host asks for, in the household's zone, shared by every reader for five minutes. Several
   * calendars (an input with `multiple`, HAK-353) are read one by one and merged in the order the path names them.
   */
  async function sendCalendarRange(resourceIds: string[], query: unknown, rows: CalendarResource[]) {
    const request = validate(calendarRangeQuery, query)
    const found = new Map(rows.map(row => [row.id, row]))
    const sources = resourceIds.map(id => found.get(id))
    if (!calendarRange || sources.some(source => !source) || (sources.length === 1 && !sources[0]!.generation)) throw notFound()
    const { timeZone } = await readHousehold(pool)
    return readCalendarRanges(sources.map(source => {
      const { id, label, color, generation, integrationId, key, holiday } = source!
      return { name: label, color: color ?? undefined, holiday, read: () => generation
        ? calendarCache.get(id, request, () => calendarRange(integrationId, generation, key, { start: request.start, end: request.end }, request.maxItems, timeZone))
        : Promise.reject(new V1Problem(503, 'CALENDAR_UNAVAILABLE', 'The calendar is not connected.')) }
    }), request, timeZone)
  }
  // Studio's editor canvas reads ranges with a session that can edit the Space.
  app.get('/api/v1/spaces/:spaceId/calendar-range/:resourceIds', async request => {
    const actor = await requireSession(pool, request)
    const { spaceId, resourceIds } = validate(spaceCalendarParams, request.params)
    const rows = await inV1Transaction(pool, async db => {
      await requireSpaceAccess(db, actor.id, spaceId)
      return (await db.query<CalendarResource>(calendarResources, [resourceIds])).rows
    })
    return sendCalendarRange(resourceIds, request.query, rows)
  })
  app.get('/api/v1/owner/calendar-range/:resourceIds', async request => {
    await requireOwner(pool, request)
    const { resourceIds } = validate(calendarParams, request.params)
    const { rows } = await pool.query<CalendarResource>(calendarResources, [resourceIds])
    return sendCalendarRange(resourceIds, request.query, rows)
  })
  // A paired display may read the ranges of resources its active revision binds.
  app.get('/api/v1/runtime/calendar-range/:resourceIds', async request => {
    const session = await readDisplaySession(pool, request.cookies[displayCookie])
    const { resourceIds } = validate(calendarParams, request.params)
    if (!session.activeRevisionId) throw notFound()
    const { rows } = await pool.query<CalendarResource>(`
      ${calendarResources}
        AND EXISTS (SELECT 1 FROM haku_v1.display_revision_bindings AS binding
          WHERE binding.display_id = $2 AND binding.revision_id = $3 AND binding.resource_id = resource.id)
    `, [resourceIds, session.displayId, session.activeRevisionId])
    return sendCalendarRange(resourceIds, request.query, rows)
  })

  if (commands) {
    app.post('/api/v1/runtime/commands', { bodyLimit: 2048 }, async (request, reply) => {
      const command = await commands.submit(request.cookies[displayCookie], validate(v1CommandRequestSchema, request.body))
      return reply.code(202).send(command)
    })
    app.get('/api/v1/runtime/commands/:commandId', async request => {
      const { commandId } = validate(commandParams, request.params)
      return commands.get(request.cookies[displayCookie], commandId)
    })
  }
  return socketCount
}
