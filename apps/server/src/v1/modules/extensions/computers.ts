import { randomUUID } from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Pool, PoolClient } from 'pg'
import { z } from 'zod'
import {
  v1ExtensionComputerCodeSchema, v1ExtensionComputerInstallSchema, v1ExtensionComputerRequestSchema,
  type V1ExtensionComputer, type V1ExtensionComputerBuild, type V1ExtensionComputerStatus, type V1RuntimeWidening,
} from '@haku/contracts'
import { extensionFileMaxBytes } from '@haku/extension-host/extension-file'
import { inV1Transaction } from '../../database.ts'
import { validate } from '../../http.ts'
import { V1Problem } from '../../problem.ts'
import { insertWithFreshCode } from '../displays/display-requests.ts'
import { requireOwner } from '../identity/http.ts'
import { createAuthLimits } from '../identity/limits.ts'
import { digestToken, isOpaqueToken, opaqueToken } from '../identity/sessions.ts'
import type { createIntegrationLifecycle } from '../integrations/lifecycle.ts'
import { auditedChange, humanAudit, recordAudit, systemAudit } from '../operations/audit.ts'
import type { AuditActor } from '../operations/audit.ts'
import { noticeStudio } from '../studio/changes.ts'
import type { ExtensionRelease } from './icons.ts'
import { listInstalledExtensions, lockExtensions, runsTestBuild } from './store.ts'
import type { installTestBuild } from './store.ts'

// `haku dev --server` (HAK-619, doc 01 in P-HAK-11). A computer asks to send builds of one extension and shows a short
// code; the Owner enters it in Studio. From then on its token installs that extension's test builds and reads how it
// runs, and nothing else. A build that needs access the Owner hasn't allowed waits here, in memory, until they do.

/** At most this many computers wait for the Owner at once, whoever asks: a request needs no sign-in. */
export const maximumWaitingComputers = 20
const maximumComputers = 32
const codeMinutes = 10
const unusedDays = 30
/** `haku dev` asks about once a second; a session ends when it hasn't for this long. */
const sessionMs = 15_000

type Computer = {
  id: string; code: string | null; codeExpiresAt: Date | null; name: string; os: string; address: string
  packageKey: string; title: string; repository: string; createdAt: Date; approvedAt: Date | null; lastUsedAt: Date | null
}
const columns = `id, code, code_expires_at AS "codeExpiresAt", name, os, address, package_key AS "packageKey", title, repository,
  created_at AS "createdAt", approved_at AS "approvedAt", last_used_at AS "lastUsedAt"`
const current = `(approved_at IS NULL AND code_expires_at > statement_timestamp()
  OR last_used_at > statement_timestamp() - interval '${unusedDays} days')`

type Installed = Awaited<ReturnType<typeof listInstalledExtensions>>[number]
type TestBuild = { staged: ExtensionRelease; installed: Installed | undefined; widening: V1RuntimeWidening[] }
type Activation = Awaited<ReturnType<typeof installTestBuild>>
type Waiting = {
  staged: ExtensionRelease; file: string; receivedAt: string; first: boolean; access: string[]
  /** When it began to ask for this: later saves that ask for the same aren't news. */
  since: string
}
/** What Studio's tray says about a build that waits. */
export type WaitingBuild = { computerId: string; computer: string; extension: { id: string; title: string; repository: string }; first: boolean; since: string }

const computerParams = z.strictObject({ computerId: z.uuid().toLowerCase() })
const notFound = () => new V1Problem(404, 'NOT_FOUND', 'Not Found')
const refused = () => new V1Problem(401, 'COMPUTER_NOT_CONNECTED', 'Unauthorized')
const owned = (computer: Computer) => ({ id: computer.packageKey, title: computer.title, repository: computer.repository })
const presentWaiting = ({ staged, receivedAt, first, access }: Waiting) => ({ version: staged.manifest.version, receivedAt, first, access })
const presentComputer = (computer: Computer) => ({
  id: computer.id, name: computer.name, os: computer.os, address: computer.address, extension: owned(computer), createdAt: computer.createdAt.toISOString(),
})

