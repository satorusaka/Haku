import { createApp } from './app.ts'
import { databaseConnection, serverOptions } from './config.ts'
import { checkMigrations, connectDatabase, invalidateRestoredAccess, migrate } from './db.ts'

import { runV1 } from './v1/main.ts'
import { V1StartupError } from './v1/database.ts'

const command = process.argv[2] ?? 'develop'
if (command === 'migrate-v1' || command === 'serve-v1' || command === 'recover-owner-v1' || command === 'invalidate-restored-access-v1') {
  try {
    await runV1(command, process.env)
  } catch (error) {
    const message = error instanceof V1StartupError ? error.message : 'Check the Haku v1 configuration and database access.'
    console.error(message)
    process.exitCode = 1
  }
} else {
  await runPreview(command)
}

async function runPreview(command: string) {
  if (!['develop', 'migrate', 'serve', 'invalidate-restored-access'].includes(command)) {
    throw new Error('Use develop, serve, migrate, invalidate-restored-access, serve-v1, migrate-v1, recover-owner-v1 or invalidate-restored-access-v1.')
  }
  if (['serve', 'develop'].includes(command) && process.env.HAKU_REFERENCE_DISPLAY_V1 === '1') {
    throw new Error('Use serve-v1 with the v1 Display Runtime build.')
  }

  const pool = connectDatabase(databaseConnection(process.env))
  pool.on('error', (error) => console.error('Idle PostgreSQL connection failed.', error.name))

  if (command === 'migrate' || command === 'invalidate-restored-access') {
    try {
      if (command === 'migrate') {
        await migrate(pool)
        console.info('Haku database migrations applied.')
      } else {
        await invalidateRestoredAccess(pool)
        console.info('Restored owner sessions, pairings, pairing links, and control grants invalidated.')
      }
    } finally {
      await pool.end()
    }
  } else {
    try {
      const { host, port, ...options } = serverOptions(process.env, command === 'serve')
      if (command === 'develop') await migrate(pool)
      await checkMigrations(pool)
      const { app, setupCode } = await createApp({ pool, ...options, logging: true })
      let closing = false
      async function close() {
        if (closing) return
        closing = true
        try {
          await app.close()
        } finally {
          await pool.end()
        }
      }
      try {
        await app.listen({ host, port })
      } catch (error) {
        await app.close()
        throw error
      }
      if (setupCode) console.info('One-time Haku owner setup code (valid 30 minutes)\n' + setupCode)
      process.once('SIGTERM', () => { void close() })
      process.once('SIGINT', () => { void close() })
    } catch (error) {
      await pool.end()
      throw error
    }
  }
}
