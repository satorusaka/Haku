import { timingSafeEqual } from 'node:crypto'
import cookie from '@fastify/cookie'
import websocket from '@fastify/websocket'
import { v1DisplayFrameMaxBytes, v1DisplaySettingsSubprotocol, v1DisplaySubprotocol } from '@haku/contracts'
import type { FastifyInstance, FastifyReply } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { inV1Transaction } from '../../database.ts'
import { createPaging, namedEntity, validate } from '../../http.ts'
import { V1Problem } from '../../problem.ts'
import type { DisplayEvents } from '../display-events/engine.ts'
import { registerExtensionRoutes } from '../extensions/routes.ts'
import type { ExtensionOptions } from '../extensions/routes.ts'
import { registerDisplayRoutes } from '../displays/routes.ts'
import { registerDisplaySettingsRoutes } from '../displays/settings-routes.ts'
import { registerBackgroundRoutes } from '../backgrounds/routes.ts'
import { registerPairingRoutes } from '../displays/pairing-routes.ts'
import type { createIntegrationLifecycle } from '../integrations/lifecycle.ts'
import { registerIntegrationRoutes } from '../integrations/routes.ts'
import { auditedChange, humanAudit, recordAudit, registerOwnerAudit } from '../operations/audit.ts'
import { registerOwnerDiagnostics } from '../operations/diagnostics.ts'
import { registerOwnerOverview, startOverviewSampler } from '../operations/overview.ts'
import { registerRuntimeRoutes } from '../runtime/routes.ts'
import type { createRuntimeCommands } from '../runtime/commands.ts'
import { createRuntimeChanges } from '../runtime/changes.ts'
import { archiveSpace, assignMember, createSpace, listMemberships, removeMember, renameSpace } from '../spaces/admin.ts'
import { registerResourceRoutes } from '../spaces/resource-routes.ts'
import { listAccessibleSpaces } from '../spaces/store.ts'
import { registerWidgetRoutes } from '../widgets/routes.ts'
import { registerWidgetFormat } from '../widgets/format.ts'
import type { WidgetPublishing } from '../widgets/format.ts'
import type { V3Measure } from '../widgets/v3-measurement.ts'
import { disableEditor, enableEditor, listAccounts } from './accounts.ts'
import { requireOwner, requireSession, sessionCookie } from './http.ts'
import { initializeHousehold, normalizeUsername } from './bootstrap.ts'
import { createEditorInvitation, listEditorInvitations, redeemEditorInvitation, revokeEditorInvitation } from './invitations.ts'
import { createAuthLimits } from './limits.ts'
import { registerOidcRoutes } from './oidc.ts'
import type { OidcOptions } from './oidc.ts'
import { hashPassword, verifyPassword } from './password.ts'
import { accountPassword, changePassword } from './recovery.ts'
import { bootstrapRequired, currentSession, digestToken, listSessions, loginCandidate, replaceSession, revokeSession } from './sessions.ts'
import type { Account } from './sessions.ts'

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
const invitationInput = z.strictObject({ spaceIds: z.array(z.uuid().toLowerCase()).min(1).max(32)
  .refine(ids => ids.length === new Set(ids).size) })

export type LocalIdentityOptions = {
  pool: Pool
  origin: string
  cursorKey: Buffer
  serveStudio?: boolean
  serverVersion?: string
  /** How often the Overview samples fleet health; five minutes unless a test needs it sooner. */
  overviewSampleMs?: number
  setup?: { digest: Buffer; expiresAt: number }
  oidc?: OidcOptions['provider']
  oidcFetch?: OidcOptions['providerFetch']
  integrations?: ReturnType<typeof createIntegrationLifecycle>
  commands?: ReturnType<typeof createRuntimeCommands>
  displayEvents?: DisplayEvents
  extensions?: ExtensionOptions
  /** The widget format this server runs and, for format 3, how it measures placed widgets (HAK-295). */
  widgets?: { format: 2 } | { format: 3; measure: V3Measure }
}

