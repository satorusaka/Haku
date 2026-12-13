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
import type { ObservationCache } from '../integrations/observations.ts'
import type { SmartRotate } from '../smart-rotate/engine.ts'
import { checkManualNavigation } from '../smart-rotate/manual.ts'
import { artworkVersion, createArtworkCache } from './artwork.ts'
import type { RuntimeChanges } from './changes.ts'
import type { createRuntimeCommands } from './commands.ts'
import { createRuntimeProjection } from './snapshot.ts'
import { registerDisplayStream } from './stream.ts'

const snapshotQuery = z.strictObject({ revisionId: z.uuid().toLowerCase() })
const commandParams = z.strictObject({ commandId: z.uuid().toLowerCase() })
const artworkParams = z.strictObject({ resourceId: z.uuid().toLowerCase() })
const spaceArtworkParams = z.strictObject({ spaceId: z.uuid().toLowerCase(), resourceId: z.uuid().toLowerCase() })
const artworkQuery = z.strictObject({ v: z.string().regex(/^[0-9a-f]{16}$/) })

/** Fetches a media resource's cover art from its connection (HAK-132). */
export type ArtworkSource = (integrationId: string, generation: string, key: string, reference: string, signal: AbortSignal) => Promise<Buffer | undefined>

export function registerRuntimeRoutes(
  app: FastifyInstance, pool: Pool, origin: string, changes: RuntimeChanges, observations?: ObservationCache,
  commands?: ReturnType<typeof createRuntimeCommands>, artwork?: ArtworkSource, smartRotate?: SmartRotate,
) {
  const artworkCache = createArtworkCache()
  const projection = createRuntimeProjection(pool, observations, smartRotate)
  const socketCount = registerDisplayStream(app, pool, origin, projection, changes)

  app.get('/api/v1/runtime/snapshot', async request => {
    const { revisionId } = validate(snapshotQuery, request.query)
    return projection.snapshot(request.cookies[displayCookie], revisionId)
  })
  app.post('/api/v1/runtime/navigation', { bodyLimit: 2048 }, async (request, reply) => {
    const navigation = validate(v1ManualNavigationSchema, request.body)
    const displayId = await checkManualNavigation(pool, request.cookies[displayCookie], navigation)
    smartRotate?.manual(displayId, navigation.revisionId, navigation.pageId)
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

  /** An enabled Home Assistant media resource, as Studio's previews list it (spaces/resources.ts). */
  const studioMediaSource = `
    SELECT resource.external_key AS key, integration.id AS "integrationId", integration.connection_generation AS generation,
      integration.status = 'ready' AS connected
    FROM haku_v1.resources AS resource
    JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id
      AND integration.retired_at IS NULL AND integration.enabled AND integration.kind = 'home-assistant'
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
        AND integration.retired_at IS NULL AND integration.enabled AND integration.kind = 'home-assistant'
      WHERE binding.display_id = $1 AND binding.revision_id = $2 AND binding.resource_id = $3
      LIMIT 1
    `, [session.displayId, session.activeRevisionId, resourceId])
    return sendArtwork(reply, resourceId, v, bound)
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
