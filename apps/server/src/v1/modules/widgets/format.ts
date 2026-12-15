import { createHash } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import type { Pool, PoolClient } from 'pg'
import { canonicalJson, standardRegistry } from '@haku/contracts/v3'
import type { V3Registry } from '@haku/contracts/v3'
import { V1Problem } from '../../problem.ts'
import { readCapabilityRegistry } from '../extensions/capabilities.ts'
import type { V3Measure } from './v3-measurement.ts'

/**
 * A server runs one widget format (ADR-042, HAK-295). Format 2 is the current production format; a fresh install
 * started with HAKU_WIDGET_FORMAT=3 runs widget format 3 until v2 is removed (HAK-276).
 */
export type WidgetFormat = 2 | 3
/** How a revision is published: format 3 measures placed widgets and reads the bound resources' current reports. */
export type WidgetPublishing =
  | { format: 2 }
  | { format: 3; measure: V3Measure; read?: ReadReport }
export type ReadReport = (resourceId: string, capability: string) =>
  { availability: 'ready' | 'stale' | 'unavailable'; value: Record<string, unknown> | null } | undefined
export const v2Publishing: WidgetPublishing = { format: 2 }

export const widgetFormatHeader = 'x-haku-widget-format'

export function widgetFormatFrom(env: NodeJS.ProcessEnv): WidgetFormat {
  const value = env.HAKU_WIDGET_FORMAT ?? '2'
  if (value !== '2' && value !== '3') throw new Error('HAKU_WIDGET_FORMAT must be 2 or 3.')
  return Number(value) as WidgetFormat
}

/** The v3 standard capabilities plus those the installed extensions define. A standard name keeps its standard contract. */
export async function readV3Registry(db: Pool | PoolClient): Promise<V3Registry> {
  return { ...await readCapabilityRegistry(db), ...standardRegistry }
}

export const registryDigest = (registry: V3Registry) => createHash('sha256').update(canonicalJson(registry)).digest('hex')

/**
 * Requests that carry widget packages, placements or published revisions. A client declares the widget format it
 * renders in the X-Haku-Widget-Format header, or the widgetFormat query parameter where a browser can't set headers
 * (the runtime stream). A client for another format gets CLIENT_UPDATE_REQUIRED before any widget data. Format 2
 * clients predate the header, so on a format 2 server an undeclared client is a format 2 client.
 */
const formatBound = /^\/api\/v1\/(?:widgets(?:\/|$)|displays\/[^/]+\/(?:draft|publications)(?:\/|$)|runtime\/(?:snapshot|stream|commands)(?:\/|$)|owner\/displays\/[^/]+\/live$)/

function declaredFormat(headers: Record<string, string | string[] | undefined>, query: string) {
  const header = headers[widgetFormatHeader]
  if (typeof header === 'string') return header
  return new URLSearchParams(query).get('widgetFormat') ?? undefined
}

export function registerWidgetFormat(app: FastifyInstance, pool: Pool, format: WidgetFormat, serverVersion: string) {
  app.addHook('onRequest', async request => {
    const [path, query = ''] = request.url.split('?') as [string, string?]
    if (!formatBound.test(path)) return
    const declared = declaredFormat(request.headers, query)
    if (declared === String(format) || (declared === undefined && format === 2)) return
    throw new V1Problem(409, 'CLIENT_UPDATE_REQUIRED', 'Conflict', undefined, { widgetFormat: format })
  })

  // Clients check the format before they load anything else, and reload when the registry they cached has changed.
  app.get('/api/v1/handshake', async () => {
    const registry = format === 3 ? await readV3Registry(pool) : await readCapabilityRegistry(pool)
    return { widgetFormat: format, registryDigest: registryDigest(registry), serverVersion }
  })
}
