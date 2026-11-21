import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { z } from 'zod'
import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import type { CommandOutcome, ReportedLight, Resource } from '@haku/contracts'
import { requireOwner } from './auth.ts'
import { transaction } from './db.ts'
import type { Connection } from './db.ts'
import { WebSocket } from 'ws'
import { HaRejected, HaSocket } from './platform/home-assistant-socket.ts'
import { ApiError, input } from './http.ts'
import { unavailable } from './lights.ts'
import type { Lights } from './lights.ts'
import { seal, unseal } from './secrets.ts'

const route = '/api/v1/studio/integrations/home-assistant'
const entityId = z.string().max(255).regex(/^light\.[a-z0-9_]+$/)
const serviceState = z.object({
  entity_id: entityId, state: z.string(), last_updated: z.string().optional(),
  attributes: z.object({ friendly_name: z.string().optional() }).optional(),
})
const stateEvent = z.object({ event_type: z.literal('state_changed'), data: z.object({ entity_id: entityId, new_state: serviceState.nullable() }) })

type HaState = z.infer<typeof serviceState>
type Observation = { state: HaState; observed: number; receivedAt: string }
type CatalogRow = { id: string; entity_id: string; label: string }
type Binding = {
  id: string; endpoint: string; token: string; channel?: HaSocket; timer?: NodeJS.Timeout;
  delay: number; sequence: number; ready: boolean; states: Map<string, Observation>; catalog: Map<string, CatalogRow>;
  catalogDirty: boolean; syncing: boolean; retired: Map<string, number>;
}

function binding(id: string, endpoint: string, token: string): Binding {
  return { id, endpoint, token, delay: 1500, sequence: 0, ready: false, states: new Map(), catalog: new Map(), catalogDirty: false, syncing: false, retired: new Map() }
}

function endpointUrl(raw: string) {
  const endpoint = new URL(raw)
  if (!['https:', 'http:'].includes(endpoint.protocol) || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new ApiError(400, 'INVALID_ENDPOINT', 'Use an HTTP or HTTPS Home Assistant base URL without embedded credentials, a query, or a fragment.')
  }
  if (!endpoint.pathname.endsWith('/')) endpoint.pathname += '/'
  return endpoint.href
}

function label(state: HaState) { return state.attributes?.friendly_name?.trim().slice(0, 120) || state.entity_id }

export class HomeAssistant implements Lights {
  private active: Binding | undefined
  private readonly pool: Pool
  private readonly key: Buffer | undefined
  private readonly changed: () => void
  private replacing = false
  private stopped = false

  constructor(pool: Pool, key: Buffer | undefined, changed: () => void) {
    this.pool = pool
    this.key = key
    this.changed = changed
  }

  async start() {
    const { rows: [record] } = await this.pool.query<{ id: string; endpoint: string; secret: string }>('SELECT id,endpoint,secret FROM haku_integration WHERE slot=1')
    if (!record) return
    if (!this.key) throw new Error('Set the original HAKU_SECRET to open the saved Home Assistant connection.')
    const active = binding(record.id, record.endpoint, unseal(record.secret, this.key))
    this.active = active
    void this.connect(active)
  }
  stop() {
    this.stopped = true
    this.close(this.active)
    this.active = undefined
  }
  private close(active: Binding | undefined) {
    clearTimeout(active?.timer)
    active?.channel?.close()
  }

  async resources(db: Connection = this.pool): Promise<Resource[]> {
    const { rows } = await db.query<CatalogRow>('SELECT id, label FROM haku_light_resource ORDER BY label,id')
    return rows.map(({ id, label }) => ({ id, label, capability: 'light.v1' }))
  }
  async status() {
    const active = this.active
    const status = this.replacing ? 'connecting' : active?.ready ? 'ready' : active?.channel ? 'connecting' : active ? 'offline' : 'unconfigured'
    return { mode: 'home-assistant', status, count: (await this.resources()).length }
  }
  report(resourceId: string): ReportedLight {
    const active = this.active
    const resource = active?.catalog.get(resourceId)
    const known = resource && active?.states.get(resource.entity_id)
    if (!known || !['on', 'off'].includes(known.state.state)) return unavailable
    return { availability: active?.ready ? 'ready' : 'stale', report: { isOn: known.state.state === 'on', receivedAt: known.receivedAt } }
  }

