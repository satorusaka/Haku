import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { validate } from '../../http.ts'
import { displayCookie } from '../displays/pairings.ts'
import type { ObservationCache } from '../integrations/observations.ts'
import type { RuntimeChanges } from './changes.ts'
import { createRuntimeProjection } from './snapshot.ts'
import { registerDisplayStream } from './stream.ts'

const snapshotQuery = z.strictObject({ revisionId: z.uuid().toLowerCase() })

export function registerRuntimeRoutes(app: FastifyInstance, pool: Pool, origin: string, changes: RuntimeChanges, observations?: ObservationCache) {
  const projection = createRuntimeProjection(pool, observations)
  registerDisplayStream(app, pool, origin, projection, changes)

  app.get('/api/v1/runtime/snapshot', async request => {
    const { revisionId } = validate(snapshotQuery, request.query)
    return projection.snapshot(request.cookies[displayCookie], revisionId)
  })
}
