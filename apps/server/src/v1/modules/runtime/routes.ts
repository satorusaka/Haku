import { v1CommandRequestSchema, v1ManualNavigationSchema, v2StandardCapabilities } from '@haku/contracts'
import type { FastifyInstance, FastifyReply } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { readCookie } from '../../address.ts'
import { validate } from '../../http.ts'
import { V1Problem } from '../../problem.ts'
import { inV1Transaction } from '../../database.ts'
import { displayCookie, readDisplaySession } from '../displays/pairings.ts'
import { requireOwner, requireSession } from '../identity/http.ts'
import { requireSpaceAccess } from '../spaces/store.ts'
import { calendarColor } from '../spaces/resources.ts'
import type { CalendarColor } from '@haku/contracts/widgets'
import type { ObservationCache } from '../integrations/observations.ts'
import type { DisplayEvents } from '../display-events/engine.ts'
import { checkManualNavigation } from '../display-events/manual.ts'
import { createPictureCache, displayPictureRoute, displayReport, reportedPicture, spacePictureRoute } from './pictures.ts'
import type { PictureRoute } from './pictures.ts'
import { readCapabilityRegistry } from '../extensions/capabilities.ts'
import { reportsHistorySql, servesPicturesSql } from '../integrations/providers.ts'
import { readHousehold } from '../displays/settings.ts'
import { createHistoryCache, historyQuery } from './history.ts'
import type { HistorySource } from './history.ts'
import { calendarIds, calendarRangeQuery, createCalendarRangeCache, readCalendarRanges } from './calendar-range.ts'
import type { CalendarRangeSource } from './calendar-range.ts'
import { createReportCache, reportQuery } from './reports.ts'
import { imageAtWidth, readImageFile } from './extension-images.ts'
import type { ReportSource } from './reports.ts'
import { convertReport, readHouseholdUnits } from './units.ts'
import type { RuntimeChanges } from './changes.ts'
import type { createRuntimeCommands } from './commands.ts'
import { createRuntimeProjection } from './snapshot.ts'
import { registerDisplayStream } from './stream.ts'

const snapshotQuery = z.strictObject({ revisionId: z.uuid().toLowerCase() })
const commandParams = z.strictObject({ commandId: z.uuid().toLowerCase() })
const resourceParams = z.strictObject({ resourceId: z.uuid().toLowerCase() })
const spaceResourceParams = z.strictObject({ spaceId: z.uuid().toLowerCase(), resourceId: z.uuid().toLowerCase() })
const calendarParams = z.strictObject({ resourceIds: calendarIds })
const spaceCalendarParams = z.strictObject({ spaceId: z.uuid().toLowerCase(), resourceIds: calendarIds })
const pictureQuery = z.strictObject({ v: z.string().regex(/^[0-9a-f]{16}$/) })

/** Fetches a picture a resource's report names, such as cover art, from its connection (HAK-132). */
export type PictureSource = (integrationId: string, generation: string, key: string, reference: string, signal: AbortSignal) => Promise<Buffer | undefined>