export function registerExtensionComputers<Described, Switched>(app: FastifyInstance, base: string, options: {
  pool: Pool
  integrations?: Pick<ReturnType<typeof createIntegrationLifecycle>, 'runtimeStatus' | 'runtimeStop'>
  developerMode: () => Promise<boolean>
  read: (file: unknown) => Promise<TestBuild>
  /** What the Owner must allow before it runs in place of what is installed. */
  widening: (staged: ExtensionRelease, installed?: Installed) => Promise<V1RuntimeWidening[]>
  /** What the Owner sees before installing it; refuses a build that can't be installed. */
  describe: (build: TestBuild) => Promise<Described>
  activate: (db: PoolClient, staged: ExtensionRelease, file: string, by: { owner?: AuditActor; computer?: string }) => Promise<Activation>
  /** Tells displays and connections about a switch, and answers with it. */
  switched: (result: Activation) => Switched
}) {
  const { pool } = options
  const limits = createAuthLimits()
  const sessions = new Map<string, { seenAt: number; packageKey: string }>()
  const waiting = new Map<string, Waiting>()
  const computers = new WeakMap<FastifyRequest, Computer>()
  const changed = (db: PoolClient | null) => noticeStudio(db, { topic: 'extensions', ids: [], audience: 'owner' }, { topic: 'notifications', ids: [], audience: 'owner' })

  async function requireDeveloperMode() {
    if (!await options.developerMode()) throw new V1Problem(409, 'DEVELOPER_MODE_OFF', 'Conflict')
  }

  async function computerOf(request: FastifyRequest) {
    const token = request.headers.authorization?.match(/^Bearer (\S+)$/)?.[1]
    if (!isOpaqueToken(token)) throw refused()
    const { rows: [computer] } = await pool.query<Computer>(`
      SELECT ${columns} FROM haku_v1.extension_computers WHERE token_digest = $1 AND ${current}
    `, [digestToken(token)])
    if (!computer) throw refused()
    return computer
  }

  async function requireComputer(request: FastifyRequest) {
    const computer = await computerOf(request)
    if (!computer.approvedAt) throw refused()
    await requireDeveloperMode()
    return computer
  }

  async function targets(id: string, packageKey: string) {
    const { rows: [extension] } = await pool.query<{ id: string }>('SELECT id FROM haku_v1.extensions WHERE package_key = $1 AND active_version IS NOT NULL', [packageKey])
    return extension ? [id, extension.id] : [id]
  }

  /** Activity has a line for the start and the end of a live session, however many builds come between. */
  async function touch(computer: Computer) {
    const session = sessions.get(computer.id)
    if (session) {
      session.seenAt = Date.now()
      return
    }
    sessions.set(computer.id, { seenAt: Date.now(), packageKey: computer.packageKey })
    try {
      await auditedChange(pool, systemAudit(), 'extension.live.start', await targets(computer.id, computer.packageKey), async db => {
        await db.query('UPDATE haku_v1.extension_computers SET last_used_at = statement_timestamp() WHERE id = $1', [computer.id])
        changed(db)
      })
    } catch (error) {
      sessions.delete(computer.id)
      throw error
    }
  }

  async function end(id: string) {
    const session = sessions.get(id)
    if (!session || !sessions.delete(id)) return
    await auditedChange(pool, systemAudit(), 'extension.live.end', await targets(id, session.packageKey), async db => {
      await db.query('UPDATE haku_v1.extension_computers SET last_used_at = statement_timestamp() WHERE id = $1', [id])
      changed(db)
    })
  }

  /** Developer mode went off: nothing more is taken, and what waited is dropped. Installed builds keep running. */
  async function stop() {
    waiting.clear()
    for (const id of [...sessions.keys()]) await end(id)
  }

  const timer = setInterval(() => {
    for (const [id, { seenAt }] of sessions) {
      if (Date.now() - seenAt > sessionMs) end(id).catch((error: unknown) => app.log.warn({ err: error }, 'Haku v1 could not record the end of a live session'))
    }
  }, 5000)
  timer.unref()
  app.addHook('onClose', () => clearInterval(timer))

  // The computer's side. ------------------------------------------------------------------------------------------

  app.post(base, { bodyLimit: 4096 }, async (request, reply) => {
    const input = validate(v1ExtensionComputerRequestSchema, request.body)
    if (!limits.allow(`computer:${request.ip}`, 10)) throw new V1Problem(429, 'TRY_LATER', 'Too Many Requests', 60)
    await requireDeveloperMode()
    const token = opaqueToken()
    const created = await inV1Transaction(pool, async db => {
      // One at a time, so the cap holds.
      await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['haku_v1.extension_computers'])
      await db.query(`DELETE FROM haku_v1.extension_computers WHERE NOT ${current}`)
      const { rows: [{ count }] } = await db.query<{ count: number }>('SELECT count(*)::integer AS count FROM haku_v1.extension_computers WHERE approved_at IS NULL')
      if (count >= maximumWaitingComputers) throw new V1Problem(429, 'TRY_LATER', 'Too Many Requests', 60)
      return insertWithFreshCode(db, async code => (await db.query<{ code: string; codeExpiresAt: Date }>(`
        INSERT INTO haku_v1.extension_computers (id, token_digest, code, code_expires_at, name, os, address, package_key, title, repository)
        VALUES ($1, $2, $3, statement_timestamp() + interval '${codeMinutes} minutes', $4, $5, $6, $7, $8, $9)
        RETURNING code, code_expires_at AS "codeExpiresAt"
      `, [randomUUID(), digestToken(token), code, input.name, input.os, request.ip.slice(0, 64), input.extension.id, input.extension.title, input.extension.repository])).rows[0]!)
    })
    return reply.code(201).send({ token, code: created.code, codeExpiresAt: created.codeExpiresAt.toISOString() })
  })

  app.get(base + '/current', async (request): Promise<V1ExtensionComputerStatus> => {
    const computer = await computerOf(request)
    await requireDeveloperMode()
    if (!computer.approvedAt) return { state: 'unapproved', codeExpiresAt: computer.codeExpiresAt!.toISOString() }
    await touch(computer)
    const { rows: connections } = await pool.query<{ id: string; name: string; status: string }>(`
      SELECT integration.id, integration.name, integration.status
      FROM haku_v1.integrations AS integration JOIN haku_v1.extensions AS extension ON extension.id = integration.extension_id
      WHERE extension.package_key = $1 AND integration.kind = 'extension' AND integration.retired_at IS NULL ORDER BY integration.name, integration.id LIMIT 16
    `, [computer.packageKey])
    const { rows: [active] } = await pool.query<{ digest: string }>(`
      SELECT release.manifest_digest AS digest FROM haku_v1.extensions AS extension
      JOIN haku_v1.extension_releases AS release ON release.extension_id = extension.id AND release.version = extension.active_version
      WHERE extension.package_key = $1 AND release.test_file IS NOT NULL
    `, [computer.packageKey])
    const held = waiting.get(computer.id)
    return {
      state: 'connected', running: active?.digest ?? null, waiting: held ? presentWaiting(held) : null,
      connections: await Promise.all(connections.map(async ({ id, name, status }) => {
        const stopped = options.integrations?.runtimeStop(id)
        const running = await options.integrations?.runtimeStatus(id)
        return {
          id, name, status, problem: stopped?.problem ?? null, startedAt: running?.startedAt ?? null,
          refusedRequests: running?.refusedBy ?? {}, logs: running?.logs.length ? running.logs : stopped?.logs ?? [],
        }
      })),
    }
  })

  app.post(base + '/current/stop', { bodyLimit: 1024 }, async (request, reply) => {
    await end((await computerOf(request)).id)
    return reply.code(204).send()
  })

  // Its own scope, so only this route takes a file, and only from a computer that may send one.
  app.register(async uploads => {
    uploads.addContentTypeParser('application/octet-stream', { parseAs: 'buffer', bodyLimit: extensionFileMaxBytes }, (_request, body, done) => done(null, body))
    uploads.addHook('onRequest', async request => { computers.set(request, await requireComputer(request)) })

    uploads.post(base + '/current/builds', { bodyLimit: extensionFileMaxBytes }, async (request, reply): Promise<V1ExtensionComputerBuild> => {
      const computer = computers.get(request)!
      await touch(computer)
      const build = await options.read(request.body)
      const { staged, installed, widening } = build
      const { id, repository, version } = staged.manifest
      // The Owner let it send this extension only.
      if (id !== computer.packageKey || repository !== computer.repository) throw new V1Problem(409, 'COMPUTER_EXTENSION_CHANGED', 'Conflict')
      const file = `${id}-${version}.haku`.slice(0, 120)
      const first = !installed || !runsTestBuild(installed)
      if (first || widening.length) {
        await options.describe(build)
        const access = widening.map(item => item.text)
        const receivedAt = new Date().toISOString()
        const before = waiting.get(computer.id)
        const same = before?.first === first && before.access.join('\n') === access.join('\n')
        const held = { staged, file, receivedAt, first, access, since: same ? before.since : receivedAt }
        waiting.set(computer.id, held)
        changed(null)
        reply.code(202)
        return { state: 'waiting', ...presentWaiting(held) }
      }
      const result = await inV1Transaction(pool, async db => {
        await lockExtensions(db)
        // What it may do was compared with the version installed then, and with this computer still let in.
        const { rowCount } = await db.query(`
          SELECT FROM haku_v1.extensions AS extension, haku_v1.extension_computers AS computer
          WHERE extension.id = $1 AND extension.active_version = $2 AND computer.id = $3
        `, [installed.id, installed.activeVersion, computer.id])
        if (!rowCount) throw new V1Problem(409, 'EXTENSION_VERSION_CHANGED', 'Conflict')
        return options.activate(db, staged, file, { computer: computer.name })
      })
      // This save is newer than one that still waits.
      if (waiting.delete(computer.id)) changed(null)
      options.switched(result)
      reply.code(201)
      return { state: 'installed', version, displays: result.affectedDisplayIds.length }
    })
  })

  // The Owner's side. ---------------------------------------------------------------------------------------------

  app.get(base, async request => {
    await requireOwner(pool, request)
    const { rows } = await pool.query<Computer>(`
      SELECT ${columns} FROM haku_v1.extension_computers WHERE approved_at IS NOT NULL AND ${current} ORDER BY name, title, id LIMIT ${maximumComputers}
    `)
    return { items: rows.map((computer): V1ExtensionComputer => {
      const held = waiting.get(computer.id)
      return { ...presentComputer(computer), lastUsedAt: computer.lastUsedAt!.toISOString(), live: sessions.has(computer.id), waiting: held ? presentWaiting(held) : null }
    }) }
  })

  const byCode = `code = $1 AND approved_at IS NULL AND ${current}`

  app.post(base + '/lookup', { bodyLimit: 1024 }, async request => {
    const owner = await requireOwner(pool, request)
    const { code } = validate(v1ExtensionComputerCodeSchema, request.body)
    if (!limits.allow(`code:${owner.id}`, 30)) throw new V1Problem(429, 'TRY_LATER', 'Too Many Requests', 60)
    const { rows: [computer] } = await pool.query<Computer>(`SELECT ${columns} FROM haku_v1.extension_computers WHERE ${byCode}`, [code])
    if (!computer) throw notFound()
    return presentComputer(computer)
  })

  app.post(base + '/approve', { bodyLimit: 1024 }, async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { code } = validate(v1ExtensionComputerCodeSchema, request.body)
    if (!limits.allow(`code:${owner.id}`, 30)) throw new V1Problem(429, 'TRY_LATER', 'Too Many Requests', 60)
    await requireDeveloperMode()
    const replaced = await inV1Transaction(pool, async db => {
      await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['haku_v1.extension_computers'])
      const { rows: [computer] } = await db.query<Computer>(`
        UPDATE haku_v1.extension_computers SET code = NULL, code_expires_at = NULL, approved_at = statement_timestamp(), last_used_at = statement_timestamp()
        WHERE ${byCode} RETURNING ${columns}
      `, [code])
      if (!computer) throw notFound()
      // The same computer asking again for the same extension takes its earlier place.
      const { rows } = await db.query<{ id: string }>(`
        DELETE FROM haku_v1.extension_computers WHERE approved_at IS NOT NULL AND id <> $1 AND name = $2 AND package_key = $3 RETURNING id
      `, [computer.id, computer.name, computer.packageKey])
      const { rows: [{ count }] } = await db.query<{ count: number }>('SELECT count(*)::integer AS count FROM haku_v1.extension_computers WHERE approved_at IS NOT NULL')
      if (count > maximumComputers) throw new V1Problem(409, 'TOO_MANY_COMPUTERS', 'Conflict')
      await recordAudit(db, humanAudit(owner, request.id), 'extension.computer.add', [computer.id])
      changed(db)
      return rows
    })
    for (const { id } of replaced) forget(id)
    return reply.code(204).send()
  })

  function forget(id: string) {
    sessions.delete(id)
    waiting.delete(id)
  }

  app.delete(base + '/:computerId', async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { computerId } = validate(computerParams, request.params)
    await auditedChange(pool, humanAudit(owner, request.id), 'extension.computer.remove', [computerId], async db => {
      const { rowCount } = await db.query('DELETE FROM haku_v1.extension_computers WHERE id = $1 AND approved_at IS NOT NULL', [computerId])
      if (!rowCount) throw notFound()
      changed(db)
    })
    forget(computerId)
    return reply.code(204).send()
  })

  /** The build that waits, compared with what is installed now. */
  async function heldBuild(computerId: string): Promise<{ held: Waiting; build: TestBuild }> {
    await requireDeveloperMode()
    const held = waiting.get(computerId)
    if (!held) throw notFound()
    const installed = (await listInstalledExtensions(pool)).find(item => item.packageKey === held.staged.manifest.id)
    return { held, build: { staged: held.staged, installed, widening: await options.widening(held.staged, installed) } }
  }

  app.get(base + '/:computerId/build', async request => {
    await requireOwner(pool, request)
    const { computerId } = validate(computerParams, request.params)
    return options.describe((await heldBuild(computerId)).build)
  })

  app.post(base + '/:computerId/build', { bodyLimit: 1024 }, async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { computerId } = validate(computerParams, request.params)
    const { manifestDigest } = validate(v1ExtensionComputerInstallSchema, request.body)
    const { held } = await heldBuild(computerId)
    if (held.staged.manifestDigest !== manifestDigest) throw new V1Problem(409, 'EXTENSION_RELEASE_CHANGED', 'Conflict')
    const result = await inV1Transaction(pool, async db => {
      const { rows: [computer] } = await db.query<{ name: string }>('SELECT name FROM haku_v1.extension_computers WHERE id = $1', [computerId])
      if (!computer) throw notFound()
      return options.activate(db, held.staged, held.file, { owner: humanAudit(owner, request.id), computer: computer.name })
    })
    // A newer save may have come while this one was installed.
    if (waiting.get(computerId) === held) waiting.delete(computerId)
    changed(null)
    return reply.code(201).send(options.switched(result))
  })

  /** Builds that wait for the Owner, for the notification tray. */
  async function waitingBuilds(): Promise<WaitingBuild[]> {
    if (!waiting.size) return []
    const { rows } = await pool.query<Computer>(`SELECT ${columns} FROM haku_v1.extension_computers WHERE id = ANY($1::uuid[]) AND ${current}`, [[...waiting.keys()]])
    return rows.flatMap(computer => {
      const held = waiting.get(computer.id)
      return held ? [{ computerId: computer.id, computer: computer.name, extension: owned(computer), first: held.first, since: held.since }] : []
    })
  }

  return { stop, waitingBuilds }
}
