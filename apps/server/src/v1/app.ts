import { randomUUID } from 'node:crypto'
import Fastify from 'fastify'
import type { FastifyReply, FastifyRequest } from 'fastify'
import { registerDisplayAssets, registerStudioAssets } from '../reference-assets.ts'
import { guardHomeNetwork } from './address.ts'
import type { OpenedAddresses } from './address.ts'
import { localIdentityRoutes } from './modules/identity/routes.ts'
import type { LocalIdentityOptions } from './modules/identity/routes.ts'
import { V1Problem } from './problem.ts'
import type { ProblemDetails } from './problem.ts'

function problem(request: FastifyRequest, reply: FastifyReply, status: number, code: string, title: string, details?: ProblemDetails) {
  return reply.code(status).type('application/problem+json').send({
    type: 'about:blank', title, status, requestId: request.id, code, ...details,
  })
}

export function createV1App(
  ready: () => boolean, logging = true, identity?: LocalIdentityOptions & { trustedProxies?: string[]; serveDisplay?: boolean; openedAddresses?: OpenedAddresses },
) {
  const app = Fastify({
    logger: logging,
    logController: new Fastify.LogController({ disableRequestLogging: true }),
    genReqId: () => randomUUID(),
    requestIdHeader: false,
    trustProxy: identity?.trustedProxies ?? false,
    bodyLimit: 512 * 1024,
    requestTimeout: 10000,
    // Calendar paths name every calendar an input binds (runtime/calendar-range.ts).
    routerOptions: { maxParamLength: 16_000 },
  })
  app.addHook('onRequest', async (request, reply) => {
    reply.header('Cache-Control', 'no-store')
    reply.header('X-Content-Type-Options', 'nosniff')
    reply.header('Referrer-Policy', 'no-referrer')
    reply.header('X-Request-Id', request.id)
    if (!ready() && !['/health/live', '/health/ready'].includes(request.url.split('?')[0])) {
      return problem(request, reply, 503, 'UNAVAILABLE', 'Service Unavailable')
    }
  })
  if (identity) {
    app.decorate('hakuOrigin', identity.origin)
    if (identity.origin === null) guardHomeNetwork(app, identity.openedAddresses)
  }
  app.addHook('onResponse', async (request, reply) => {
    request.log.info({ method: request.method, status: reply.statusCode, durationMs: reply.elapsedTime }, 'Request completed')
  })
  app.setNotFoundHandler((request, reply) => problem(request, reply, 404, 'NOT_FOUND', 'Not Found'))
  app.setErrorHandler((error, request, reply) => {
    if (error instanceof V1Problem) {
      if (error.retryAfter) reply.header('Retry-After', error.retryAfter)
      return problem(request, reply, error.status, error.code, error.title, error.details)
    }
    const status = (error as { statusCode?: number } | undefined)?.statusCode
    if (status === 400) return problem(request, reply, 400, 'INVALID_INPUT', 'Bad Request')
    if (status === 413) return problem(request, reply, 413, 'BODY_TOO_LARGE', 'Content Too Large')
    if (status === 415) return problem(request, reply, 415, 'UNSUPPORTED_CONTENT_TYPE', 'Unsupported Media Type')
    request.log.error('Request failed')
    return problem(request, reply, 500, 'INTERNAL_ERROR', 'Internal Server Error')
  })
  app.get('/health/live', async () => ({ status: 'ok' }))
  app.get('/health/ready', async (_request, reply) => {
    if (!ready()) return reply.code(503).send({ status: 'unavailable' })
    return { status: 'ok' }
  })
  if (identity) app.register(localIdentityRoutes, identity)
  if (identity && (identity.serveDisplay || identity.serveStudio)) {
    app.register(async web => {
      if (identity.serveStudio) await registerStudioAssets(web)
      if (identity.serveDisplay) await registerDisplayAssets(web, !identity.serveStudio)
    })
  }
  return app
}
