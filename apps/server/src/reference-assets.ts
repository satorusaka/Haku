import { fileURLToPath } from 'node:url'
import staticFiles from '@fastify/static'
import type { FastifyInstance } from 'fastify'

export async function registerStudioAssets(app: FastifyInstance) {
  const studio = fileURLToPath(new URL('../../studio-web/dist', import.meta.url))
  await app.register(staticFiles, { root: studio + '/assets', prefix: '/studio/assets/', immutable: true, maxAge: '1y' })
  app.get('/', async (_request, reply) => reply.redirect('/studio/'))
  app.get('/studio', async (_request, reply) => reply.redirect('/studio/'))
  // Studio is a single-page app: every other /studio/ path opens its shell, and the client router takes over.
  app.get('/studio/*', async (_request, reply) => reply.header('Cache-Control', 'no-cache').sendFile('index.html', studio))
}

export async function registerDisplayAssets(app: FastifyInstance, decorateReply = true) {
  const display = fileURLToPath(new URL('../../display/dist', import.meta.url))
  await app.register(staticFiles, {
    root: display + '/assets', prefix: '/display/assets/', immutable: true, maxAge: '1y', decorateReply,
  })
  app.get('/display/sw.js', async (_request, reply) => reply.header('Cache-Control', 'no-cache').sendFile('sw.js', display))
  // The same shell is cached under /display/shell and opened using the actual display URL.
  app.get('/display/:id', async (_request, reply) => reply.header('Cache-Control', 'no-cache').sendFile('index.html', display))
}
