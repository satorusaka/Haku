import { v1CommandRequestSchema, v1ManualNavigationSchema } from '@haku/contracts'
import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { validate } from '../../http.ts'
import { recordManualNavigation } from '../context/navigation.ts'
import { displayCookie } from '../displays/pairings.ts'
import type { ObservationCache } from '../integrations/observations.ts'
import type { RuntimeChanges } from './changes.ts'
import type { createRuntimeCommands } from './commands.ts'
import { createRuntimeProjection } from './snapshot.ts'
import { registerDisplayStream } from './stream.ts'

const snapshotQuery = z.strictObject({ revisionId: z.uuid().toLowerCase() })
const commandParams = z.strictObject({ commandId: z.uuid().toLowerCase() })

export function registerRuntimeRoutes(
  app: FastifyInstance, pool: Pool, origin: string, changes: RuntimeChanges, observations?: ObservationCache,
  commands?: ReturnType<typeof createRuntimeCommands>,
) {
  const projection = createRuntimeProjection(pool, observations)
  const socketCount = registerDisplayStream(app, pool, origin, projection, changes)

  app.get('/api/v1/runtime/snapshot', async request => {
    const { revisionId } = validate(snapshotQuery, request.query)
    return projection.snapshot(request.cookies[displayCookie], revisionId)
  })
  app.post('/api/v1/runtime/navigation', { bodyLimit: 2048 }, async (request, reply) => {
    const navigation = validate(v1ManualNavigationSchema, request.body)
    const displayId = await recordManualNavigation(pool, request.cookies[displayCookie], navigation)
    changes.emit('display', displayId)
    return reply.code(204).send()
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
