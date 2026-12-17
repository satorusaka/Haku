import { createHash } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import type { Pool, PoolClient } from 'pg'
import { canonicalJson, standardRegistry } from '@haku/contracts/v3'
import type { V3Registry } from '@haku/contracts/v3'
import { V1Problem } from '../../problem.ts'
import { readCapabilityRegistry } from '../extensions/capabilities.ts'

/** The widget format this server runs (ADR-042). Format 2 is gone (HAK-329); every client must declare format 3. */
export const widgetFormat = 3
export const widgetFormatHeader = 'x-haku-widget-format'

/** The v3 standard capabilities plus those the installed extensions define. A standard name keeps its standard contract. */
export async function readV3Registry(db: Pool | PoolClient): Promise<V3Registry> {
  return { ...await readCapabilityRegistry(db), ...standardRegistry }
}

export const registryDigest = (registry: V3Registry) => createHash('sha256').update(canonicalJson(registry)).digest('hex')

/**
 * Requests that carry widget packages, placements or published revisions. A client declares the widget format it
 * renders in the X-Haku-Widget-Format header, or the widgetFormat query parameter where a browser can't set headers
 * (the runtime stream). A client that declares another format, or none, gets CLIENT_UPDATE_REQUIRED before any widget
 * data.
 */
const formatBound = /^\/api\/v1\/(?:widgets(?:\/|$)|displays\/[^/]+\/(?:draft|publications)(?:\/|$)|runtime\/(?:snapshot|stream|commands)(?:\/|$)|owner\/displays\/[^/]+\/live$)/

function declaredFormat(headers: Record<string, string | string[] | undefined>, query: string) {
  const header = headers[widgetFormatHeader]
  if (typeof header === 'string') return header
  return new URLSearchParams(query).get('widgetFormat') ?? undefined
}

export function registerWidgetFormat(app: FastifyInstance, pool: Pool, serverVersion: string) {
  app.addHook('onRequest', async request => {
    const [path, query = ''] = request.url.split('?') as [string, string?]
    if (!formatBound.test(path)) return
    const declared = declaredFormat(request.headers, query)
    if (declared === String(widgetFormat)) return
    throw new V1Problem(409, 'CLIENT_UPDATE_REQUIRED', 'Conflict', undefined, { widgetFormat })
  })

  // Clients check the format before they load anything else, and reload when the registry they cached has changed.
  app.get('/api/v1/handshake', async () => {
    return { widgetFormat, registryDigest: registryDigest(await readV3Registry(pool)), serverVersion }
  })
}
