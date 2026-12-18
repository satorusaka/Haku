import { fileURLToPath } from 'node:url'
import staticFiles from '@fastify/static'
import type { FastifyInstance, FastifyReply } from 'fastify'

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
  // The worker lives under /display/ but must control /display itself, the one kiosk address (HAK-406).
  app.get('/display/sw.js', async (_request, reply) => reply.header('Cache-Control', 'no-cache')
    .header('Service-Worker-Allowed', '/display').sendFile('sw.js', display))
  // Every kiosk opens /display (HAK-406): the pairing cookie, not the address, says which display a browser is. The
  // service worker caches the same shell under /display/shell for offline start. /display/fixture is the
  // development page.
  const shell = async (_request: unknown, reply: FastifyReply) => reply.header('Cache-Control', 'no-cache').sendFile('index.html', display)
  app.get('/display', shell)
  app.get('/display/', shell)
  app.get('/display/shell', shell)
  app.get('/display/fixture', shell)
}
