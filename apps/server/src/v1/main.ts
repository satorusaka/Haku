import pg from 'pg'
import type { FastifyInstance } from 'fastify'
import { databaseConnection, serverOptions } from '../config.ts'
import { acquireV1Database, V1StartupError, verifyV1Lock } from './database.ts'
import { checkV1Schema, checkV1ServingPrivileges, migrateV1Schema, readV1Migrations } from './schema.ts'
import { parseRepositoryUrl } from './modules/extensions/github.ts'
import { createV1App } from './app.ts'
import { createDisplayEvents, resolveEventResource } from './modules/display-events/engine.ts'
import type { RaisedEvent } from './modules/integrations/runtime/events.ts'
import { hashPassword, requireArgon2 } from './modules/identity/password.ts'
import { recoverOwnerPassword, recoveryPasswordFromStdin } from './modules/identity/recovery.ts'
import { bootstrapRequired, digestToken, opaqueToken } from './modules/identity/sessions.ts'
import { createIntegrationLifecycle } from './modules/integrations/lifecycle.ts'
import { loadRuntimeModuleRegistry } from './modules/integrations/runtime/registry.ts'
import { createRuntimeCommands } from './modules/runtime/commands.ts'
import { pruneExpiredAudit } from './modules/operations/audit.ts'
import { pruneUnusedImages } from './modules/backgrounds/images.ts'
import { invalidateV1RestoredAccess } from './restore.ts'
import { widgetFormatFrom } from './modules/widgets/format.ts'
import type { WidgetFormat } from './modules/widgets/format.ts'
import { seedV3Builtins } from './modules/widgets/v3-builtins.ts'
import { createV3Measure, startV3Worker } from './modules/widgets/v3-measurement.ts'

