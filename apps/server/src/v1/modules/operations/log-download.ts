import { machine, type } from 'node:os'
import { Readable } from 'node:stream'
import { z } from 'zod'
import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { readableLine } from '../../logs.ts'
import type { Logs } from '../../logs.ts'
import { V1Problem } from '../../problem.ts'
import { requireOwner } from '../identity/http.ts'
import type { ServerBuild } from './about.ts'

const query = z.strictObject({ integrationId: z.uuid().toLowerCase().optional() })

/** What Haku keeps of its log as one text file for the Owner, whole or for one integration (HAK-757). */
export function registerLogDownload(app: FastifyInstance, pool: Pool, build: ServerBuild, logs?: Pick<Logs, 'lines'>) {
  const startedAt = new Date().toISOString()
  app.get('/api/v1/owner/logs', async (request, reply) => {
    await requireOwner(pool, request)
    const parsed = query.safeParse(request.query)
    if (!parsed.success) throw new V1Problem(400, 'INVALID_INPUT', 'Bad Request')
    const { integrationId } = parsed.data
    // Removed ones too: the log may still name them.
    const { rows } = await pool.query<{ id: string; name: string; status: string; retired: boolean }>(
      'SELECT id, name, status, retired_at IS NOT NULL AS retired FROM haku_v1.integrations ORDER BY name, id')
    if (integrationId && !rows.some(({ id }) => id === integrationId)) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
    const names = new Map(rows.map(({ id, name }) => [id, name]))
    const now = new Date().toISOString()
    // Often attached to a bug report, so without the server's address, as with Copy details.
    const about = [
      ['Haku', build.version], ['Commit', build.commit?.slice(0, 7)], ['Runs on', `${type()} · ${machine()}`], ['Running since', startedAt], ['Downloaded', now],
    ].flatMap(([label, value]) => value ? [`${label}: ${value}`] : [])
    const connected = rows.filter(({ id, retired }) => !retired && (!integrationId || id === integrationId)).map(({ name, status }) => `  ${name}: ${status}`)
    async function* text() {
      yield [...about, ...connected.length ? ['Integrations:', ...connected] : [], 'Times are in UTC.', '', ''].join('\n')
      let empty = true
      for await (const line of logs?.lines() ?? []) {
        const readable = readableLine(line, names, integrationId)
        if (!readable) continue
        empty = false
        yield readable
      }
      if (empty) yield 'Nothing logged in the last 7 days.\n'
    }
    return reply.type('text/plain; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="haku-logs-${now.slice(0, 10)}.txt"`)
      .send(Readable.from(text()))
  })
}
