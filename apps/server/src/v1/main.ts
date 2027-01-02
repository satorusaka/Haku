import { join } from 'node:path'
import pg from 'pg'
import type { FastifyInstance } from 'fastify'
import { databaseConnection, secretValue, serverOptions } from '../config.ts'
import { acquireV1Database, V1DatabaseBusyError, V1StartupError, verifyV1Lock } from './database.ts'
import { createOpenedAddresses } from './address.ts'
import type { OpenedAddresses } from './address.ts'
import { checkV1Schema, checkV1ServingPrivileges, migrateV1Schema, readV1History, readV1Migrations, v1SchemaIsCurrent, v1UpdatePending } from './schema.ts'
import { catalogRepository, communityRepository } from './modules/extensions/github.ts'
import { gitHubClientId } from './modules/extensions/github-account.ts'
import { syncBundledExtensions } from './modules/extensions/bundled.ts'
import { markOutdatedExtensions } from './modules/extensions/outdated.ts'
import { createV1App } from './app.ts'
import { createDisplayEvents, resolveEventResource } from './modules/display-events/engine.ts'
import type { RaisedEvent } from '@haku/extension-host/events'
import { hashPassword, requireArgon2 } from './modules/identity/password.ts'
import { ownerLinked } from './modules/identity/oidc.ts'
import { recoverOwnerPassword, recoveryPasswordFromStdin } from './modules/identity/recovery.ts'
import { newSetupCode, setupLink } from './modules/identity/bootstrap.ts'
import { bootstrapRequired, opaqueToken } from './modules/identity/sessions.ts'
import { createIntegrationLifecycle } from './modules/integrations/lifecycle.ts'
import { loadRuntimeModuleRegistry } from '@haku/extension-host/registry'
import { createRuntimeCommands } from './modules/runtime/commands.ts'
import { createReleaseCheck } from './modules/operations/releases.ts'
import { pruneExpiredAudit } from './modules/operations/audit.ts'
import { pruneUnusedImages } from './modules/backgrounds/images.ts'
import { createLogs, logLevel } from './logs.ts'
import { provisionV1Database } from './provision.ts'
import { invalidateV1RestoredAccess } from './restore.ts'
import { createSecrets } from './secrets.ts'
import { backUpBeforeUpdate, dumpDatabase, pruneUpdateBackups } from './update-backup.ts'
import { seedBuiltins } from './modules/widgets/builtins.ts'

