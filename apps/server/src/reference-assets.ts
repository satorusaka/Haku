import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import staticFiles from '@fastify/static'
import type { FastifyInstance, FastifyReply } from 'fastify'

/** Without this, sendFile puts the year-long caching of the hashed assets over the Cache-Control a route has set. */
const ownCaching = { cacheControl: false }

/** The licence lists each build writes beside its shell. As plain text, which every browser shows instead of downloading. */
function licenceLists(app: FastifyInstance, prefix: string, dist: string) {
  for (const file of ['LIBRARY_LICENSES.md', 'THIRD_PARTY_NOTICES.md'])
    app.get(`${prefix}/${file}`, async (_request, reply) => reply.header('Cache-Control', 'no-cache').type('text/plain; charset=utf-8').send(await readFile(join(dist, file))))
}

export async function registerStudioAssets(app: FastifyInstance) {
  const studio = fileURLToPath(new URL('../../studio-web/dist', import.meta.url))
  await app.register(staticFiles, { root: studio + '/assets', prefix: '/studio/assets/', immutable: true, maxAge: '1y' })
  app.get('/', async (_request, reply) => reply.redirect('/studio/'))
  app.get('/studio', async (_request, reply) => reply.redirect('/studio/'))
  licenceLists(app, '/studio', studio)
  // Studio is a single-page app: every other /studio/ path opens its shell, and the client router takes over.
  app.get('/studio/*', async (_request, reply) => reply.header('Cache-Control', 'no-cache').sendFile('index.html', studio, ownCaching))
}

export async function registerDisplayAssets(app: FastifyInstance, decorateReply = true) {
  const display = fileURLToPath(new URL('../../display/dist', import.meta.url))
  await app.register(staticFiles, {
    root: display + '/assets', prefix: '/display/assets/', immutable: true, maxAge: '1y', decorateReply,
  })
  licenceLists(app, '/display', display)
  // The worker lives under /display/ but must control /display itself, the one kiosk address (HAK-406).
  app.get('/display/sw.js', async (_request, reply) => reply.header('Cache-Control', 'no-cache')
    .header('Service-Worker-Allowed', '/display').sendFile('sw.js', display, ownCaching))
  // Every kiosk opens /display (HAK-406): the pairing cookie, not the address, says which display a browser is. The
  // service worker caches the same shell under /display/shell for offline start. /display/fixture is the
  // development page.
  const shell = async (_request: unknown, reply: FastifyReply) => reply.header('Cache-Control', 'no-cache').sendFile('index.html', display, ownCaching)
  app.get('/display', shell)
  app.get('/display/', shell)
  app.get('/display/shell', shell)
  app.get('/display/fixture', shell)
}
