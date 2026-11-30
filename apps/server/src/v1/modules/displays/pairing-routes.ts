import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { inV1Transaction } from '../../database.ts'
import { createPaging, validate } from '../../http.ts'
import { V1Problem } from '../../problem.ts'
import { requireOwner } from '../identity/http.ts'
import { createAuthLimits } from '../identity/limits.ts'
import { isOpaqueToken } from '../identity/sessions.ts'
import type { RuntimeChanges } from '../runtime/changes.ts'
import { auditedChange, humanAudit, recordAudit } from '../operations/audit.ts'
import { createPairingLink, displayCookie, endOwnPairing, listPairings, readDisplaySession, redeemPairingLink, revokePairing } from './pairings.ts'

const cookieOptions = { path: '/', httpOnly: true, secure: true, sameSite: 'lax', maxAge: 365 * 86400 } as const
const displayParams = z.strictObject({ displayId: z.uuid().toLowerCase() })
const pairingParams = displayParams.extend({ pairingId: z.uuid().toLowerCase() })
const redeemBody = displayParams.extend({ code: z.string().refine(isOpaqueToken) })

export function registerPairingRoutes(app: FastifyInstance, pool: Pool, origin: string, cursorKey: Buffer, changes: RuntimeChanges) {
  const { readPage, pageOf } = createPaging(cursorKey)
  const limits = createAuthLimits()

  app.post('/api/v1/displays/:displayId/pairing-links', async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { displayId } = validate(displayParams, request.params)
    const link = await auditedChange(pool, humanAudit(owner, request.id), 'pairing.link', [displayId],
      db => createPairingLink(db, owner.id, displayId, origin))
    return reply.code(201).send(link)
  })

  app.get('/api/v1/displays/:displayId/pairings', async request => {
    const owner = await requireOwner(pool, request)
    const { displayId } = validate(displayParams, request.params)
    const page = readPage(`pairings:${owner.id}:${displayId}`, request)
    return pageOf(page, await inV1Transaction(pool, db => listPairings(db, owner.id, displayId, page.after, page.count)))
  })

  app.delete('/api/v1/displays/:displayId/pairings/:pairingId', async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { displayId, pairingId } = validate(pairingParams, request.params)
    await auditedChange(pool, humanAudit(owner, request.id), 'pairing.revoke', [displayId, pairingId],
      db => revokePairing(db, owner.id, displayId, pairingId))
    changes.emit('display', displayId)
    return reply.code(204).send()
  })

  app.post('/api/v1/pairings/redeem', { bodyLimit: 4096 }, async (request, reply) => {
    if (!limits.allow(`pairing:${request.ip}`, 30)) throw new V1Problem(429, 'TRY_LATER', 'Too Many Requests', 60)
    const { displayId, code } = validate(redeemBody, request.body)
    const result = await inV1Transaction(pool, async db => {
      const pairing = await redeemPairingLink(db, displayId, code)
      await recordAudit(db, { actorType: 'pairing', actorId: pairing.session.pairingId, requestId: request.id },
        'pairing.redeem', [displayId, pairing.session.pairingId])
      return pairing
    })
    changes.emit('display', displayId)
    return reply.code(201).setCookie(displayCookie, result.token, cookieOptions).send(result.session)
  })

  app.get('/api/v1/runtime/session', async (request, reply) => {
    const token = request.cookies[displayCookie]
    const session = await readDisplaySession(pool, token)
    return reply.setCookie(displayCookie, token!, cookieOptions).send(session)
  })

  // Unpair from the display's settings page (ADR-029): the pairing revokes itself and the cookie is cleared.
  app.delete('/api/v1/runtime/session', async (request, reply) => {
    const session = await readDisplaySession(pool, request.cookies[displayCookie])
    await inV1Transaction(pool, async db => {
      await endOwnPairing(db, session.pairingId)
      await recordAudit(db, { actorType: 'pairing', actorId: session.pairingId, requestId: request.id }, 'pairing.unpair', [session.displayId, session.pairingId])
    })
    changes.emit('display', session.displayId)
    return reply.clearCookie(displayCookie, { path: cookieOptions.path }).code(204).send()
  })
}
