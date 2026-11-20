import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { validate } from '../../http.ts'
import { displayCookie } from '../displays/pairings.ts'
import type { ObservationCache } from '../integrations/observations.ts'
import { createRuntimeProjection } from './snapshot.ts'

const snapshotQuery = z.strictObject({ revisionId: z.uuid().toLowerCase() })

export function registerRuntimeRoutes(app: FastifyInstance, pool: Pool, observations?: ObservationCache) {
  const projection = createRuntimeProjection(pool, observations)

  app.get('/api/v1/runtime/snapshot', async request => {
    const { revisionId } = validate(snapshotQuery, request.query)
    return projection.snapshot(request.cookies[displayCookie], revisionId)
  })
}