  private observe(active: Binding, state: HaState, skipOlder = false) {
    const past = active.states.get(state.entity_id)
    if (skipOlder && past?.state.last_updated && state.last_updated
      && Date.parse(past.state.last_updated) > Date.parse(state.last_updated)) return
    active.states.set(state.entity_id, { state, observed: ++active.sequence, receivedAt: new Date().toISOString() })
  }
  private event(active: Binding, event: z.infer<typeof stateEvent>, fromBootstrap = false) {
    const { entity_id: id, new_state: state } = event.data
    const previous = active.states.get(id)
    if (state?.entity_id === id) this.observe(active, state, fromBootstrap)
    else if (state === null) {
      active.states.delete(id)
      active.retired.set(id, ++active.sequence)
      for (const [key, mapped] of active.catalog) if (mapped.entity_id === id) active.catalog.delete(key)
    }
    else return
    if (!active.ready || this.active !== active) return
    if (!state || !previous || label(state) !== label(previous.state)) this.scheduleCatalog(active)
    this.changed()
  }

  private async snapshot(active: Binding, from: unknown) {
    if (!Array.isArray(from)) throw new Error('Invalid Home Assistant state snapshot')
    const states = new Map<string, Observation>()
    for (const item of from) {
      const parsed = serviceState.safeParse(item)
      if (!parsed.success) continue
      states.set(parsed.data.entity_id, { state: parsed.data, observed: ++active.sequence, receivedAt: new Date().toISOString() })
    }
    active.states = states
  }

  private async open(active: Binding) {
    const url = new URL('api/websocket', active.endpoint)
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
    const socket = new WebSocket(url, { handshakeTimeout: 5000, maxPayload: 8 * 1024 * 1024, followRedirects: false })
    const channel = new HaSocket(socket, active.token)
    active.channel = channel
    const buffering: z.infer<typeof stateEvent>[] = []
    let synchronized = false
    channel.onEvent = (body) => {
      const event = stateEvent.safeParse(body)
      if (!event.success) return
      if (synchronized) this.event(active, event.data)
      else if (buffering.length < 1024) buffering.push(event.data)
      else channel.close()
    }
    await channel.authenticated
    await channel.request({ type: 'subscribe_events', event_type: 'state_changed' })
    await this.snapshot(active, await channel.request({ type: 'get_states' }))
    for (const item of buffering) this.event(active, item, true)
    synchronized = true
    if (!channel.open) throw new Error('Home Assistant disconnected during startup')
    return channel
  }

  private async refreshCatalog(db: Connection, active: Binding, states: Map<string, Observation>, retired: string[]) {
    const lightTable = [...states.values()].map(({ state }) => ({ id: randomUUID(), entity_id: state.entity_id, label: label(state) }))
    await db.query('DELETE FROM haku_light_resource WHERE integration_id=$1 AND (entity_id = ANY($2::text[]) OR NOT (entity_id = ANY($3::text[])))', [active.id, retired, lightTable.map(({ entity_id }) => entity_id)])
    const { rows } = await db.query<CatalogRow>(`INSERT INTO haku_light_resource(id,integration_id,entity_id,label)
      SELECT id,$1,entity_id,label FROM jsonb_to_recordset($2::jsonb) AS x(id text,entity_id text,label text)
      ON CONFLICT(integration_id,entity_id) DO UPDATE SET label=excluded.label RETURNING id,entity_id,label`, [active.id, JSON.stringify(lightTable)])
    return new Map(rows.map((row) => [row.id, row]))
  }

  private async catalog(active: Binding) {
    const snapshot = new Map(active.states)
    const retired = new Map(active.retired)
    const mapped = await transaction(this.pool, async (db) => {
      const { rows: [locked] } = await db.query<{ id: string }>('SELECT id FROM haku_integration WHERE slot=1 FOR UPDATE')
      return locked?.id === active.id ? this.refreshCatalog(db, active, snapshot, [...retired.keys()]) : undefined
    })
    if (mapped && this.active === active) {
      for (const [id, sequence] of retired) if (active.retired.get(id) === sequence) active.retired.delete(id)
      active.catalog = new Map([...mapped].filter(([, entry]) => !active.retired.has(entry.entity_id)))
    }
  }
  private scheduleCatalog(active: Binding) {
    active.catalogDirty = true
    if (active.syncing) return
    active.syncing = true
    void (async () => {
      try {
        while (active.catalogDirty && this.active === active && active.ready) {
          active.catalogDirty = false
          await this.catalog(active)
          this.changed()
        }
      } catch { active.channel?.close() }
      finally { active.syncing = false }
    })()
  }

  private watch(active: Binding, channel: HaSocket) {
    channel.onClosed = () => {
      if (this.active !== active || active.channel !== channel) return
      active.channel = undefined
      this.reconnect(active)
    }
  }
  private reconnect(active: Binding) {
    if (this.active !== active || this.stopped) return
    active.ready = false
    active.channel = undefined
    this.changed()
    clearTimeout(active.timer)
    active.timer = setTimeout(() => { void this.connect(active) }, active.delay)
    active.timer.unref()
    active.delay = Math.min(active.delay * 2, 30000)
  }
  private async connect(active: Binding) {
    if (this.stopped || this.active !== active) return
    try {
      const channel = await this.open(active)
      if (this.stopped || this.active !== active) { channel.close(); return }
      await this.catalog(active)
      if (this.active !== active || !channel.open) { channel.close(); this.reconnect(active); return }
      this.watch(active, channel)
      active.ready = true
      active.delay = 1500
      this.scheduleCatalog(active)
      this.changed()
    } catch {
      active.channel?.close()
      this.reconnect(active)
    }
  }