export async function runV1(command: 'migrate-v1' | 'serve-v1' | 'recover-owner-v1' | 'invalidate-restored-access-v1', env: NodeJS.ProcessEnv) {
  const migrations = await readV1Migrations()
  const connection = databaseConnection(env)
  if (command === 'invalidate-restored-access-v1') {
    const lock = await acquireV1Database(connection, 'migrate', () => undefined)
    try {
      await checkV1Schema(lock.client, migrations)
      await invalidateV1RestoredAccess(lock.client)
      console.info('Restored Haku v1 access invalidated. Re-pair displays, replace integration credentials, and review rules and controls.')
    } finally {
      await lock.close()
    }
    return
  }
  if (command === 'recover-owner-v1') {
    requireArgon2()
    const password = await recoveryPasswordFromStdin(process.stdin)
    const lock = await acquireV1Database(connection, 'migrate', () => undefined)
    try {
      await checkV1Schema(lock.client, migrations)
      await checkV1ServingPrivileges(lock.client)
      await recoverOwnerPassword(lock.client, await hashPassword(password))
      console.info('Haku v1 Owner password reset. All Owner sessions are revoked.')
    } finally {
      await lock.close()
    }
    return
  }
  if (command === 'migrate-v1') {
    const servingRole = env.HAKU_V1_SERVING_ROLE
    if (!servingRole) throw new V1StartupError('Set HAKU_V1_SERVING_ROLE to the Haku v1 serving login.')
    const lock = await acquireV1Database(connection, 'migrate', () => undefined)
    try {
      await migrateV1Schema(lock.client, migrations, servingRole)
      console.info('Haku v1 database migrations applied.')
    } finally {
      await lock.close()
    }
    return
  }

  const { host, port, origin, secret, trustedProxies, oidc } = serverOptions(env, true)
  if (!secret) throw new V1StartupError('Configure an encryption key before serving Haku v1.')
  const serverVersion = env.HAKU_BUILD_VERSION ?? 'dev'
  if (!/^[a-z0-9][a-z0-9.+-]{0,63}$/i.test(serverVersion)) throw new V1StartupError('Invalid Haku build version.')
  requireArgon2()
  let widgetFormat: WidgetFormat
  try { widgetFormat = widgetFormatFrom(env) } catch (error) { throw new V1StartupError((error as Error).message) }
  // A format 3 server measures every published widget in a server-side Chromium (HAK-295).
  const startWorker = () => startV3Worker(env.HAKU_V3_BROWSER || undefined)
  const widgets = widgetFormat === 3 ? { format: 3 as const, measure: createV3Measure(startWorker) } : { format: 2 as const }
  let ready = false
  let maintenanceAt = 0
  let timer: NodeJS.Timeout | undefined
  let closing: Promise<void> | undefined
  let app: FastifyInstance | undefined
  let pool: pg.Pool | undefined
  let integrations: ReturnType<typeof createIntegrationLifecycle> | undefined
  let commands: ReturnType<typeof createRuntimeCommands> | undefined
  let displayEvents: ReturnType<typeof createDisplayEvents> | undefined
  const lock = await acquireV1Database(connection, 'serve', () => {
    app?.log.error('Haku v1 database ownership connection closed')
    stop(true)
  })

  function stop(failed: boolean) {
    ready = false
    if (timer) clearTimeout(timer)
    if (failed) process.exitCode = 1
    if (closing) return
    const deadline = setTimeout(() => process.exit(failed ? 1 : 0), 5000)
    closing = Promise.allSettled([commands?.close(), displayEvents?.close(), app?.close(), integrations?.close()]).then(async results => {
      try { await pool?.end() } finally { await lock.close() }
      if (results.some(result => result.status === 'rejected')) throw new Error('Haku v1 shutdown failed.')
    }).finally(() => {
      clearTimeout(deadline)
      process.off('SIGINT', shutdown)
      process.off('SIGTERM', shutdown)
    })
    void closing.catch(() => { process.exitCode = 1 })
  }

  function shutdown() { stop(false) }

  async function probe() {
    try {
      await verifyV1Lock(lock.client)
      await checkV1Schema(lock.client, migrations)
      if (pool && ready && performance.now() >= maintenanceAt) {
        maintenanceAt = performance.now() + 60000
        void pool.query('SELECT haku_v1.prune_history()').catch(() => app?.log.warn('Haku v1 could not prune expired history'))
        void pruneExpiredAudit(pool).catch(() => app?.log.warn('Haku v1 could not prune expired audit records'))
        void pruneUnusedImages(pool).catch(() => app?.log.warn('Haku v1 could not remove unused background images'))
      }
      if (ready) timer = setTimeout(() => void probe(), 1000)
    } catch {
      if (ready) app?.log.error('Haku v1 database ownership or schema check failed')
      stop(true)
    }
  }

  process.once('SIGINT', shutdown)
  process.once('SIGTERM', shutdown)
  try {
    await checkV1Schema(lock.client, migrations)
    await checkV1ServingPrivileges(lock.client)
    if (widgetFormat === 3) {
      // Fail at startup, not at the first publish, when the measurement browser can't run.
      try { await (await startWorker()).close() }
      catch { throw new V1StartupError('Widget format 3 needs a Chromium for trusted measurement. Check HAKU_V3_BROWSER.') }
    }
    const code = await bootstrapRequired(lock.client) ? opaqueToken() : undefined
    if (!lock.isHeld() || closing) throw new V1StartupError('Haku v1 cannot serve without database ownership.')
    const config = typeof connection === 'string' ? { connectionString: connection } : connection
    pool = new pg.Pool({ ...config, max: 8, connectionTimeoutMillis: 5000, statement_timeout: 4000 })
    pool.on('error', () => app?.log.warn('An idle Haku v1 database connection closed'))
    if (widgetFormat === 3) await seedV3Builtins(pool)
    const privateDockerHosts = new Set(env.HAKU_V1_PRIVATE_ADAPTER_HOSTS?.split(',').map(name => name.trim().toLowerCase()).filter(Boolean))
    // Modules' ctx.events go to the display events engine, which starts once the integrations' reports exist.
    const runtimeEvents = (integrationId: string) => ({
      raise: (event: RaisedEvent) => displayEvents ? displayEvents.sink(integrationId).raise(event) : 'Displays aren’t ready for events yet.',
      resolve: (id: string) => displayEvents?.sink(integrationId).resolve(id),
    })
    integrations = createIntegrationLifecycle(pool, secret, { privateDockerHosts, runtimeEvents, ...runtimeOptions(env, connection, origin) },
      () => app?.log.warn('An integration worker could not update its state'))
    displayEvents = createDisplayEvents(pool, integrations.observations, {
      reportFailure: () => app?.log.warn('Display events could not read the displays they move'),
      resolveKey: (integrationId, key, capability) => resolveEventResource(pool!, integrationId, key, capability),
    })
    commands = createRuntimeCommands(pool, integrations, () => app?.log.warn('A display command worker could not update its state'),
      (displayId, revisionId) => displayEvents?.covers(displayId, revisionId) ?? [])
    const catalogUrl = env.HAKU_V1_EXTENSION_CATALOG
    let curatedRepository: string | undefined
    try { curatedRepository = catalogUrl ? parseRepositoryUrl(catalogUrl) : undefined }
    catch { throw new V1StartupError('HAKU_V1_EXTENSION_CATALOG must be a public GitHub repository URL.') }
    app = createV1App(() => ready, true, {
      pool, origin, cursorKey: secret, trustedProxies, oidc, integrations, commands, displayEvents, serverVersion, extensions: { curatedRepository }, widgets,
      serveDisplay: env.HAKU_REFERENCE_V1 === '1', serveStudio: env.HAKU_REFERENCE_V1 === '1',
      setup: code ? { digest: digestToken(code), expiresAt: Date.now() + 600000 } : undefined,
    })
    await app.listen({ host, port })
    await integrations.start()
    await commands.start()
    displayEvents.start()
    if (!lock.isHeld() || closing) throw new V1StartupError('Haku v1 lost ownership during startup.')
    ready = true
    if (code) console.info('One-time Haku v1 owner setup code (valid 10 minutes)\n' + code)
    timer = setTimeout(() => void probe(), 1000)
  } catch (error) {
    stop(true)
    await closing
    throw error
  }
}

/**
 * Runtime modules (ADR-041). Installed extensions ship them in a release; a development registry named by
 * HAKU_V1_EXTENSION_RUNTIME_DEV can add more by name. HAKU_V1_EXTENSION_RUNTIME=off turns them all off.
 */
function runtimeOptions(env: NodeJS.ProcessEnv, connection: ReturnType<typeof databaseConnection>, origin: string) {
  if (env.HAKU_V1_EXTENSION_RUNTIME === 'off') return { runtimeDisabled: true }
  const path = env.HAKU_V1_EXTENSION_RUNTIME_DEV
  let runtimeModules
  if (path) {
    try { runtimeModules = loadRuntimeModuleRegistry(path) }
    catch (error) { throw new V1StartupError(error instanceof Error ? error.message : 'HAKU_V1_EXTENSION_RUNTIME_DEV is invalid.') }
  }
  // A module may never use Haku's own database or server as a local device.
  const databaseHost = typeof connection === 'string' ? URL.parse(connection)?.hostname : connection.host
  const runtimeReservedHosts = new Set([databaseHost, new URL(origin).hostname].filter((name): name is string => Boolean(name)))
  return { runtimeModules, runtimeReservedHosts }
}
