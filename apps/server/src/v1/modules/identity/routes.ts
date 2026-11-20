import { createHmac, timingSafeEqual } from 'node:crypto'
import cookie from '@fastify/cookie'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { inV1Transaction } from '../../database.ts'
import { V1Problem } from '../../problem.ts'
import { archiveSpace, assignMember, createSpace, listMemberships, removeMember, renameSpace } from '../spaces/admin.ts'
import { listAccessibleSpaces } from '../spaces/store.ts'
import { disableEditor, listAccounts } from './accounts.ts'
import { initializeHousehold, normalizeUsername } from './bootstrap.ts'
import { createEditorInvitation, redeemEditorInvitation, revokeEditorInvitation } from './invitations.ts'
import { createAuthLimits } from './limits.ts'
import { registerOidcRoutes } from './oidc.ts'
import type { OidcOptions } from './oidc.ts'
import { hashPassword, verifyPassword } from './password.ts'
import { accountPassword, changePassword } from './recovery.ts'
import { bootstrapRequired, currentSession, digestToken, listSessions, loginCandidate, replaceSession, revokeSession } from './sessions.ts'
import type { Account } from './sessions.ts'

const sessionCookie = 'haku_session'
const cookieOptions = { path: '/', httpOnly: true, secure: true, sameSite: 'lax' } as const
const username = z.string().trim().min(1).max(64).refine(value => !/\p{Cc}/u.test(value))
const credentials = z.strictObject({ username, password: z.string().min(1).max(256) })
const bootstrap = credentials.extend({ password: z.string().min(12).max(256), code: z.string().regex(/^[A-Za-z0-9_-]{43}$/) })
const sessionParams = z.strictObject({ sessionId: z.uuid() })
const invitationParams = z.strictObject({ invitationId: z.uuid() })
const accountParams = z.strictObject({ userId: z.uuid().toLowerCase() })
const spaceParams = z.strictObject({ spaceId: z.uuid().toLowerCase() })
const membershipParams = spaceParams.extend({ userId: z.uuid().toLowerCase() })
const passwordChange = z.strictObject({ currentPassword: z.string().min(1).max(256), newPassword: z.string().min(12).max(256) })
const spaceInput = z.strictObject({ name: z.string().trim().min(1).max(120).refine(value => !/\p{Cc}/u.test(value)) })
const invitationInput = z.strictObject({ spaceIds: z.array(z.uuid().toLowerCase()).min(1).max(32)
  .refine(ids => ids.length === new Set(ids).size) })
const pageQuery = z.strictObject({
  cursor: z.string().max(128).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})
const cursorFormat = /^([a-f0-9-]{36})\.([A-Za-z0-9_-]{43})$/

export type LocalIdentityOptions = {
  pool: Pool
  origin: string
  cursorKey: Buffer
  setup?: { digest: Buffer; expiresAt: number }
  oidc?: OidcOptions['provider']
  oidcFetch?: OidcOptions['providerFetch']
}

function validate<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data)
  if (!result.success) throw new V1Problem(400, 'INVALID_INPUT', 'Bad Request')
  return result.data
}

function setCookie(reply: FastifyReply, token: string) {
  reply.setCookie(sessionCookie, token, { ...cookieOptions, maxAge: 7 * 86400 })
}

function authenticationRequired() {
  return new V1Problem(401, 'SESSION_REQUIRED', 'Unauthorized')
}

function throttle() {
  return new V1Problem(429, 'TRY_LATER', 'Too Many Requests', 60)
}

function presentAccount(id: string, name: string, role: Account['role'], oidcLinked = false): Account {
  return { id, username: name, role, active: true, oidcLinked }
}