export function registerRuntimeRoutes(
  app: FastifyInstance, pool: Pool, changes: RuntimeChanges, observations?: ObservationCache,
  commands?: ReturnType<typeof createRuntimeCommands>, pictures?: PictureSource, displayEvents?: DisplayEvents, history?: HistorySource,
  calendarRange?: CalendarRangeSource, reports?: ReportSource,
) {
  const pictureCache = createPictureCache(undefined, (resourceId, reason) => app.log.warn({ resourceId, reason }, 'A picture could not be loaded'))
  const historyCache = createHistoryCache()
  const calendarCache = createCalendarRangeCache()
  const reportCache = createReportCache()
  const projection = createRuntimeProjection(pool, observations, displayEvents)
  const socketCount = registerDisplayStream(app, pool, projection, changes)

  app.get('/api/v1/runtime/snapshot', async request => {
    const { revisionId } = validate(snapshotQuery, request.query)
    return projection.snapshot(readCookie(request, displayCookie), revisionId)
  })
  app.post('/api/v1/runtime/navigation', { bodyLimit: 2048 }, async (request, reply) => {
    const navigation = validate(v1ManualNavigationSchema, request.body)
    const displayId = await checkManualNavigation(pool, readCookie(request, displayCookie), navigation)
    displayEvents?.manual(displayId, navigation.revisionId, navigation.pageId)
    return reply.code(204).send()
  })

  type PicturedResource = { key: string; capabilities: string[]; integrationId: string; generation: string | null; connected: boolean }
  const notFound = () => new V1Problem(404, 'NOT_FOUND', 'Not Found')

  /** Serves a picture one of the resource's reports names now, at the version asked for, fetched once through its connection. */
  async function sendPicture(reply: FastifyReply, resourceId: string, v: string, source: PicturedResource | undefined) {
    if (!source?.generation || !observations || !pictures) throw notFound()
    const { generation, integrationId, key, capabilities, connected } = source
    const registry = capabilities.every(name => Object.hasOwn(v2StandardCapabilities, name)) ? v2StandardCapabilities : await readCapabilityRegistry(pool)
    let reference: string | undefined
    for (const name of capabilities) {
      if (!Object.hasOwn(registry, name)) continue
      reference = reportedPicture(registry[name]!.report, observations.read(integrationId, generation, resourceId, name, connected).value, v)
      if (reference) break
    }
    // A widget's own report, made from its settings, names pictures too (HAK-723).
    if (!reference) for (const { capability, value } of reportCache.of(resourceId)) {
      reference = reportedPicture(registry[capability]?.report, value, v)
      if (reference) break
    }
    if (!reference) throw notFound()
    const data = await pictureCache.get(resourceId, reference,
      (wanted, signal) => pictures(integrationId, generation, key, wanted, signal), AbortSignal.timeout(8000))
    if (!data) throw notFound()
    // The path changes with the picture, so the browser can keep it.
    return reply.header('Cache-Control', 'private, max-age=86400, immutable').type('image/webp').send(data)
  }

  /** An enabled resource of a connection that serves pictures, as Studio's previews list it (spaces/resources.ts). */
  const picturedResource = `
    SELECT resource.external_key AS key, resource.capabilities, integration.id AS "integrationId", integration.connection_generation AS generation,
      integration.status = 'ready' AS connected
    FROM haku_v1.resources AS resource
    JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id
      AND integration.retired_at IS NULL AND integration.enabled AND ${servesPicturesSql}
    WHERE resource.id = $1 AND resource.retired_at IS NULL AND resource.enablement_id IS NOT NULL
  `

  // Studio's editor preview loads pictures with a session that can edit the Space, as it reads the Space's resources.
  app.get('/api/v1/spaces/:spaceId/pictures/:resourceId', async (request, reply) => {
    const actor = await requireSession(pool, request)
    const { spaceId, resourceId } = validate(spaceResourceParams, request.params)
    const { v } = validate(pictureQuery, request.query)
    const source = await inV1Transaction(pool, async db => {
      await requireSpaceAccess(db, actor.id, spaceId)
      return (await db.query<PicturedResource>(picturedResource, [resourceId])).rows[0]
    })
    return sendPicture(reply, resourceId, v, source)
  })

  // The Owner's Overview shows displays live, pictures included.
  app.get('/api/v1/owner/pictures/:resourceId', async (request, reply) => {
    await requireOwner(pool, request)
    const { resourceId } = validate(resourceParams, request.params)
    const { v } = validate(pictureQuery, request.query)
    const { rows: [source] } = await pool.query<PicturedResource>(picturedResource, [resourceId])
    return sendPicture(reply, resourceId, v, source)
  })

  /**
   * The resources a paired display may read, as SQL over `resource`: those its active revision binds, and those its cover
   * pages present now (HAK-326), which no widget of this display needs to be bound to. $2 to $4 are `shownParams`.
   */
  const shownOnDisplay = `(resource.id = ANY($4::uuid[]) OR EXISTS (SELECT 1 FROM haku_v1.display_revision_bindings AS binding
          WHERE binding.display_id = $2 AND binding.revision_id = $3 AND binding.resource_id = resource.id))`
  const shownParams = (displayId: string, revisionId: string) => [displayId, revisionId,
    (displayEvents?.covers(displayId, revisionId) ?? []).filter(event => event.pageId).map(event => event.resourceId)]

  // A paired display may load the pictures of a resource it shows, at the versions it was given.
  app.get('/api/v1/runtime/pictures/:resourceId', async (request, reply) => {
    const session = await readDisplaySession(pool, readCookie(request, displayCookie))
    const { resourceId } = validate(resourceParams, request.params)
    const { v } = validate(pictureQuery, request.query)
    if (!session.activeRevisionId) throw notFound()
    const { rows: [source] } = await pool.query<PicturedResource>(`
      ${picturedResource}
        AND ${shownOnDisplay}
    `, [resourceId, ...shownParams(session.displayId, session.activeRevisionId)])
    return sendPicture(reply, resourceId, v, source)
  })

  // An extension's own image (HAK-840), for a paired display or a signed-in person: each is artwork from a release that
  // is installed, named by its digest, so the address never changes and the browser can keep it.
  app.get('/api/v1/runtime/extension-images/:digest', async (request, reply) => {
    const cookie = readCookie(request, displayCookie)
    if (!cookie || !await readDisplaySession(pool, cookie).then(() => true, () => false)) await requireSession(pool, request)
    const { digest } = validate(z.strictObject({ digest: z.string().regex(/^[a-f0-9]{64}$/) }), request.params)
    const { w } = validate(z.object({ w: z.coerce.number().int().positive().max(4096).optional() }), request.query)
    const file = await readImageFile(pool, digest)
    if (!file) throw notFound()
    const data = await imageAtWidth(file, digest, w ?? file.width)
    return reply.header('Cache-Control', 'private, max-age=31536000, immutable').type('image/webp').send(data)
  })

  type HistoryResource = { key: string; integrationId: string; generation: string | null }
  /**
   * A resource of an enabled connection whose provider reports history: any resource of an extension module
   * (HAK-211), or one that offers a history capability where the provider reports it per capability (HAK-328, HAK-507).
   */
  const runtimeResource = `
    SELECT resource.external_key AS key, integration.id AS "integrationId", integration.connection_generation AS generation
    FROM haku_v1.resources AS resource
    JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id
      AND integration.retired_at IS NULL AND integration.enabled
      AND ${reportsHistorySql}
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
    const { spaceId, resourceId } = validate(spaceResourceParams, request.params)
    const source = await inV1Transaction(pool, async db => {
      await requireSpaceAccess(db, actor.id, spaceId)
      return (await db.query<HistoryResource>(runtimeResource, [resourceId])).rows[0]
    })
    return sendHistory(resourceId, request.query, source)
  })
  app.get('/api/v1/owner/resource-history/:resourceId', async request => {
    await requireOwner(pool, request)
    const { resourceId } = validate(resourceParams, request.params)
    const { rows: [source] } = await pool.query<HistoryResource>(runtimeResource, [resourceId])
    return sendHistory(resourceId, request.query, source)
  })
  // A paired display may read the history of a resource it shows.
  app.get('/api/v1/runtime/resource-history/:resourceId', async request => {
    const session = await readDisplaySession(pool, readCookie(request, displayCookie))
    const { resourceId } = validate(resourceParams, request.params)
    if (!session.activeRevisionId) throw notFound()
    const { rows: [source] } = await pool.query<HistoryResource>(`
      ${runtimeResource}
        AND ${shownOnDisplay}
    `, [resourceId, ...shownParams(session.displayId, session.activeRevisionId)])
    return sendHistory(resourceId, request.query, source)
  })

  type ReportResource = PicturedResource & { servesPictures: boolean }
  const reportResource = `
    SELECT resource.external_key AS key, resource.capabilities, integration.id AS "integrationId", integration.connection_generation AS generation,
      integration.status = 'ready' AS connected, ${servesPicturesSql} AS "servesPictures"
    FROM haku_v1.resources AS resource
    JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id
      AND integration.retired_at IS NULL AND integration.enabled
    WHERE resource.id = $1 AND resource.retired_at IS NULL AND resource.enablement_id IS NOT NULL
  `
  /** The report a widget's settings call for, as its reader would get the resource's own (HAK-723), or null when that one serves. */
  async function sendReport(resourceId: string, query: unknown, source: ReportResource | undefined, route: PictureRoute) {
    const { capability, settings } = validate(reportQuery, query)
    if (!source?.generation || !reports || !observations || !source.capabilities.includes(capability)) throw notFound()
    const { generation, integrationId, key, connected, servesPictures } = source
    const own = observations.read(integrationId, generation, resourceId, capability, connected)
    const value = await reportCache.get(resourceId, capability, settings, `${generation} ${own.receivedAt}`,
      () => reports(integrationId, generation, key, capability, settings))
    if (!value) return { report: null }
    const [registry, units] = await Promise.all([
      Object.hasOwn(v2StandardCapabilities, capability) ? v2StandardCapabilities : readCapabilityRegistry(pool), readHouseholdUnits(pool)])
    return { report: displayReport(registry[capability]?.report, convertReport(capability, value, units), resourceId, servesPictures, route) }
  }
  app.get('/api/v1/spaces/:spaceId/resource-report/:resourceId', async request => {
    const actor = await requireSession(pool, request)
    const { spaceId, resourceId } = validate(spaceResourceParams, request.params)
    const source = await inV1Transaction(pool, async db => {
      await requireSpaceAccess(db, actor.id, spaceId)
      return (await db.query<ReportResource>(reportResource, [resourceId])).rows[0]
    })
    return sendReport(resourceId, request.query, source, spacePictureRoute(spaceId))
  })
  // A paired display may read the reports of a resource it shows.
  app.get('/api/v1/runtime/resource-report/:resourceId', async request => {
    const session = await readDisplaySession(pool, readCookie(request, displayCookie))
    const { resourceId } = validate(resourceParams, request.params)
    if (!session.activeRevisionId) throw notFound()
    const { rows: [source] } = await pool.query<ReportResource>(`
      ${reportResource}
        AND ${shownOnDisplay}
    `, [resourceId, ...shownParams(session.displayId, session.activeRevisionId)])
    return sendReport(resourceId, request.query, source, displayPictureRoute)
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
  // A paired display may read the ranges of resources it shows.
  app.get('/api/v1/runtime/calendar-range/:resourceIds', async request => {
    const session = await readDisplaySession(pool, readCookie(request, displayCookie))
    const { resourceIds } = validate(calendarParams, request.params)
    if (!session.activeRevisionId) throw notFound()
    const { rows } = await pool.query<CalendarResource>(`
      ${calendarResources}
        AND ${shownOnDisplay}
    `, [resourceIds, ...shownParams(session.displayId, session.activeRevisionId)])
    return sendCalendarRange(resourceIds, request.query, rows)
  })

  if (commands) {
    app.post('/api/v1/runtime/commands', { bodyLimit: 2048 }, async (request, reply) => {
      const command = await commands.submit(readCookie(request, displayCookie), validate(v1CommandRequestSchema, request.body))
      return reply.code(202).send(command)
    })
    app.get('/api/v1/runtime/commands/:commandId', async request => {
      const { commandId } = validate(commandParams, request.params)
      return commands.get(readCookie(request, displayCookie), commandId)
    })
  }
  return socketCount
}
