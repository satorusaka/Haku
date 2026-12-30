import { timingSafeEqual } from 'node:crypto'
import cookie from '@fastify/cookie'
import websocket from '@fastify/websocket'
import { v1DisplayFrameMaxBytes, v1DisplaySettingsSubprotocol, v1DisplaySubprotocol, v1StudioSubprotocol } from '@haku/contracts'
import type { FastifyInstance, FastifyReply } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { dropCookie, keepCookie, originOf, readCookie } from '../../address.ts'
import { inV1Transaction } from '../../database.ts'
import { createPaging, namedEntity, validate } from '../../http.ts'
import { V1Problem } from '../../problem.ts'
import type { DisplayEvents } from '../display-events/engine.ts'
import { registerExtensionRoutes } from '../extensions/routes.ts'
import type { ExtensionOptions } from '../extensions/routes.ts'
import { registerDisplayRoutes } from '../displays/routes.ts'
import { registerDisplaySettingsRoutes } from '../displays/settings-routes.ts'
import { registerBackgroundRoutes } from '../backgrounds/routes.ts'
import { registerPhotoRoutes } from '../photos/routes.ts'
import { createPhotoService } from '../photos/service.ts'
import type { PhotoOptions } from '../photos/service.ts'
import { registerPairingRoutes } from '../displays/pairing-routes.ts'
import { registerNotificationRoutes } from '../notifications/feed.ts'
import type { createIntegrationLifecycle } from '../integrations/lifecycle.ts'
import { registerIntegrationRoutes } from '../integrations/routes.ts'
import { auditedChange, humanAudit, recordAudit, registerOwnerAudit } from '../operations/audit.ts'
import { registerAbout } from '../operations/about.ts'
import type { ServerBuild } from '../operations/about.ts'
import type { createReleaseCheck } from '../operations/releases.ts'
import { registerLogDownload } from '../operations/log-download.ts'
import type { Logs } from '../../logs.ts'
import { registerOwnerDiagnostics } from '../operations/diagnostics.ts'
import { registerOwnerOverview, startOverviewSampler } from '../operations/overview.ts'
import { registerRuntimeRoutes } from '../runtime/routes.ts'
import type { createRuntimeCommands } from '../runtime/commands.ts'
import { createRuntimeChanges } from '../runtime/changes.ts'
import { registerStudioStream } from '../studio/stream.ts'
import { integrationNotices, noticeStudio, noticeStudioValues, recheckStudioAccess } from '../studio/changes.ts'
import { archiveSpace, assignMember, createSpace, listMemberships, removeMember, renameSpace } from '../spaces/admin.ts'
import { registerResourceRoutes } from '../spaces/resource-routes.ts'
import { listAccessibleSpaces } from '../spaces/store.ts'
import { registerWidgetRoutes } from '../widgets/routes.ts'
import { registerWidgetFormat } from '../widgets/format.ts'
import { disableEditor, enableEditor, listAccounts } from './accounts.ts'
import { requireOwner, requireSession, sessionCookie } from './http.ts'
import { finishSetup, initializeHousehold, newSetupCode, normalizeUsername, setupFinished } from './bootstrap.ts'
import { createEditorInvitation, listEditorInvitations, redeemEditorInvitation, revokeEditorInvitation } from './invitations.ts'
import { createAuthLimits } from './limits.ts'
import { ownerLinked, registerOidcRoutes } from './oidc.ts'
import type { OidcOptions } from './oidc.ts'
import { hashPassword, verifyPassword } from './password.ts'
import { accountPassword, changePassword } from './recovery.ts'
import { bootstrapRequired, currentSession, digestToken, listSessions, loginCandidate, opaqueToken, replaceSession, revokeSession } from './sessions.ts'
import type { Account } from './sessions.ts'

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

type SetupCode = { digest: Buffer; expiresAt: number }

export type LocalIdentityOptions = {
  pool: Pool
  /** Haku's HTTPS address, or null for home network mode (ADR-043). */
  origin: string | null
  cursorKey: Buffer
  serveStudio?: boolean
  serverVersion?: string
  /** The commit and date the image was built from, for the About page. */
  serverBuild?: Omit<ServerBuild, 'version'>
  /** Reads Haku's own releases; GitHub unless a test replaces it. */
  releaseCheck?: () => ReturnType<ReturnType<typeof createReleaseCheck>>
  /** How often the Overview samples fleet health; five minutes unless a test needs it sooner. */
  overviewSampleMs?: number
  setup?: SetupCode
  /** Prints a new setup code where only someone who runs this server can read it. */
  announceSetupCode?: (code: string) => void
  oidc?: OidcOptions['provider']
  /** Turns off password sign-in once the Owner has linked the provider. */
  oidcOnly?: boolean
  oidcFetch?: OidcOptions['providerFetch']
  integrations?: ReturnType<typeof createIntegrationLifecycle>
  commands?: ReturnType<typeof createRuntimeCommands>
  displayEvents?: DisplayEvents
  extensions?: ExtensionOptions
  /** What Haku keeps of its log, for the Owner to download. */
  logs?: Pick<Logs, 'lines'>
  /** The photo cache's folder and size (HAK-543). */
  photos?: PhotoOptions
}

