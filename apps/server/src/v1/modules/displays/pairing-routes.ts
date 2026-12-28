import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import {
  displayRequestSecretHeader, v1DisplayPresenceReportSchema, v1DisplayRequestApproveSchema, v1DisplayRequestCreateSchema,
} from '@haku/contracts'
import { dropCookie, keepCookie, readCookie } from '../../address.ts'
import { inV1Transaction } from '../../database.ts'
import { createPaging, validate } from '../../http.ts'
import { V1Problem } from '../../problem.ts'
import { requireOwner } from '../identity/http.ts'
import { createAuthLimits } from '../identity/limits.ts'
import type { RuntimeChanges } from '../runtime/changes.ts'
import { auditedChange, humanAudit, recordAudit } from '../operations/audit.ts'
import {
  approveDisplayRequest, checkInDisplayRequest, claimDisplayRequest, createDisplayRequest, denyDisplayRequest, describeClient,
  listDisplayRequests,
} from './display-requests.ts'
import { createOutdatedScreens } from './outdated-screens.ts'
import {
  displayCookie, endOwnPairing, listPairings, readDisplayScreen, readDisplaySession, reportPresence, revokePairing,
} from './pairings.ts'

const pairingAge = 365 * 86400
const displayParams = z.strictObject({ displayId: z.uuid().toLowerCase() })
const pairingParams = displayParams.extend({ pairingId: z.uuid().toLowerCase() })
const requestParams = z.strictObject({ requestId: z.uuid().toLowerCase() })
const system = (requestId: string) => ({ actorType: 'system' as const, actorId: null, requestId })

/** How many requests one address may start a minute, and how many wrong codes one Owner may try. */
const requestsPerAddress = 10
const wrongCodesPerOwner = 10

function secretOf(request: FastifyRequest) {
  const value = request.headers[displayRequestSecretHeader]
  return typeof value === 'string' ? value : undefined
}

