import { randomUUID } from 'node:crypto'
import Fastify from 'fastify'
import type { FastifyReply, FastifyRequest } from 'fastify'

function problem(request: FastifyRequest, reply: FastifyReply, status: number, code: string, title: string) {
  return reply.code(status).type('application/problem+json').send({
    type: 'about:blank', title, status, requestId: request.id, code,
  })
}

export function createV1App(ready: () => boolean, logging = true) {
  const app = Fastify({
    logger: logging,
    logController: new Fastify.LogController({ disableRequestLogging: true }),
    genReqId: () => randomUUID(),
    requestIdHeader: false,
    bodyLimit: 512 * 1024,
    requestTimeout: 10000,
  })
  app.addHook('onRequest', async (request, reply) => {
    reply.header('Cache-Control', 'no-store')
    reply.header('X-Content-Type-Options', 'nosniff')
    reply.header('X-Request-Id', request.id)
    if (!ready() && !['/health/live', '/health/ready'].includes(request.url.split('?')[0])) {
      return problem(request, reply, 503, 'UNAVAILABLE', 'Service Unavailable')
    }
  })
  app.addHook('onResponse', async (request, reply) => {
    request.log.info({ method: request.method, status: reply.statusCode, durationMs: reply.elapsedTime }, 'Request completed')
  })
  app.setNotFoundHandler((request, reply) => problem(request, reply, 404, 'NOT_FOUND', 'Not Found'))
  app.setErrorHandler((error, request, reply) => {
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
  return app
}