export async function runV1(command: 'setup-v1' | 'migrate-v1' | 'serve-v1' | 'recover-owner-v1' | 'invalidate-restored-access-v1', env: NodeJS.ProcessEnv) {
  if (command === 'setup-v1') {
    const directory = env.HAKU_SECRETS_DIR
    if (!directory) throw new V1StartupError('Set HAKU_SECRETS_DIR to the folder for the Haku secrets.')
    const created = await createSecrets(directory)
    console.info(created.length
      ? 'Created in the secrets folder: ' + created.join(', ') + '. Keep a copy of encryption/key away from this server. A backup is of little use without it.'
      : 'The secrets folder is complete.')
    return
  }
  const history = await readV1History()
  const connection = databaseConnection(env)
  if (command === 'invalidate-restored-access-v1') {
    const lock = await acquireV1Database(connection, 'migrate', () => undefined)
    try {
      await checkV1Schema(lock.client, history)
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
      await checkV1Schema(lock.client, history)
      await checkV1ServingPrivileges(lock.client)
      await recoverOwnerPassword(lock.client, await hashPassword(password))
      console.info('Haku v1 Owner password reset. All Owner sessions are revoked.')
    } finally {
      await lock.close()
    }
    return
  }
  if (command === 'migrate-v1') {
    const servingRole = env.HAKU_SERVING_ROLE
    if (!servingRole) throw new V1StartupError('Set HAKU_SERVING_ROLE to the Haku v1 serving login.')
    const admin = { user: env.HAKU_DB_ADMIN_USER, password: secretValue(env, 'HAKU_DB_ADMIN_PASSWORD') }
    if (admin.user && admin.password) {
      const password = secretValue(env, 'HAKU_SERVING_PASSWORD')
      if (!password || typeof connection === 'string') throw new V1StartupError('Set HAKU_SERVING_PASSWORD_FILE and the HAKU_DB_* settings to create the Haku database logins.')
      if (await provisionV1Database(connection, { user: admin.user, password: admin.password }, { user: servingRole, password })) {
        console.info('Haku v1 database logins created.')
      }
    }
    const lock = await acquireV1Database(connection, 'migrate', () => undefined).catch(async error => {
      // `docker compose up` runs this job again beside a Haku that is already serving, which is fine with nothing to do.
      if (error instanceof V1DatabaseBusyError && await v1SchemaIsCurrent(connection, history)) return
      throw error
    })
    if (!lock) {
      console.info('The Haku v1 database is up to date.')
      return
    }
    const backups = env.HAKU_BACKUPS_DIR
    try {
      const pending = await v1UpdatePending(lock.client, history)
      if (pending && backups) {
        console.info('Backing up the database before updating it.')
        console.info('Saved backups/' + await backUpBeforeUpdate(backups, file => dumpDatabase(lock.client, file)))
      } else if (pending) {
        console.warn('Updating the database without a backup. Automatic backups need the compose.yaml of Haku 0.4 or newer.')
      }
      await migrateV1Schema(lock.client, await readV1Migrations(), servingRole)
      console.info('Haku v1 database migrations applied.')
      if (pending && backups) {
        await pruneUpdateBackups(backups).catch((error: Error) => console.warn('Couldn’t remove old automatic backups. ' + error.message))
      }
    } finally {
      await lock.close()
    }
    return
  }

  const { host, port, origin, openAt, secret, trustedProxies, oidc, oidcOnly } = serverOptions(env)
  const openedAddresses = createOpenedAddresses(String(port))
  if (!secret) throw new V1StartupError('Configure an encryption key before serving Haku v1.')
  const serverVersion = env.HAKU_BUILD_VERSION ?? 'dev'
  if (!/^[a-z0-9][a-z0-9.+-]{0,63}$/i.test(serverVersion)) throw new V1StartupError('Invalid Haku build version.')
  // Optional: compose files and scripts may pass them empty.
  const commit = env.HAKU_BUILD_COMMIT?.trim() || null
  if (commit && !/^[0-9a-f]{7,40}$/.test(commit)) throw new V1StartupError('Invalid Haku build commit.')
  const builtAt = env.HAKU_BUILD_DATE?.trim() || null
  if (builtAt && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(builtAt)) throw new V1StartupError('Invalid Haku build date.')
  requireArgon2()
  const logs = createLogs({
    level: logLevel(env.HAKU_LOG_LEVEL),
    directory: env.HAKU_CACHE_DIR ? join(env.HAKU_CACHE_DIR, 'logs') : undefined,
    secrets: [secret.toString('base64'), oidc?.clientSecret, typeof connection === 'string' ? URL.parse(connection)?.password : String(connection.password)],
  })
  const { log } = logs
  const crashed = (error: unknown) => log.fatal({ err: error }, 'Haku stopped because of an error')
  process.on('uncaughtExceptionMonitor', crashed)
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
    log.error('Haku v1 database ownership connection closed')
    stop(true)
  }).catch((error: unknown) => {
    crashed(error)
    throw error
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
      process.off('uncaughtExceptionMonitor', crashed)
      log.info('Haku stopped')
      logs.close()
    })
    void closing.catch(() => { process.exitCode = 1 })
  }

  function shutdown() { stop(false) }

  async function probe() {
    try {
      await verifyV1Lock(lock.client)
      await checkV1Schema(lock.client, history)
      if (pool && ready && performance.now() >= maintenanceAt) {
        maintenanceAt = performance.now() + 60000
        void pool.query('SELECT haku_v1.prune_history()').catch((error: unknown) => log.warn({ err: error }, 'Haku v1 could not prune expired history'))
        void pruneExpiredAudit(pool).catch((error: unknown) => log.warn({ err: error }, 'Haku v1 could not prune expired audit records'))
        void pruneUnusedImages(pool).catch((error: unknown) => log.warn({ err: error }, 'Haku v1 could not remove unused background images'))
      }
      if (ready) timer = setTimeout(() => void probe(), 1000)
    } catch (error) {
      if (ready) log.error({ err: error }, 'Haku v1 database ownership or schema check failed')
      stop(true)
    }
  }

  process.once('SIGINT', shutdown)
  process.once('SIGTERM', shutdown)
  try {
    await checkV1Schema(lock.client, history)
    await checkV1ServingPrivileges(lock.client)
    const code = await bootstrapRequired(lock.client) ? opaqueToken() : undefined
    const announceSetupCode = (value: string) =>
      console.info(`One-time Haku v1 owner setup code (valid 10 minutes)\n${value}\nOr open ${setupLink(origin ?? `http://${openAt}`, value)}`
        + (origin || !openAt.startsWith('localhost:') ? '' : '\nOn another device, put this server’s address in place of localhost.'))
    if (!lock.isHeld() || closing) throw new V1StartupError('Haku v1 cannot serve without database ownership.')
    const config = typeof connection === 'string' ? { connectionString: connection } : connection
    pool = new pg.Pool({ ...config, max: 8, connectionTimeoutMillis: 5000, statement_timeout: 4000 })
    pool.on('error', error => log.warn({ err: error }, 'An idle Haku v1 database connection closed'))
    await seedBuiltins(pool)
    await syncBundledExtensions(pool, (id, error) => log.warn({ err: error, extension: id }, 'Haku could not update an extension that comes with it, so its earlier version keeps running'))
    await markOutdatedExtensions(pool)
    // Modules' ctx.events go to the display events engine, which starts once the integrations' reports exist.
    const runtimeEvents = (integrationId: string) => ({
      raise: (event: RaisedEvent) => displayEvents ? displayEvents.sink(integrationId).raise(event) : 'Displays aren’t ready for events yet.',
      resolve: (id: string) => displayEvents?.sink(integrationId).resolve(id),
    })
    const releaseCheck = createReleaseCheck(serverVersion)
    const hakuStatus = { releases: { version: serverVersion, check: releaseCheck, checkedAt: releaseCheck.checkedAt } }
    integrations = createIntegrationLifecycle(pool, secret, { runtimeEvents, hakuStatus, log, ...runtimeOptions(env, connection, origin, openedAddresses) },
      error => log.warn({ err: error }, 'An integration worker could not update its state'))
    displayEvents = createDisplayEvents(pool, integrations.observations, {
      reportFailure: error => log.warn({ err: error }, 'Display events could not read the displays they move'),
      resolveKey: (integrationId, key, capability) => resolveEventResource(pool!, integrationId, key, capability),
    })
    integrations.use.events(displayEvents.resources)
    commands = createRuntimeCommands(pool, integrations, error => log.warn({ err: error }, 'A display command worker could not update its state'),
      (displayId, revisionId) => displayEvents?.covers(displayId, revisionId) ?? [])
    const catalogSetting = (name: string, read: (setting?: string) => string | undefined) => {
      try { return read(env[name]) }
      catch { throw new V1StartupError(`${name} must be a public GitHub repository URL, or off.`) }
    }
    const officialRepository = catalogSetting('HAKU_EXTENSION_CATALOG', catalogRepository)
    const community = catalogSetting('HAKU_COMMUNITY_CATALOG', communityRepository)
    app = createV1App(() => ready, log, {
      logs,
      pool, origin, openedAddresses, cursorKey: secret, trustedProxies, oidc, oidcOnly, integrations, commands, displayEvents, serverVersion, releaseCheck, serverBuild: { commit, builtAt }, extensions: {
        officialRepository, communityRepository: community, githubClientId: gitHubClientId(env.HAKU_GITHUB_CLIENT_ID),
        // Checks and notifies regardless; HAKU_EXTENSION_AUTO_UPDATES=off stops Haku applying updates on its own.
        updates: { intervalMs: 60_000, autoApply: env.HAKU_EXTENSION_AUTO_UPDATES?.trim().toLowerCase() !== 'off' },
      },
      serveDisplay: env.HAKU_REFERENCE_V1 === '1', serveStudio: env.HAKU_REFERENCE_V1 === '1',
      photos: { directory: env.HAKU_CACHE_DIR ? join(env.HAKU_CACHE_DIR, 'photos') : undefined },
      setup: code ? newSetupCode(code) : undefined, announceSetupCode,
    })
    await app.listen({ host, port })
    await integrations.start()
    await commands.start()
    displayEvents.start()
    if (!lock.isHeld() || closing) throw new V1StartupError('Haku v1 lost ownership during startup.')
    ready = true
    log.info({ version: serverVersion, commit: commit?.slice(0, 7) }, 'Haku started')
    if (!origin) console.info('Haku runs over plain HTTP, on your home network only. Don’t forward its port to the internet. To use HTTPS, set HAKU_ORIGIN.')
    if (oidcOnly && !await ownerLinked(pool)) log.warn('HAKU_OIDC_ONLY waits until the Owner links OpenID Connect in Account settings; passwords work until then')
    if (code) announceSetupCode(code)
    timer = setTimeout(() => void probe(), 1000)
  } catch (error) {
    crashed(error)
    stop(true)
    await closing
    throw error
  }
}

