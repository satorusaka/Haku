import Fastify from 'fastify'
import cookie from '@fastify/cookie'
import rateLimit from '@fastify/rate-limit'
import websocket from '@fastify/websocket'
import type { Pool } from 'pg'
import { ownerRoutes } from './auth.ts'
import type { OidcSettings } from './auth.ts'
import { checkMigrations } from './db.ts'
import { registerDisplayAssets, registerStudioAssets } from './reference-assets.ts'
import { displayRoutes } from './display.ts'
import { HomeAssistant, integrationRoutes } from './home-assistant.ts'
import { httpPolicy } from './http.ts'
import { fixtureLights } from './lights.ts'
import { pairingRoutes } from './pairing.ts'
import { displayStream } from './stream.ts'
import { studioRoutes } from './studio.ts'

export type AppOptions = { pool: Pool; origin: string; fixture?: boolean; secret?: Buffer; oidc?: OidcSettings; logging?: boolean; serveFrontend?: boolean; trustedProxies?: string[] }

export async function createApp(options: AppOptions) {
  const { pool, origin } = options
  const app = Fastify({
    logger: options.logging ?? false,
    bodyLimit: 512 * 1024,
    trustProxy: options.trustedProxies ?? false,
    logController: new Fastify.LogController({ disableRequestLogging: true }),
  })
  httpPolicy(app, origin)
  app.get('/health/live', async (_request, reply) => reply.header('Cache-Control', 'no-store').send({ status: 'ok' }))
  app.get('/health/ready', async (_request, reply) => {
    reply.header('Cache-Control', 'no-store')
    try {
      await checkMigrations(pool)
      return reply.send({ status: 'ok' })
    } catch {
      return reply.code(503).send({ status: 'unavailable' })
    }
  })
  await app.register(cookie)
  await app.register(rateLimit, { global: false })
  await app.register(websocket, { options: { maxPayload: 1024 } })
  const adapter = options.fixture ? undefined : new HomeAssistant(pool, options.secret, () => stream.refresh())
  const lights = adapter ?? fixtureLights(() => stream.refresh())
  const stream = displayStream(pool, lights)
  app.addHook('preClose', async () => { adapter?.stop(); stream.close() })
  const setupCode = await ownerRoutes(app, pool, origin, options.oidc)
  studioRoutes(app, pool, lights, stream.refresh)
  integrationRoutes(app, pool, lights, adapter)
  pairingRoutes(app, pool, origin, stream.refresh)
  displayRoutes(app, pool, lights, stream, origin)
  if (options.serveFrontend !== false) {
    await registerStudioAssets(app)
    await registerDisplayAssets(app, false)
  }
  await adapter?.start()
  return { app, setupCode }
}
