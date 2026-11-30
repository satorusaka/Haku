import { randomUUID } from 'node:crypto'
import { adapterV1BatchSize, adapterV1InvocationSchema, adapterV1MaxResources, adapterV1ResourceSchema } from '@haku/contracts'
import type { AdapterV1FromAdapter, AdapterV1Invocation, AdapterV1Resource } from '@haku/contracts'
import { z, ZodError } from 'zod'
import { HaRejected, HaSocket } from '../../../platform/home-assistant-socket.ts'
import { AdapterProtocolError } from './adapter-ingress.ts'
import { dialAdapterSocket } from './adapter-socket.ts'
import type { AdapterSessionOutcome, AdapterSessionUpdate } from './external-session.ts'

const capability = 'light.power.v1'
const startupDeadlineMs = 8000
const refreshIntervalMs = 20000
const maximumHomeAssistantEntries = 10000
const maximumInvocations = 8
const maximumPendingEvents = 256
const requestDeadlineMs = 4000
const preDispatchRejections = new Set(['unauthorized', 'not_found', 'invalid_format'])
const haId = z.string().regex(/^[0-9a-fA-F]{32}$/).toLowerCase()
const providerUser = z.object({ id: haId.transform(id => `${id.slice(0, 8)}-${id.slice(8, 12)}-${id.slice(12, 16)}-${id.slice(16, 20)}-${id.slice(20)}`).pipe(z.uuid()) })
const entityId = z.string().max(255).regex(/^[a-z0-9_]+\.[a-z0-9_]+$/)
const registryEntry = z.object({ id: haId, entity_id: entityId, disabled_by: z.string().nullable() })
const registrySchema = z.array(registryEntry).max(maximumHomeAssistantEntries)
const state = z.object({
  entity_id: entityId,
  state: z.string().max(255),
  last_updated: z.iso.datetime({ offset: true }),
  attributes: z.object({ friendly_name: z.unknown().optional(), brightness: z.unknown().optional() }),
})
const statesSchema = z.array(state).max(maximumHomeAssistantEntries)
const stateEvent = z.object({
  event_type: z.literal('state_changed'),
  data: z.object({ entity_id: entityId, new_state: state.nullable(), old_state: state.nullable().optional() }),
})
type HomeAssistantState = z.infer<typeof state>
type Observation = Extract<AdapterV1FromAdapter, { type: 'observations' }>['observations'][number]
type HomeAssistantResource = { descriptor: AdapterV1Resource; observedAt: string; eventAt: string; available: boolean }
type LightEvent = Omit<Extract<AdapterV1FromAdapter, { type: 'event' }>, 'v' | 'generation' | 'seq'>
type InvocationOutcome = Extract<AdapterSessionUpdate, { type: 'result' }>['outcome']

function isLight(id: string) {
  return id.startsWith('light.')
}

function reportsPower(value: HomeAssistantState | null) {
  return value?.state === 'on' || value?.state === 'off'
}

function reportedTime(value: string) {
  const milliseconds = new Date(value).toISOString().slice(0, -1)
  const fraction = value.match(/\.(\d+)/)?.[1] ?? ''
  return milliseconds + fraction.padEnd(6, '0').slice(3, 6) + 'Z'
}

/** Home Assistant reports brightness as 0-255 while a dimmable light is on; Haku reports it as a 0-100 level (ADR-024). */
function lightReport(value: HomeAssistantState): { isOn: boolean; level?: number } {
  const isOn = value.state === 'on'
  const brightness = value.attributes.brightness
  return isOn && typeof brightness === 'number' && Number.isFinite(brightness) && brightness >= 0 && brightness <= 255
    ? { isOn, level: Math.round(brightness / 255 * 100) } : { isOn }
}

function observation(key: string, value: HomeAssistantState): Observation {
  const reportedAt = reportedTime(value.last_updated)
  if (reportsPower(value)) {
    return { key, capability, reportedAt, availability: 'ready', value: lightReport(value) }
  }
  return { key, capability, reportedAt, availability: 'unavailable', value: null }
}

function entityLabel(item: HomeAssistantState) {
  const label = adapterV1ResourceSchema.shape.label.safeParse(item.attributes.friendly_name)
  return label.success ? label.data : item.entity_id.slice(0, 120)
}

