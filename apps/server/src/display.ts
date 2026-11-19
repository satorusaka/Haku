import { z } from 'zod'
import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { commandSchema } from '@haku/contracts'
import type { CommandOutcome, DisplaySession } from '@haku/contracts'
import { displayRow, revision, transaction } from './db.ts'
import type { PairingRow } from './db.ts'
import { ApiError, input, requireOrigin } from './http.ts'
import type { Lights } from './lights.ts'
import { requirePairing } from './pairing.ts'
import type { DisplayStream } from './stream.ts'
import { checkRevision } from './studio.ts'

export function displayRoutes(app: FastifyInstance, pool: Pool, lights: Lights, stream: DisplayStream, origin: string) {
  app.get('/api/v1/display/session', async (request) => {
    const pairing = await requirePairing(pool, request)
    return { displayId: pairing.display_id, pairingId: pairing.id, activeRevisionId: pairing.active_revision_id } satisfies DisplaySession
  })
  app.get('/api/v1/display/config', async (request) => {
    const { revisionId } = input(z.strictObject({ revisionId: z.uuid() }), request.query)
    const pairing = await requirePairing(pool, request)
    checkRevision(pairing.active_revision_id, revisionId)
    const published = await revision(pool, pairing.display_id, revisionId)
    if (!published) throw new ApiError(409, 'REVISION_CHANGED', 'Reload the active revision.')
    return published
  })
  const upgrades = new WeakMap<object, PairingRow>()
  app.get('/api/v1/display/stream', {
    websocket: true,
    preValidation: async (request) => {
      requireOrigin(request, origin)
      upgrades.set(request, await requirePairing(pool, request))
    },
  }, (socket, request) => {
    const pairing = upgrades.get(request)
    if (pairing) stream.attach(socket, pairing.display_id, pairing.id)
    else socket.close(1008, 'Pairing required')
  })

  const inFlight = new Set<string>()
  const requests = new Map<string, { payload: string; expires: number }>()
  app.post('/api/v1/display/commands', async (request, reply) => {
    const command = input(commandSchema.extend({ revisionId: z.uuid() }), request.body)
    const { revisionId, commandId, instanceId, action, args } = command
    const pairing = await requirePairing(pool, request)
    const key = `${pairing.id}:${commandId}`
    const payload = JSON.stringify(command)
    await transaction(pool, async (db) => {
      const row = await displayRow(db, pairing.display_id, true)
      await requirePairing(db, request)
      checkRevision(row.active_revision_id, revisionId)
      for (const [id, record] of requests) if (record.expires <= Date.now()) requests.delete(id)
      const prior = requests.get(key)
      if (prior) {
        if (prior.payload !== payload) throw new ApiError(409, 'COMMAND_ID_REUSED', 'Use a new command ID for a different request.')
        return
      }
      const published = await revision(db, row.id, revisionId)
      const widget = published?.config.pages.flatMap((page) => page.widgets).find(({ id }) => id === instanceId)
      const definition = published?.definitions.find(({ id }) => id === widget?.definitionId)
      if (!widget || definition?.actions[action]?.type !== 'light.setPower') throw new ApiError(403, 'CONTROL_DENIED', 'This action is not published for the widget.')
      const resourceId = widget.bindings.light
      const granted = await db.query('SELECT 1 FROM haku_control_grant WHERE display_id=$1 AND instance_id=$2 AND resource_id=$3 AND action=$4', [row.id, instanceId, resourceId, action])
      if (!granted.rowCount) throw new ApiError(403, 'CONTROL_DENIED', 'Grant control for this published light in Studio first.')
      if (lights.report(resourceId).availability !== 'ready') throw new ApiError(503, 'RESOURCE_UNAVAILABLE', 'The light has no fresh report.')
      if (inFlight.has(resourceId)) throw new ApiError(409, 'COMMAND_IN_PROGRESS', 'Wait for the current command to finish.')
      if (requests.size >= 4096) throw new ApiError(429, 'TRY_LATER', 'Wait before sending another command.')

      inFlight.add(resourceId)
      requests.set(key, { payload, expires: Date.now() + 60000 })
      // Start dispatch with the same row lock used by publication, revocation, and grant updates.
      let result: Promise<CommandOutcome>
      try { result = lights.setPower(resourceId, args.isOn) } catch { result = Promise.resolve('failed') }
      void result.catch((): CommandOutcome => 'failed').then((outcome) => {
        inFlight.delete(resourceId)
        stream.result(pairing.id, { type: 'command.result', revisionId, commandId, outcome })
      })
    })
    return reply.code(202).send({ commandId, status: 'accepted' })
  })
}