function setCookie(reply: FastifyReply, token: string) {
  reply.setCookie(sessionCookie, token, { ...cookieOptions, maxAge: 7 * 86400 })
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
  const changes = createRuntimeChanges()
  const unsubscribe = options.integrations?.subscribe(id => changes.emit('integration', id))
  const unsubscribeCommands = options.commands?.subscribe(changes.commandResult)
  // Smart rotate (ADR-026) reads published pages and settings again when they change, and moves displays through the stream.
  const unsubscribeRotations = options.displayEvents?.subscribe(id => changes.emit('display', id))
  const unsubscribeTargets = changes.subscribe(change => {
    if (change.type === 'display' || change.type === 'space') options.displayEvents?.invalidate()
    // Adapters whose extensions ask for the household location reconnect with the new one.
    if (change.type === 'household') options.integrations?.householdChanged().catch(() => undefined)
  })
  app.addHook('onClose', async () => {
    unsubscribe?.()
    unsubscribeCommands?.()
    unsubscribeRotations?.()
    unsubscribeTargets()
  })
  await app.register(cookie)
  await app.register(websocket, {
    options: {
      maxPayload: v1DisplayFrameMaxBytes,
      perMessageDeflate: false,
      handleProtocols: protocols => protocols.has(v1DisplaySettingsSubprotocol) ? v1DisplaySettingsSubprotocol
        : protocols.has(v1DisplaySubprotocol) ? v1DisplaySubprotocol : false,
    },
    preClose(done) {
      const server = this.websocketServer
      for (const socket of server.clients) socket.close(1013)
      const deadline = setTimeout(() => { for (const socket of server.clients) socket.terminate() }, 250)
      deadline.unref()
      server.close(error => { clearTimeout(deadline); done(error) })
    },
  })
  app.addHook('onRequest', async request => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method) && request.headers.origin !== origin) {
      throw new V1Problem(403, 'ORIGIN_DENIED', 'Forbidden')
    }
  })

  const { readPage, pageOf } = createPaging(cursorKey)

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
        await recordAudit(connection, { actorType: 'owner', actorId: owner.ownerId, requestId: request.id },
          'owner.bootstrap', [owner.ownerId, owner.defaultSpaceId])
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
    const actor = await requireSession(pool, request)
    await revokeSession(pool, actor, actor.sessionId)
    return reply.clearCookie(sessionCookie, cookieOptions).code(204).send()
  })

  app.get('/api/v1/invitations', async request => {
    const owner = await requireOwner(pool, request)
    const page = readPage(`invitations:${owner.id}`, request)
    return pageOf(page, await listEditorInvitations(pool, page.after, page.count))
  })

  app.post('/api/v1/invitations', { bodyLimit: 4096 }, async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { spaceIds } = validate(invitationInput, request.body)
    const invitation = await inV1Transaction(pool, async db => {
      const created = await createEditorInvitation(db, spaceIds)
      await recordAudit(db, humanAudit(owner, request.id), 'invitation.issue', [created.id])
      return created
    })
    return reply.code(201).send(invitation)
  })

  app.delete('/api/v1/invitations/:invitationId', async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { invitationId } = validate(invitationParams, request.params)
    await auditedChange(pool, humanAudit(owner, request.id), 'invitation.revoke', [invitationId], async db => {
      if (!await revokeEditorInvitation(db, invitationId)) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
    })
    return reply.code(204).send()
  })

  app.post('/api/v1/auth/invitations/redeem', { bodyLimit: 4096 }, async (request, reply) => {
    const { code, username: name, password } = validate(bootstrap, request.body)
    if (!limits.allow(`invitation:${request.ip}`, 10)) throw throttle()
    const release = limits.reserve()
    if (!release) throw throttle()
    try {
      const passwordHash = await hashPassword(password)
      const result = await inV1Transaction(pool, async db => {
        const redeemed = await redeemEditorInvitation(db, code, name, passwordHash, request.cookies[sessionCookie])
        await recordAudit(db, { actorType: 'editor', actorId: redeemed.accountId, requestId: request.id },
          'invitation.redeem', [redeemed.accountId])
        return redeemed
      })
      setCookie(reply, result.token)
      return reply.code(201).send(presentAccount(result.accountId, name, 'editor'))
    } finally { release() }
  })

  app.get('/api/v1/auth/sessions', async request => listSessions(pool, await requireSession(pool, request)))

  app.put('/api/v1/auth/password', { bodyLimit: 4096 }, async (request, reply) => {
    const actor = await requireSession(pool, request)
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
      await auditedChange(pool, humanAudit(actor, request.id), 'account.password', [actor.id], async db => {
        if (!await changePassword(db, actor.id, nextHash, previousHash)) throw new V1Problem(409, 'CREDENTIALS_CHANGED', 'Conflict')
      })
      return reply.clearCookie(sessionCookie, cookieOptions).code(204).send()
    } finally { release() }
  })

  app.delete('/api/v1/auth/sessions/:sessionId', async (request, reply) => {
    const actor = await requireSession(pool, request)
    const { sessionId } = validate(sessionParams, request.params)
    if (!await revokeSession(pool, actor, sessionId)) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
    if (actor.sessionId === sessionId) reply.clearCookie(sessionCookie, cookieOptions)
    return reply.code(204).send()
  })

  app.get('/api/v1/spaces', async request => {
    const actor = await requireSession(pool, request)
    const page = readPage(`spaces:${actor.id}`, request)
    const spaces = await listAccessibleSpaces(pool, actor.id, page.after, page.count)
    return pageOf(page, spaces.map(space => ({ ...space, archived: false })))
  })

  app.get('/api/v1/accounts', async request => {
    const actor = await requireOwner(pool, request)
    const page = readPage(`accounts:${actor.id}`, request)
    return pageOf(page, await listAccounts(pool, page.after, page.count))
  })

  app.delete('/api/v1/accounts/:userId', async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { userId } = validate(accountParams, request.params)
    await auditedChange(pool, humanAudit(owner, request.id), 'account.disable', [userId], db => disableEditor(db, userId))
    return reply.code(204).send()
  })

  app.post('/api/v1/accounts/:userId/enable', async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { userId } = validate(accountParams, request.params)
    await inV1Transaction(pool, async db => {
      if (await enableEditor(db, userId)) {
        await recordAudit(db, humanAudit(owner, request.id), 'account.enable', [userId])
      }
    })
    return reply.code(204).send()
  })

  app.post('/api/v1/spaces', { bodyLimit: 4096 }, async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { name } = validate(namedEntity, request.body)
    const space = await inV1Transaction(pool, async db => {
      const created = await createSpace(db, name)
      await recordAudit(db, humanAudit(owner, request.id), 'space.create', [created.id])
      return created
    })
    return reply.code(201).send(space)
  })

  app.patch('/api/v1/spaces/:spaceId', { bodyLimit: 4096 }, async request => {
    const owner = await requireOwner(pool, request)
    const { spaceId } = validate(spaceParams, request.params)
    const { name } = validate(namedEntity, request.body)
    return auditedChange(pool, humanAudit(owner, request.id), 'space.rename', [spaceId], db => renameSpace(db, spaceId, name))
  })

  app.delete('/api/v1/spaces/:spaceId', async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { spaceId } = validate(spaceParams, request.params)
    await auditedChange(pool, humanAudit(owner, request.id), 'space.archive', [spaceId], db => archiveSpace(db, spaceId))
    return reply.code(204).send()
  })

  app.get('/api/v1/spaces/:spaceId/members', async request => {
    const actor = await requireOwner(pool, request)
    const { spaceId } = validate(spaceParams, request.params)
    const page = readPage(`members:${actor.id}:${spaceId}`, request)
    const result = pageOf(page, await inV1Transaction(pool, db => listMemberships(db, spaceId, page.after, page.count)))
    return { ...result, items: result.items.map(({ id, joinedAt }) => ({ spaceId, userId: id, joinedAt })) }
  })

  app.put('/api/v1/spaces/:spaceId/members/:userId', async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { spaceId, userId } = validate(membershipParams, request.params)
    await auditedChange(pool, humanAudit(owner, request.id), 'membership.assign', [spaceId, userId],
      db => assignMember(db, spaceId, userId))
    return reply.code(204).send()
  })

  app.delete('/api/v1/spaces/:spaceId/members/:userId', async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { spaceId, userId } = validate(membershipParams, request.params)
    await auditedChange(pool, humanAudit(owner, request.id), 'membership.remove', [spaceId, userId],
      db => removeMember(db, spaceId, userId))
    return reply.code(204).send()
  })

  const observations = options.integrations?.observations
  const widgets = options.widgets ?? { format: 2 as const }
  const publishing: WidgetPublishing = widgets.format === 2 ? widgets : {
    ...widgets,
    // Measurement reads the bound resources as they report now, so it sees the values the display will show first.
    read: observations ? (resourceId, capability) => {
      const state = observations.readResource(resourceId, capability)
      return { availability: state.availability, value: state.value as Record<string, unknown> | null }
    } : undefined,
  }
  registerWidgetFormat(app, pool, widgets.format, options.serverVersion ?? 'dev')
  registerDisplayRoutes(app, pool, cursorKey, changes, publishing)
  registerDisplaySettingsRoutes(app, pool, changes)
  registerBackgroundRoutes(app, pool, cursorKey)
  registerPairingRoutes(app, pool, origin, cursorKey, changes)
  registerResourceRoutes(app, pool, cursorKey, changes, options.integrations?.observations)
  registerWidgetRoutes(app, pool, cursorKey, changes, publishing)
  registerExtensionRoutes(app, pool, changes, options.extensions, options.integrations)
  registerOwnerAudit(app, pool, cursorKey)
  const integrations = options.integrations
  const socketCount = registerRuntimeRoutes(app, pool, origin, changes, integrations?.observations, options.commands,
    integrations ? (...args) => integrations.artwork(...args) : undefined, options.displayEvents,
    integrations ? (...args) => integrations.history(...args) : undefined,
    integrations ? (...args) => integrations.calendarRange(...args) : undefined)
  registerOwnerDiagnostics(app, pool, options.serverVersion ?? 'dev', socketCount, options.integrations?.rejectedReports,
    () => options.displayEvents?.rotating ?? 0)
  registerOwnerOverview(app, pool, options.integrations?.observations)
  startOverviewSampler(app, pool, options.integrations?.observations, options.overviewSampleMs)
  if (options.integrations) registerIntegrationRoutes(app, pool, cursorKey, options.integrations, changes, origin)

  registerOidcRoutes(app, {
    pool, origin, provider: options.oidc, providerFetch: options.oidcFetch, sessionCookie,
    returnToStudio: options.serveStudio,
    passwordLimits: limits,
    setSession: setCookie,
    clearSession: reply => { reply.clearCookie(sessionCookie, cookieOptions) },
  })
}