export async function connectHomeAssistant(
  connection: { generation: string; endpoint: string; credential: string },
  onUpdate: (update: AdapterSessionUpdate, signal: AbortSignal) => Promise<void>,
  socketOptions?: Parameters<typeof dialAdapterSocket>[3],
) {
  const { endpoint, credential, generation } = connection
  const channel = new HaSocket(await dialAdapterSocket('home-assistant', endpoint, credential, socketOptions), credential)
  const lifetime = new AbortController()
  const known = new Map<string, HomeAssistantResource>()
  const readable = new Set<string>()
  const pending = new Map<string, { state: HomeAssistantState | null; refreshed: boolean }>()
  const pendingEvents: LightEvent[] = []
  const invoking = new Set<string>()
  let status: AdapterSessionOutcome | undefined
  let live = false
  let flushing = false
  let seq = 0
  let refreshTimer: NodeJS.Timeout | undefined
  const startupTimer = setTimeout(() => close('offline'), startupDeadlineMs)

  function close(outcome: AdapterSessionOutcome) {
    if (status) return
    status = outcome
    lifetime.abort()
    pending.clear()
    pendingEvents.length = 0
    clearTimeout(startupTimer)
    clearInterval(refreshTimer)
    channel.close()
  }

  const closed = new Promise<AdapterSessionOutcome>(resolve => {
    channel.onClosed = () => {
      if (!status) {
        status = 'offline'
        lifetime.abort()
        pending.clear()
        pendingEvents.length = 0
        clearTimeout(startupTimer)
        clearInterval(refreshTimer)
      }
      resolve(status)
    }
  })
  const envelope = () => ({ v: 1 as const, generation, seq: ++seq })
  async function emit(update: AdapterSessionUpdate) {
    if (status) return
    await onUpdate(update, lifetime.signal)
  }

  async function emitObservations(reports: Observation[], baseline: boolean) {
    for (let start = 0; start < reports.length && !status; start += adapterV1BatchSize) {
      await emit({ ...envelope(), type: 'observations', baseline, observations: reports.slice(start, start + adapterV1BatchSize) })
    }
  }

  async function flushStates() {
    flushing = true
    try {
      while ((pending.size || pendingEvents.length) && !status) {
        const batch = [...pending]
        pending.clear()
        const reports: Observation[] = []
        const updates: AdapterV1Resource[] = []
        const events = pendingEvents.splice(0)
        for (const [entity, { state: next, refreshed }] of batch) {
          if ((!readable.has(entity) && next) || (known.has(entity) && !next)) {
            // Reconcile state membership with a fresh registry and state snapshot.
            close('offline')
            return
          }
          const resource = known.get(entity)
          if (!resource || !next) continue
          const reportedAt = reportedTime(next.last_updated)
          if (reportedAt < resource.observedAt || (reportedAt === resource.observedAt && !refreshed)) continue
          resource.observedAt = reportedAt
          resource.available = reportsPower(next)
          const label = entityLabel(next)
          if (label !== resource.descriptor.label) {
            resource.descriptor = { ...resource.descriptor, label }
            updates.push(resource.descriptor)
          }
          reports.push(observation(resource.descriptor.key, next))
        }
        for (let start = 0; start < updates.length && !status; start += adapterV1BatchSize) {
          await emit({ ...envelope(), type: 'resources.changed', upserts: updates.slice(start, start + adapterV1BatchSize), retiredKeys: [] })
        }
        await emitObservations(reports, false)
        for (const event of events) await emit({ ...event, ...envelope() })
      }
    } catch {
      close('offline')
    } finally {
      flushing = false
    }
  }

  function queueState(entity: string, next: HomeAssistantState | null, refreshed = false) {
    if (!pending.has(entity) && pending.size >= adapterV1MaxResources) {
      close('overloaded')
      return
    }
    const prior = pending.get(entity)?.state
    if (!prior || !next || reportedTime(next.last_updated) >= reportedTime(prior.last_updated)) {
      pending.set(entity, { state: next, refreshed })
    }
  }

  channel.onEvent = incoming => {
    if (status) return
    const event = stateEvent.safeParse(incoming)
    if (!event.success) return
    const { entity_id: entity, old_state: previous, new_state: next } = event.data.data
    if (!isLight(entity) || (next && next.entity_id !== entity)) return
    if (live && !next && known.has(entity)) {
      close('offline')
      return
    }
    queueState(entity, next)
    const resource = known.get(entity)
    if (live && resource && next) {
      const at = reportedTime(next.last_updated)
      if (at > resource.eventAt) {
        resource.eventAt = at
        if (previous?.entity_id === entity && reportsPower(previous) && reportsPower(next) && previous.state !== next.state) {
          if (pendingEvents.length >= maximumPendingEvents) { close('overloaded'); return }
          pendingEvents.push({
            type: 'event', name: 'changed', capability, key: resource.descriptor.key,
            eventId: randomUUID(), occurredAt: at, value: lightReport(next),
          })
        }
      }
    }
    if (live && !flushing) void flushStates()
  }

  async function refreshStates() {
    try {
      const lights = statesSchema.parse(await channel.request({ type: 'get_states' })).filter(item => isLight(item.entity_id))
      if (status) return
      if (lights.length !== readable.size || lights.some(item => !readable.has(item.entity_id))) {
        close('offline')
        return
      }
      for (const item of lights) {
        if (known.has(item.entity_id)) queueState(item.entity_id, item, true)
        if (status) return
      }
      if (!flushing) void flushStates()
    } catch {
      close('offline')
    }
  }

  async function initialize() {
    try { await channel.authenticated }
    catch (error) { close(error instanceof HaRejected ? 'invalidCredentials' : 'offline'); return }

    try {
      const account = providerUser.parse(await channel.request({ type: 'auth/current_user' }))
      await emit({
        ...envelope(), type: 'ready', major: 1, adapterName: 'Home Assistant', adapterVersion: '1',
        providerInstanceId: account.id, capabilities: [capability],
      })
      if (status) return
      await channel.request({ type: 'subscribe_events', event_type: 'state_changed' })
      const [stateResult, registryResult] = await Promise.all([
        channel.request({ type: 'get_states' }),
        channel.request({ type: 'config/entity_registry/list' }),
      ])
      const registry = new Map(registrySchema.parse(registryResult).map(entry => [entry.entity_id, entry]))
      const reports: Observation[] = []
      const resourceKeys = new Set<string>()
      for (const item of statesSchema.parse(stateResult)) {
        if (!isLight(item.entity_id)) continue
        if (readable.has(item.entity_id)) throw new AdapterProtocolError('Home Assistant state contains duplicate entities.')
        readable.add(item.entity_id)
        const entry = registry.get(item.entity_id)
        if (!entry || entry.disabled_by) continue
        const key = entry.id
        if (resourceKeys.has(key) || resourceKeys.size >= adapterV1MaxResources) {
          throw new AdapterProtocolError('Home Assistant light catalog is invalid.')
        }
        resourceKeys.add(key)
        const descriptor: AdapterV1Resource = { key, label: entityLabel(item), capabilities: [capability] }
        const at = reportedTime(item.last_updated)
        known.set(item.entity_id, { descriptor, observedAt: at, eventAt: at, available: reportsPower(item) })
        reports.push(observation(key, item))
      }
      const snapshotId = randomUUID()
      await emit({ type: 'catalog.complete', snapshotId, seq: ++seq, resources: [...known.values()].map(resource => resource.descriptor) })
      await emitObservations(reports, true)
      await emit({ ...envelope(), type: 'baseline.end', snapshotId })
      clearTimeout(startupTimer)
      if (status) return
      live = true
      refreshTimer = setInterval(() => void refreshStates(), refreshIntervalMs)
      await flushStates()
    } catch (error) {
      close(error instanceof AdapterProtocolError || error instanceof ZodError || error instanceof HaRejected ? 'incompatible' : 'offline')
    }
  }

  function canInvoke(entity: string, resource: HomeAssistantResource) {
    const queued = pending.get(entity)
    return live && !status && channel.open && resource.available && (!queued || reportsPower(queued.state))
  }

  async function callLight(invocation: AdapterV1Invocation, entity: string, resource: HomeAssistantResource): Promise<InvocationOutcome> {
    const remaining = () => Math.min(requestDeadlineMs, Date.parse(invocation.expiresAt) - Date.now())
    try {
      const entry = registryEntry.parse(await channel.request({ type: 'config/entity_registry/get', entity_id: entity }, remaining()))
      // This API can only act on an entity name. Refuse a removed, disabled or reassigned name.
      if (entry.id !== invocation.key || entry.entity_id !== entity || entry.disabled_by !== null) return 'declined'
    } catch {
      return 'declined'
    }

    const timeout = remaining()
    if (timeout <= 0 || !canInvoke(entity, resource)) return 'declined'
    try {
      await channel.request({
        type: 'call_service', domain: 'light', service: invocation.args.isOn ? 'turn_on' : 'turn_off',
        target: { entity_id: entity },
      }, timeout)
      return 'accepted'
    } catch (error) {
      return error instanceof HaRejected && error.code && preDispatchRejections.has(error.code) ? 'declined' : 'unknown'
    }
  }

  function invoke(input: AdapterV1Invocation) {
    if (!live || status || invoking.size >= maximumInvocations) return false
    const parsed = adapterV1InvocationSchema.safeParse(input)
    if (!parsed.success) return false
    const invocation = parsed.data
    // Home Assistant lights take only setPower with a boolean isOn.
    if (invocation.capability !== capability || invocation.action !== 'setPower' || typeof invocation.args.isOn !== 'boolean'
      || Object.keys(invocation.args).length !== 1) return false
    if (invoking.has(invocation.key) || Date.parse(invocation.expiresAt) <= Date.now()) return false
    for (const [entity, resource] of known) {
      if (resource.descriptor.key !== invocation.key) continue
      if (!canInvoke(entity, resource)) return false
      invoking.add(invocation.key)
      void callLight(invocation, entity, resource)
        .then(outcome => emit({ ...envelope(), type: 'result', invocationId: invocation.invocationId, outcome }))
        .catch(() => close('offline'))
        .finally(() => { invoking.delete(invocation.key) })
      return true
    }
    return false
  }

  void initialize()
  return { closed, invoke, close: () => close('stopped') }
}
