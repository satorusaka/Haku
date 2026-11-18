import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { ZodType } from 'zod'
import { fieldIssues } from '@haku/contracts'
import type { FieldIssue } from '@haku/contracts'

export class ApiError extends Error {
  status: number
  code: string
  details: { issues?: FieldIssue[]; activeRevisionId?: string | null }

  constructor(status: number, code: string, message: string, details: ApiError['details'] = {}) {
    super(message)
    this.status = status
    this.code = code
    this.details = details
  }
}

export function input<T>(schema: ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value)
  if (!result.success) throw new ApiError(400, 'INVALID_INPUT', 'Check the submitted fields.', { issues: fieldIssues(result.error) })
  return result.data
}

export function requireOrigin(request: FastifyRequest, origin: string) {
  if (request.headers.origin !== origin) throw new ApiError(403, 'ORIGIN_DENIED', 'Open Haku at its configured address.')
}

export function httpPolicy(app: FastifyInstance, origin: string) {
  const websocketOrigin = origin.replace(/^http/, 'ws')
  app.addHook('onRequest', async (request, reply) => {
    reply.header('Referrer-Policy', 'no-referrer').header('X-Content-Type-Options', 'nosniff')
    reply.header('Content-Security-Policy', `default-src 'self'; connect-src 'self' ${websocketOrigin}; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; style-src 'self' 'unsafe-inline'`)
    if (request.url.startsWith('/api/')) reply.header('Cache-Control', 'no-store')
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method) || request.headers.upgrade?.toLowerCase() === 'websocket') {
      requireOrigin(request, origin)
    }
  })
  app.setErrorHandler((error, _request, reply: FastifyReply) => {
    if (error instanceof ApiError) {
      return reply.code(error.status).send({ error: { code: error.code, message: error.message, ...error.details } })
    }
    const status = (error as { statusCode?: number }).statusCode ?? 500
    if (status >= 500) app.log.error({ name: (error as Error).name, code: (error as { code?: string }).code }, 'Request failed')
    return reply.code(status).send({ error: {
      code: status === 429 ? 'TRY_LATER' : status >= 500 ? 'INTERNAL_ERROR' : 'INVALID_REQUEST',
      message: status === 429 ? 'Too many attempts. Try again shortly.' : status >= 500 ? 'Haku could not complete the request.' : 'The request could not be read.',
    } })
  })
}