export async function localIdentityRoutes(app: FastifyInstance, options: LocalIdentityOptions) {
  const { pool, origin, cursorKey } = options
  let setup = options.setup
  const limits = createAuthLimits()
  await app.register(cookie)
  app.addHook('onRequest', async request => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method) && request.headers.origin !== origin) {
      throw new V1Problem(403, 'ORIGIN_DENIED', 'Forbidden')
    }
  })

  async function requireSession(request: FastifyRequest) {
    const actor = await currentSession(pool, request.cookies[sessionCookie])
    if (!actor) throw authenticationRequired()
    return actor
  }

  async function requireOwner(request: FastifyRequest) {
    const actor = await requireSession(request)
    if (actor.role !== 'owner') throw new V1Problem(403, 'OWNER_REQUIRED', 'Forbidden')
    return actor
  }

  function cursorMac(scope: string, id: string) {
    return createHmac('sha256', cursorKey).update(`${scope}:${id}`).digest()
  }

  function readPage(scope: string, request: FastifyRequest) {
    const query = validate(pageQuery, request.query)
    let after: string | null = null
    if (query.cursor) {
      const cursor = cursorFormat.exec(query.cursor)
      if (!cursor || !z.uuid().safeParse(cursor[1]).success
        || !timingSafeEqual(cursorMac(scope, cursor[1]), Buffer.from(cursor[2], 'base64url'))) {
        throw new V1Problem(400, 'INVALID_CURSOR', 'Bad Request')
      }
      after = cursor[1]
    }
    return { scope, after, count: query.limit + 1 }
  }

  function pageOf<T extends { id: string }>(page: ReturnType<typeof readPage>, rows: T[]) {
    const items = rows.slice(0, page.count - 1)
    const last = rows.length === page.count ? items.at(-1) : undefined
    return {
      items,
      nextCursor: last ? last.id + '.' + cursorMac(page.scope, last.id).toString('base64url') : null,
    }
  }

  app.get('/api/v1/auth/state', async request => {
    const [needed, signedIn] = await Promise.all([
      bootstrapRequired(pool),
      currentSession(pool, request.cookies[sessionCookie]),
    ])
    let account: Account | null = null
    if (signedIn) account = presentAccount(signedIn.id, signedIn.username, signedIn.role, signedIn.oidcLinked)
    return { bootstrapRequired: needed, oidcAvailable: Boolean(options.oidc), account }
  })

  app.post('/api/v1/auth/bootstrap', { bodyLimit: 4096 }, async (request, reply) => {
    const data = validate(bootstrap, request.body)
    if (!limits.allow(`bootstrap:${request.ip}`, 10)) throw throttle()
    if (!(await bootstrapRequired(pool))) throw new V1Problem(409, 'OWNER_EXISTS', 'Conflict')
    const challenge = setup
    if (!challenge || challenge.expiresAt <= Date.now() || !timingSafeEqual(challenge.digest, digestToken(data.code))) {
      throw new V1Problem(403, 'INVALID_SETUP', 'Forbidden')
    }
    const release = limits.reserve()
    if (!release) throw throttle()
    try {
      const hash = await hashPassword(data.password)
      const result = await inV1Transaction(pool, async connection => {
        const owner = await initializeHousehold(connection, data.username, hash, challenge.expiresAt)
        if (!owner) {
          if (challenge.expiresAt <= Date.now()) throw new V1Problem(403, 'INVALID_SETUP', 'Forbidden')
          throw new V1Problem(409, 'OWNER_EXISTS', 'Conflict')
        }
        const token = await replaceSession(connection, owner.ownerId, hash, request.cookies[sessionCookie])
        if (!token) throw new Error('Initial account session could not be stored.')
        return { owner, token }
      })
      setup = undefined
      setCookie(reply, result.token)
      return reply.code(201).send(presentAccount(result.owner.ownerId, data.username, 'owner'))
    } finally { release() }
  })

  app.post('/api/v1/auth/session', { bodyLimit: 4096 }, async (request, reply) => {
    const data = validate(credentials, request.body)
    const key = normalizeUsername(data.username)
    if (!limits.allow(`login-client:${request.ip}`, 30) || !limits.allow(`login-account:${key}`, 8)) throw throttle()
    const release = limits.reserve()
    if (!release) throw throttle()
    try {
      const candidate = await loginCandidate(pool, key)
      const matches = await verifyPassword(data.password, candidate?.password_hash)
      if (!candidate?.enabled || !matches) throw new V1Problem(401, 'INVALID_CREDENTIALS', 'Unauthorized')
      const token = await inV1Transaction(pool, connection => replaceSession(
        connection, candidate.id, candidate.password_hash, request.cookies[sessionCookie],
      ))
      if (!token) throw new V1Problem(401, 'INVALID_CREDENTIALS', 'Unauthorized')
      setCookie(reply, token)
      return presentAccount(candidate.id, candidate.username, candidate.role, candidate.oidcLinked)
    } finally { release() }
  })

  app.delete('/api/v1/auth/session', async (request, reply) => {
    const actor = await requireSession(request)
    await revokeSession(pool, actor, actor.sessionId)
    return reply.clearCookie(sessionCookie, cookieOptions).code(204).send()
  })

  app.post('/api/v1/invitations', { bodyLimit: 4096 }, async (request, reply) => {
    await requireOwner(request)
    const { spaceIds } = validate(invitationInput, request.body)
    const invitation = await inV1Transaction(pool, db => createEditorInvitation(db, spaceIds))
    return reply.code(201).send(invitation)
  })

  app.delete('/api/v1/invitations/:invitationId', async (request, reply) => {
    await requireOwner(request)
    const { invitationId } = validate(invitationParams, request.params)
    if (!await revokeEditorInvitation(pool, invitationId)) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
    return reply.code(204).send()
  })

  app.post('/api/v1/auth/invitations/redeem', { bodyLimit: 4096 }, async (request, reply) => {
    const { code, username: name, password } = validate(bootstrap, request.body)
    if (!limits.allow(`invitation:${request.ip}`, 10)) throw throttle()
    const release = limits.reserve()
    if (!release) throw throttle()
    try {
      const passwordHash = await hashPassword(password)
      const result = await inV1Transaction(pool, db =>
        redeemEditorInvitation(db, code, name, passwordHash, request.cookies[sessionCookie]))
      setCookie(reply, result.token)
      return reply.code(201).send(presentAccount(result.accountId, name, 'editor'))
    } finally { release() }
  })

  app.get('/api/v1/auth/sessions', async request => listSessions(pool, await requireSession(request)))

  app.put('/api/v1/auth/password', { bodyLimit: 4096 }, async (request, reply) => {
    const actor = await requireSession(request)
    const { currentPassword, newPassword } = validate(passwordChange, request.body)
    if (!limits.allow(`password:${actor.id}`, 8)) throw throttle()
    const release = limits.reserve()
    if (!release) throw throttle()
    try {
      const previousHash = await accountPassword(pool, actor.id)
      if (!await verifyPassword(currentPassword, previousHash) || !previousHash) {
        throw new V1Problem(401, 'INVALID_CREDENTIALS', 'Unauthorized')
      }
      const nextHash = await hashPassword(newPassword)
      const changed = await inV1Transaction(pool, db => changePassword(db, actor.id, nextHash, previousHash))
      if (!changed) throw new V1Problem(409, 'CREDENTIALS_CHANGED', 'Conflict')
      return reply.clearCookie(sessionCookie, cookieOptions).code(204).send()
    } finally { release() }
  })

  app.delete('/api/v1/auth/sessions/:sessionId', async (request, reply) => {
    const actor = await requireSession(request)
    const { sessionId } = validate(sessionParams, request.params)
    if (!await revokeSession(pool, actor, sessionId)) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
    if (actor.sessionId === sessionId) reply.clearCookie(sessionCookie, cookieOptions)
    return reply.code(204).send()
  })

  app.get('/api/v1/spaces', async request => {
    const actor = await requireSession(request)
    const page = readPage(`spaces:${actor.id}`, request)
    const spaces = await listAccessibleSpaces(pool, actor.id, page.after, page.count)
    return pageOf(page, spaces.map(space => ({ ...space, archived: false })))
  })

  app.get('/api/v1/accounts', async request => {
    const actor = await requireOwner(request)
    const page = readPage(`accounts:${actor.id}`, request)
    return pageOf(page, await listAccounts(pool, page.after, page.count))
  })

  app.delete('/api/v1/accounts/:userId', async (request, reply) => {
    await requireOwner(request)
    const { userId } = validate(accountParams, request.params)
    await inV1Transaction(pool, db => disableEditor(db, userId))
    return reply.code(204).send()
  })

  app.post('/api/v1/spaces', { bodyLimit: 4096 }, async (request, reply) => {
    await requireOwner(request)
    const { name } = validate(spaceInput, request.body)
    return reply.code(201).send(await createSpace(pool, name))
  })

  app.patch('/api/v1/spaces/:spaceId', { bodyLimit: 4096 }, async request => {
    await requireOwner(request)
    const { spaceId } = validate(spaceParams, request.params)
    const { name } = validate(spaceInput, request.body)
    return inV1Transaction(pool, db => renameSpace(db, spaceId, name))
  })

  app.delete('/api/v1/spaces/:spaceId', async (request, reply) => {
    await requireOwner(request)
    const { spaceId } = validate(spaceParams, request.params)
    await inV1Transaction(pool, db => archiveSpace(db, spaceId))
    return reply.code(204).send()
  })

  app.get('/api/v1/spaces/:spaceId/members', async request => {
    const actor = await requireOwner(request)
    const { spaceId } = validate(spaceParams, request.params)
    const page = readPage(`members:${actor.id}:${spaceId}`, request)
    const result = pageOf(page, await inV1Transaction(pool, db => listMemberships(db, spaceId, page.after, page.count)))
    return { ...result, items: result.items.map(member => ({ spaceId, userId: member.id })) }
  })

  app.put('/api/v1/spaces/:spaceId/members/:userId', async (request, reply) => {
    await requireOwner(request)
    const { spaceId, userId } = validate(membershipParams, request.params)
    await inV1Transaction(pool, db => assignMember(db, spaceId, userId))
    return reply.code(204).send()
  })

  app.delete('/api/v1/spaces/:spaceId/members/:userId', async (request, reply) => {
    await requireOwner(request)
    const { spaceId, userId } = validate(membershipParams, request.params)
    await inV1Transaction(pool, db => removeMember(db, spaceId, userId))
    return reply.code(204).send()
  })

  registerOidcRoutes(app, {
    pool, origin, provider: options.oidc, providerFetch: options.oidcFetch, sessionCookie,
    passwordLimits: limits,
    setSession: setCookie,
    clearSession: reply => { reply.clearCookie(sessionCookie, cookieOptions) },
  })
}
