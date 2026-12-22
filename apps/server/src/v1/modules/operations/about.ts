import { machine, type } from 'node:os'
import type { V1About } from '@haku/contracts'
import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { requireSession } from '../identity/http.ts'
import { createReleaseCheck } from './releases.ts'

/** What this server was built from. A plain `docker build` leaves the commit and date out. */
export type ServerBuild = { version: string; commit: string | null; builtAt: string | null }

/** The About page: the version for everyone, the server's own details for the Owner. */
export function registerAbout(app: FastifyInstance, pool: Pool, origin: string, build: ServerBuild, releases = createReleaseCheck(build.version)) {
  const startedAt = new Date().toISOString()
  app.get('/api/v1/about', async (request): Promise<V1About> => {
    const actor = await requireSession(pool, request)
    if (actor.role !== 'owner') return { version: build.version, server: null }
    const { rows } = await pool.query<{ database: string }>(`SELECT split_part(current_setting('server_version'), ' ', 1) AS database`)
    return {
      version: build.version,
      server: {
        address: new URL(origin).host, startedAt, commit: build.commit, builtAt: build.builtAt,
        database: `PostgreSQL ${rows[0].database}`, platform: `${type()} · ${machine()}`,
      },
    }
  })
  app.get('/api/v1/about/releases', async request => {
    await requireSession(pool, request)
    return releases()
  })
}
