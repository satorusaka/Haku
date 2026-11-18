import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import QRCode from 'qrcode'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Pool } from 'pg'
import { cookieSettings, requireOwner } from './auth.ts'
import { displayRow, transaction } from './db.ts'
import type { Connection, PairingRow } from './db.ts'
import { ApiError, input } from './http.ts'
import { randomToken, tokenHash } from './secrets.ts'

const displayCookie = 'haku_display'
const duration = 10 * 60 * 1000
const paramsSchema = z.object({ id: z.uuid() })
export const launchPath = (id: string) => `/display/${id}`

export async function requirePairing(db: Connection, request: FastifyRequest) {
  const token = request.cookies[displayCookie]
  if (token) {
    const { rows: [pairing] } = await db.query<PairingRow>(`SELECT p.id,p.display_id,p.revoked_at,d.active_revision_id
      FROM haku_pairing p JOIN haku_display d ON p.display_id=d.id WHERE p.token_hash=$1`, [tokenHash(token)])
    if (pairing?.revoked_at) throw new ApiError(403, 'PAIRING_REVOKED', 'This browser’s pairing has ended. Ask the owner for a fresh link.')
    if (pairing) return pairing
  }
  throw new ApiError(401, 'PAIRING_REQUIRED', 'Pair this browser using a link from Haku Studio.')
}

export function pairingRoutes(app: FastifyInstance, pool: Pool, origin: string, changed: (displayId: string) => void) {
  const cookie = { ...cookieSettings(origin), maxAge: 365 * 24 * 60 * 60 }
  app.post('/api/v1/studio/displays/:id/pairing-links', async (request, reply) => {
    await requireOwner(pool, request)
    const { id } = input(paramsSchema, request.params)
    const token = randomToken()
    const expiresAt = new Date(Date.now() + duration)
    await transaction(pool, async (db) => {
      await displayRow(db, id, true)
      await db.query(`INSERT INTO haku_pairing_link(display_id,token_hash,expires_at) VALUES($1,$2,$3)
        ON CONFLICT(display_id) DO UPDATE SET token_hash=excluded.token_hash, expires_at=excluded.expires_at`, [id, tokenHash(token), expiresAt])
    })
    const launchUrl = origin + launchPath(id)
    const url = `${launchUrl}#pair=${token}`
    const qrSvg = await QRCode.toString(url, { type: 'svg', margin: 2 })
    return reply.code(201).send({ url, launchUrl, expiresAt, qrSvg })
  })

  app.post('/api/v1/pairings/redeem', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (request, reply) => {
    const { displayId, token } = input(z.strictObject({ displayId: z.uuid(), token: z.string().min(1).max(128) }), request.body)
    const credential = randomToken()
    const pairingId = randomUUID()
    await transaction(pool, async (db) => {
      await displayRow(db, displayId, true)
      const redeemed = await db.query('DELETE FROM haku_pairing_link WHERE display_id=$1 AND token_hash=$2 AND expires_at>now()', [displayId, tokenHash(token)])
      if (!redeemed.rowCount) throw new ApiError(403, 'INVALID_PAIRING_LINK', 'This link is invalid or expired. Generate a fresh link in Studio.')
      await db.query('UPDATE haku_pairing SET revoked_at=now() WHERE display_id=$1 AND revoked_at IS NULL', [displayId])
      await db.query('INSERT INTO haku_pairing(display_id,id,token_hash) VALUES($1,$2,$3)', [displayId, pairingId, tokenHash(credential)])
      await db.query('UPDATE haku_display SET last_seen_at=now() WHERE id=$1', [displayId])
    })
    changed(displayId)
    return reply.code(201).setCookie(displayCookie, credential, cookie).send({ displayId, pairingId })
  })

  app.delete('/api/v1/studio/displays/:id/pairings/:pairingId', async (request, reply) => {
    await requireOwner(pool, request)
    const { id, pairingId } = input(paramsSchema.extend({ pairingId: z.uuid() }), request.params)
    await transaction(pool, async (db) => {
      await displayRow(db, id, true)
      await db.query('UPDATE haku_pairing SET revoked_at=now() WHERE display_id=$1 AND id=$2 AND revoked_at IS NULL', [id, pairingId])
    })
    changed(id)
    return reply.code(204).send()
  })
}
