import type { FastifyRequest } from 'fastify'
import type { Pool } from 'pg'
import { readCookie } from '../../address.ts'
import { V1Problem } from '../../problem.ts'
import { currentSession } from './sessions.ts'

export const sessionCookie = 'haku_session'

export async function requireSession(pool: Pool, request: FastifyRequest) {
  const actor = await currentSession(pool, readCookie(request, sessionCookie))
  if (!actor) throw new V1Problem(401, 'SESSION_REQUIRED', 'Unauthorized')
  return actor
}

export async function requireOwner(pool: Pool, request: FastifyRequest) {
  const actor = await requireSession(pool, request)
  if (actor.role !== 'owner') throw new V1Problem(403, 'OWNER_REQUIRED', 'Forbidden')
  return actor
}
