import { databaseConnection, serverOptions } from '../config.ts'
import { acquireV1Database, V1StartupError, verifyV1Lock } from './database.ts'
import { checkV1Schema, checkV1ServingPrivileges, migrateV1Schema, readV1Migrations } from './schema.ts'
import { createV1App } from './app.ts'

export async function runV1(command: 'migrate-v1' | 'serve-v1', env: NodeJS.ProcessEnv) {
  const migrations = await readV1Migrations()
  const connection = databaseConnection(env)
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

  const { host, port } = serverOptions(env, true)
  let ready = false
  let timer: NodeJS.Timeout | undefined
  let closing: Promise<void> | undefined
  const app = createV1App(() => ready)
  const lock = await acquireV1Database(connection, 'serve', () => {
    app.log.error('Haku v1 database ownership connection closed')
    stop(true)
  })

  function stop(failed: boolean) {
    ready = false
    if (timer) clearTimeout(timer)
    if (failed) process.exitCode = 1
    if (closing) return
    const deadline = setTimeout(() => process.exit(failed ? 1 : 0), 5000)
    closing = app.close().finally(() => lock.close()).finally(() => {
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
      if (ready) timer = setTimeout(() => void probe(), 1000)
    } catch {
      if (ready) app.log.error('Haku v1 database ownership or schema check failed')
      stop(true)
    }
  }

  process.once('SIGINT', shutdown)
  process.once('SIGTERM', shutdown)
  try {
    await checkV1Schema(lock.client, migrations)
    await checkV1ServingPrivileges(lock.client)
    if (!lock.isHeld() || closing) throw new V1StartupError('Haku v1 cannot serve without database ownership.')
    await app.listen({ host, port })
    if (!lock.isHeld() || closing) throw new V1StartupError('Haku v1 lost ownership during startup.')
    ready = true
    timer = setTimeout(() => void probe(), 1000)
  } catch (error) {
    stop(true)
    await closing
    throw error
  }
}