export function registerPairingRoutes(app: FastifyInstance, pool: Pool, cursorKey: Buffer, changes: RuntimeChanges, serverVersion: string) {
  const reloadOutdated = createOutdatedScreens(serverVersion, changes.reload)
  const { readPage, pageOf } = createPaging(cursorKey)
  const limits = createAuthLimits()
  const wrongCodes = createAuthLimits()

  // The screen's side: no sign-in. The secret the screen keeps is the only thing that can collect its pairing.
  app.post('/api/v1/display-requests', { bodyLimit: 1024 }, async (request, reply) => {
    if (!limits.allow(`display-request:${request.ip}`, requestsPerAddress)) throw new V1Problem(429, 'TRY_LATER', 'Too Many Requests', 60)
    const { screen } = validate(v1DisplayRequestCreateSchema, request.body)
    const client = describeClient(request.headers['user-agent'], request.ip)
    const created = await inV1Transaction(pool, async db => {
      const result = await createDisplayRequest(db, screen, client)
      await recordAudit(db, system(request.id), 'display.request', [result.id])
      return result
    })
    return reply.code(201).send(created)
  })

  app.get('/api/v1/display-requests/current', async request =>
    inV1Transaction(pool, db => checkInDisplayRequest(db, secretOf(request))))

  app.post('/api/v1/display-requests/current/claim', { bodyLimit: 1024 }, async (request, reply) => {
    const result = await inV1Transaction(pool, async db => {
      const claimed = await claimDisplayRequest(db, secretOf(request))
      await recordAudit(db, { actorType: 'pairing', actorId: claimed.session.pairingId, requestId: request.id },
        'pairing.claim', [claimed.session.displayId, claimed.session.pairingId, claimed.requestId])
      return claimed
    })
    changes.emit('display', result.session.displayId)
    return keepCookie(reply.code(201), displayCookie, result.token, pairingAge).send(result.session)
  })

  // The Owner's side.
  app.get('/api/v1/display-requests', async request => {
    await requireOwner(pool, request)
    return { items: await listDisplayRequests(pool) }
  })

  app.post('/api/v1/display-requests/approve', { bodyLimit: 4096 }, async request => {
    const owner = await requireOwner(pool, request)
    const key = `display-request-code:${owner.id}`
    if (wrongCodes.exhausted(key, wrongCodesPerOwner)) throw new V1Problem(429, 'TRY_LATER', 'Too Many Requests', 60)
    const input = validate(v1DisplayRequestApproveSchema, request.body)
    try {
      const approved = await inV1Transaction(pool, async db => {
        const result = await approveDisplayRequest(db, owner.id, input)
        if (result.created) await recordAudit(db, humanAudit(owner, request.id), 'display.create', [result.displayId, result.spaceId!])
        await recordAudit(db, humanAudit(owner, request.id), 'display.request.approve', [result.requestId, result.displayId])
        if (result.calibrated) await recordAudit(db, humanAudit(owner, request.id), 'display.calibrate', [result.displayId])
        return result
      })
      return { requestId: approved.requestId, displayId: approved.displayId, created: approved.created }
    } catch (error) {
      if (error instanceof V1Problem && error.code === 'DISPLAY_REQUEST_NOT_FOUND') wrongCodes.allow(key, wrongCodesPerOwner)
      throw error
    }
  })

  app.post('/api/v1/display-requests/:requestId/deny', { bodyLimit: 1024 }, async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { requestId } = validate(requestParams, request.params)
    await auditedChange(pool, humanAudit(owner, request.id), 'display.request.deny', [requestId],
      db => denyDisplayRequest(db, requestId))
    return reply.code(204).send()
  })

  app.get('/api/v1/displays/:displayId/pairings', async request => {
    const owner = await requireOwner(pool, request)
    const { displayId } = validate(displayParams, request.params)
    const page = readPage(`pairings:${owner.id}:${displayId}`, request)
    return pageOf(page, await inV1Transaction(pool, db => listPairings(db, owner.id, displayId, page.after, page.count)))
  })

  app.get('/api/v1/displays/:displayId/screen', async request => {
    const owner = await requireOwner(pool, request)
    const { displayId } = validate(displayParams, request.params)
    return inV1Transaction(pool, db => readDisplayScreen(db, owner.id, displayId))
  })

  app.delete('/api/v1/displays/:displayId/pairings/:pairingId', async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { displayId, pairingId } = validate(pairingParams, request.params)
    await auditedChange(pool, humanAudit(owner, request.id), 'pairing.revoke', [displayId, pairingId],
      db => revokePairing(db, owner.id, displayId, pairingId))
    changes.emit('display', displayId)
    return reply.code(204).send()
  })

  app.get('/api/v1/runtime/session', async (request, reply) => {
    const token = readCookie(request, displayCookie)
    const session = await readDisplaySession(pool, token)
    return keepCookie(reply, displayCookie, token!, pairingAge).send(session)
  })

  // What the screen shows and what it is, for the display overview (HAK-412).
  app.post('/api/v1/runtime/presence', { bodyLimit: 2048 }, async (request, reply) => {
    const session = await readDisplaySession(pool, readCookie(request, displayCookie))
    const report = validate(v1DisplayPresenceReportSchema, request.body)
    await reportPresence(pool, session.pairingId, report)
    reloadOutdated(session.pairingId, session.displayId, report.appVersion)
    return reply.code(204).send()
  })

  // Unpair from the display's settings page (ADR-029): the pairing revokes itself and the cookie is cleared.
  app.delete('/api/v1/runtime/session', async (request, reply) => {
    const session = await readDisplaySession(pool, readCookie(request, displayCookie))
    await inV1Transaction(pool, async db => {
      await endOwnPairing(db, session.pairingId)
      await recordAudit(db, { actorType: 'pairing', actorId: session.pairingId, requestId: request.id }, 'pairing.unpair', [session.displayId, session.pairingId])
    })
    changes.emit('display', session.displayId)
    return dropCookie(reply, displayCookie).code(204).send()
  })
}