/**
 * Runtime modules (ADR-041). Installed extensions ship them in a release; a development registry named by
 * HAKU_EXTENSION_RUNTIME_DEV can add more by name. HAKU_EXTENSION_RUNTIME=off turns them all off.
 */
function runtimeOptions(env: NodeJS.ProcessEnv, connection: ReturnType<typeof databaseConnection>, origin: string | null, opened: OpenedAddresses) {
  if (env.HAKU_EXTENSION_RUNTIME === 'off') return { runtimeDisabled: true }
  const path = env.HAKU_EXTENSION_RUNTIME_DEV
  let runtimeModules
  if (path) {
    try { runtimeModules = loadRuntimeModuleRegistry(path) }
    catch (error) { throw new V1StartupError(error instanceof Error ? error.message : 'HAKU_EXTENSION_RUNTIME_DEV is invalid.') }
  }
  // A module may never use Haku's own database or server as a local device. Other services on the same machine are fine.
  const database = typeof connection === 'string' ? URL.parse(connection) : { hostname: connection.host, port: connection.port }
  const at = origin ? new URL(origin) : undefined
  const reserved = [[database?.hostname, database?.port || 5432], [at?.hostname, at?.port || 443], [at?.hostname, env.HAKU_PORT || 3000]]
  const fixed = new Set(reserved.flatMap(([host, port]) => host ? [`${String(host).replace(/^\[|\]$/g, '')}:${port}`] : []))
  // In home network mode Haku learns its own addresses as people open it.
  return { runtimeModules, runtimeReservedHosts: { has: (host: string) => fixed.has(host) || opened.has(host) } }
}