  async replace(rawEndpoint: string, token: string) {
    if (!this.key) throw new ApiError(409, 'SECRET_REQUIRED', 'Configure HAKU_SECRET on the Haku server before saving credentials.')
    if (this.replacing) throw new ApiError(409, 'CONNECTING', 'A Home Assistant connection is already being tested.')
    let endpoint: string
    try { endpoint = endpointUrl(rawEndpoint) } catch (error) {
      if (error instanceof ApiError) throw error
      throw new ApiError(400, 'INVALID_ENDPOINT', 'Enter a valid Home Assistant base URL.')
    }
    this.replacing = true
    const candidate = binding(randomUUID(), endpoint, token)
    try {
      const channel = await this.open(candidate)
      const encrypted = seal(token, this.key)
      const previous = this.active
      candidate.catalog = await transaction(this.pool, async (db) => {
        await db.query('DELETE FROM haku_integration WHERE slot=1')
        await db.query('INSERT INTO haku_integration(id,endpoint,secret) VALUES($1,$2,$3)', [candidate.id, endpoint, encrypted])
        return this.refreshCatalog(db, candidate, new Map(candidate.states), [])
      })
      this.active = candidate
      this.close(previous)
      candidate.ready = channel.open
      if (candidate.ready) {
        this.watch(candidate, channel)
        this.scheduleCatalog(candidate)
        this.changed()
      } else this.reconnect(candidate)
    } catch (error) {
      this.close(candidate)
      throw new ApiError(502, 'HOME_ASSISTANT_UNREACHABLE', error instanceof HaRejected
        ? 'Home Assistant rejected the connection. Check the token and permissions.' : 'Could not establish a Home Assistant state feed. Check the URL and connection.')
    } finally { this.replacing = false }
    return this.status()
  }

  async setPower(resourceId: string, isOn: boolean): Promise<CommandOutcome> {
    const active = this.active
    const entity = active?.catalog.get(resourceId)?.entity_id
    const channel = active?.channel
    if (!active?.ready || !entity || !channel) return 'failed'
    const snapshot = active.sequence
    const start = Date.now()
    try {
      await channel.request({ type: 'call_service', domain: 'light', service: isOn ? 'turn_on' : 'turn_off', target: { entity_id: entity } }, 2000)
    } catch (error) { if (error instanceof HaRejected) return 'failed' }
    const outcome = (): CommandOutcome | undefined => {
      if (this.active !== active || active.channel !== channel || !active.ready) return 'unconfirmed'
      const observation = active.states.get(entity)
      if (!observation || observation.observed <= snapshot || !['on', 'off'].includes(observation.state.state)) return
      return (observation.state.state === 'on') === isOn ? 'confirmed' : 'different'
    }
    while (Date.now() - start < 3000) {
      const current = outcome()
      if (current && current !== 'different') return current
      await sleep(75)
    }
    const beforeRead = active.sequence
    try {
      const result = await channel.request({ type: 'get_states' }, Math.max(100, 5000 - (Date.now() - start)))
      if (this.active === active && active.channel === channel && active.ready && Array.isArray(result)) {
        const item = result.find((body) => body && typeof body === 'object' && body.entity_id === entity)
        const parsed = serviceState.safeParse(item)
        const last = active.states.get(entity)
        if (parsed.success && (!last || last.observed <= beforeRead)) {
          this.observe(active, parsed.data, true)
          this.changed()
        }
      }
    } catch { /* The synchronized event feed may still contain a fresh result. */ }
    return outcome() ?? 'unconfirmed'
  }
}

export function integrationRoutes(app: FastifyInstance, pool: Pool, lights: Lights, adapter?: HomeAssistant) {
  app.get(route, async (request) => {
    await requireOwner(pool, request)
    return adapter?.status() ?? { mode: 'fixture', status: 'ready', count: (await lights.resources()).length }
  })
  app.put(route, async (request) => {
    await requireOwner(pool, request)
    if (!adapter) throw new ApiError(409, 'FIXTURE_MODE', 'Disable fixture mode on the server to connect Home Assistant.')
    const { endpoint, token } = input(z.strictObject({ endpoint: z.string().min(1).max(2048), token: z.string().min(1).max(4096) }), request.body)
    return adapter.replace(endpoint, token)
  })
}