function setCookie(reply: FastifyReply, token: string) {
  keepCookie(reply, sessionCookie, token, 7 * 86400)
}

function throttle() {
  return new V1Problem(429, 'TRY_LATER', 'Too Many Requests', 60)
}

function presentAccount(id: string, name: string, role: Account['role'], oidcLinked = false): Account {
  return { id, username: name, role, active: true, oidcLinked }
}

export async function localIdentityRoutes(app: FastifyInstance, options: LocalIdentityOptions) {
  const { pool, cursorKey } = options
  let setup = options.setup
  const limits = createAuthLimits()
  const changes = createRuntimeChanges()
  const photos = options.integrations && createPhotoService(pool, options.integrations, options.photos ?? {}, {
    changed: id => changes.emit('display', id), warn: (message, error) => app.log.warn(error === undefined ? {} : { err: error }, message),
  })
  const unsubscribe = options.integrations?.subscribe((id, change) => {
    if (change.kind === 'state') photos?.wake()
    changes.emit('integration', id)
    noticeStudio(null, ...integrationNotices(id, change))
    if (change.kind === 'values') noticeStudioValues(change.resourceIds)
  })
  const unsubscribeCommands = options.commands?.subscribe(changes.commandResult)
  // Smart rotate (ADR-026) reads published pages and settings again when they change, and moves displays through the stream.
  const unsubscribeRotations = options.displayEvents?.subscribe(id => changes.emit('display', id))
  const unsubscribeTargets = changes.subscribe(change => {
    if (change.type === 'display' || change.type === 'space') options.displayEvents?.invalidate()
    // Published pages and events decide which resources an extension keeps up to date.
    if (change.type === 'display' || change.type === 'space') options.integrations?.use.changed()
    // A display may show photos Haku hasn't listed yet.
    if (change.type === 'display') photos?.wake()
    // Extensions that ask for the household location reconnect with the new one.
    if (change.type === 'household') options.integrations?.householdChanged().catch(() => undefined)
  })
  app.addHook('onClose', async () => {
    unsubscribe?.()
    unsubscribeCommands?.()
    unsubscribeRotations?.()
    unsubscribeTargets()
    await photos?.close()
  })
  await app.register(cookie)
  await app.register(websocket, {
    options: {
      maxPayload: v1DisplayFrameMaxBytes,
      perMessageDeflate: false,
      handleProtocols: protocols => protocols.has(v1DisplaySettingsSubprotocol) ? v1DisplaySettingsSubprotocol
        : protocols.has(v1DisplaySubprotocol) ? v1DisplaySubprotocol
        : protocols.has(v1StudioSubprotocol) ? v1StudioSubprotocol : false,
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
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method) && request.headers.origin !== originOf(request)) {
      throw new V1Problem(403, 'ORIGIN_DENIED', 'Forbidden')
    }
  })

  const { readPage, pageOf } = createPaging(cursorKey)
  const onlyOidc = async () => Boolean(options.oidc && options.oidcOnly) && await ownerLinked(pool)

  app.get('/api/v1/auth/state', async request => {
    const [needed, signedIn, finished, oidcOnly] = await Promise.all([
      bootstrapRequired(pool),
      currentSession(pool, readCookie(request, sessionCookie)),
      setupFinished(pool),
      onlyOidc(),
    ])
    let account: Account | null = null
    if (signedIn) account = presentAccount(signedIn.id, signedIn.username, signedIn.role, signedIn.oidcLinked)
    return { bootstrapRequired: needed, setupOpen: account?.role === 'owner' && !finished, oidcAvailable: Boolean(options.oidc), oidcOnly, encrypted: options.origin !== null, account }
  })

  // Someone on the network can ask for a code but never sees it: it only goes to the server's log. A code that still
  // works is left alone, so asking again can't cut off whoever is using it.
  app.post('/api/v1/auth/bootstrap/code', { bodyLimit: 1024 }, async (request, reply) => {
    if (!limits.allow(`bootstrap-code:${request.ip}`, 5)) throw throttle()
    if (!(await bootstrapRequired(pool))) throw new V1Problem(409, 'OWNER_EXISTS', 'Conflict')
    if (options.announceSetupCode && (!setup || setup.expiresAt <= Date.now())) {
      const code = opaqueToken()
      setup = newSetupCode(code)
      options.announceSetupCode(code)
    }
    return reply.code(204).send()
  })

  // The guided first-time setup is over: the Owner published a first page, or chose to finish later.
  app.post('/api/v1/setup/finish', { bodyLimit: 1024 }, async (request, reply) => {
    const owner = await requireOwner(pool, request)
    await inV1Transaction(pool, async db => {
      if (await finishSetup(db)) await recordAudit(db, humanAudit(owner, request.id), 'setup.finish', [owner.id])
    })
    return reply.code(204).send()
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
        const token = await replaceSession(connection, owner.ownerId, hash, readCookie(request, sessionCookie))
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
    if (await onlyOidc()) throw new V1Problem(403, 'OIDC_REQUIRED', 'Forbidden')
    const key = normalizeUsername(data.username)
    if (!limits.allow(`login-client:${request.ip}`, 30) || !limits.allow(`login-account:${key}`, 8)) throw throttle()
    const release = limits.reserve()
    if (!release) throw throttle()
    try {
      const candidate = await loginCandidate(pool, key)
      const matches = await verifyPassword(data.password, candidate?.password_hash)
      if (!candidate?.enabled || !matches) throw new V1Problem(401, 'INVALID_CREDENTIALS', 'Unauthorized')
      const token = await inV1Transaction(pool, connection => replaceSession(
        connection, candidate.id, candidate.password_hash, readCookie(request, sessionCookie),
      ))
      if (!token) throw new V1Problem(401, 'INVALID_CREDENTIALS', 'Unauthorized')
      setCookie(reply, token)
      return presentAccount(candidate.id, candidate.username, candidate.role, candidate.oidcLinked)
    } finally { release() }
  })

  app.delete('/api/v1/auth/session', async (request, reply) => {
    const actor = await requireSession(pool, request)
    await revokeSession(pool, actor, actor.sessionId)
    recheckStudioAccess(null)
    return dropCookie(reply, sessionCookie).code(204).send()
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
        const redeemed = await redeemEditorInvitation(db, code, name, passwordHash, readCookie(request, sessionCookie))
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
      return dropCookie(reply, sessionCookie).code(204).send()
    } finally { release() }
  })

  app.delete('/api/v1/auth/sessions/:sessionId', async (request, reply) => {
    const actor = await requireSession(pool, request)
    const { sessionId } = validate(sessionParams, request.params)
    if (!await revokeSession(pool, actor, sessionId)) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
    recheckStudioAccess(null)
    if (actor.sessionId === sessionId) dropCookie(reply, sessionCookie)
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

  registerWidgetFormat(app, pool, options.serverVersion ?? 'dev')
  registerDisplayRoutes(app, pool, cursorKey, changes)
  registerDisplaySettingsRoutes(app, pool, changes)
  registerBackgroundRoutes(app, pool, cursorKey)
  if (photos) registerPhotoRoutes(app, pool, photos)
  registerPairingRoutes(app, pool, cursorKey, changes, options.serverVersion ?? 'dev')
  registerResourceRoutes(app, pool, cursorKey, changes, options.integrations?.observations, options.integrations?.use)
  registerWidgetRoutes(app, pool, cursorKey, changes)
  const { waitingBuilds } = registerExtensionRoutes(app, pool, changes, cursorKey, { serverVersion: options.serverVersion, ...options.extensions }, options.integrations)
  registerNotificationRoutes(app, pool, waitingBuilds)
  registerOwnerAudit(app, pool, cursorKey)
  registerStudioStream(app, pool, changes, options.integrations?.observations, options.integrations?.use)
  const integrations = options.integrations
  const socketCount = registerRuntimeRoutes(app, pool, changes, integrations?.observations, options.commands,
    integrations ? (...args) => integrations.picture(...args) : undefined, options.displayEvents,
    integrations ? (...args) => integrations.history(...args) : undefined,
    integrations ? (...args) => integrations.calendarRange(...args) : undefined,
    integrations ? (...args) => integrations.report(...args) : undefined)
  registerOwnerDiagnostics(app, pool, options.serverVersion ?? 'dev', socketCount, options.integrations?.rejectedReports,
    () => options.displayEvents?.rotating ?? 0)
  const build = { version: options.serverVersion ?? 'dev', commit: null, builtAt: null, ...options.serverBuild }
  registerAbout(app, pool, build, options.releaseCheck)
  registerLogDownload(app, pool, build, options.logs)
  registerOwnerOverview(app, pool, options.integrations?.observations)
  startOverviewSampler(app, pool, options.integrations?.observations, options.overviewSampleMs)
  if (options.integrations) registerIntegrationRoutes(app, pool, cursorKey, options.integrations, changes)

  registerOidcRoutes(app, {
    pool, provider: options.oidc, providerFetch: options.oidcFetch, onlyOidc, sessionCookie,
    returnToStudio: options.serveStudio,
    passwordLimits: limits,
    setSession: setCookie,
    clearSession: reply => { dropCookie(reply, sessionCookie) },
  })
}
