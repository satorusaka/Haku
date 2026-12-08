import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { v2StandardCapabilities } from '@haku/contracts'
import type { AdapterV1Invocation, V2CapabilityRegistry } from '@haku/contracts'
import type { Pool } from 'pg'
import { inV1Transaction } from '../../database.ts'
import { V1Problem } from '../../problem.ts'
import { auditedChange, recordAudit } from '../operations/audit.ts'
import type { AuditActor } from '../operations/audit.ts'
import { connectionCapabilities } from '../extensions/capabilities.ts'
import { getExtension, getExtensionRelease, lockExtensions } from '../extensions/store.ts'
import { AdapterProtocolError } from './adapter-ingress.ts'
import { AdapterEndpointError } from './adapter-socket.ts'
import { activeCatalogIdentities, applyResourceChanges, beginCatalogConnection, replaceResourceCatalog } from './catalog.ts'
import type { ExternalEnrollment, IntegrationConfiguration } from './catalog.ts'
import { integrationCredentialCipher } from './credentials.ts'
import {
  calendarCapability, calendarSetsKind, connectCalendarSets, createCalendarSet, deleteCalendarSet, listCalendarSets,
  listCalendarSources, updateCalendarSet,
} from './calendar-sets.ts'
import type { CalendarSetInput, SetSourceRow } from './calendar-sets.ts'
import { connectExternalAdapter } from './external-session.ts'
import type { AdapterSessionUpdate } from './external-session.ts'
import { connectHomeAssistant } from './home-assistant-session.ts'
import {
  createIntegration, readIntegrationConfiguration, recordIntegrationStatus, replaceIntegrationConfiguration,
  requestIntegrationReconnect, resetIntegrations, retireIntegration, setIntegrationEnabled,
} from './lifecycle-store.ts'
import type { Status } from './lifecycle-store.ts'
import { createJsonConnectorTransport } from './json-connector.ts'
import type { JsonConnectionInput } from './json-connector.ts'
import { createObservationCache } from './observations.ts'
import { setIntegrationWritePolicy } from './write-policy.ts'
import type { CatalogResourceIdentity } from './observations.ts'

type SocketOptions = Parameters<typeof connectExternalAdapter>[2]
/** A connection's session. Home Assistant also fetches media artwork (HAK-132). */
type Session = Awaited<ReturnType<typeof connectExternalAdapter>> & {
  fetchArtwork?: (key: string, reference: string, signal: AbortSignal) => Promise<Buffer | undefined>
}
type InvocationOutcome = Extract<AdapterSessionUpdate, { type: 'result' }>['outcome'] | 'unavailable'
type Connected = {
  generation: string
  session: Session
  pending: Map<string, (outcome: InvocationOutcome) => void>
}
type Worker = { interrupted: boolean; wake?: AbortController; done?: Promise<void> }
type Probe = { capabilities: string[] } & (
  { result: 'ready'; providerInstanceId: string }
  | { result: 'unreachable' | 'invalidCredentials' | 'incompatible' }
)
const maximumProbes = 2
const probeDeadlineMs = 8000

function failure(error: unknown): 'offline' | 'incompatible' {
  return error instanceof AdapterEndpointError && error.reason !== 'unreachable' ? 'incompatible' : 'offline'
}

function adapterFor(kind: IntegrationConfiguration['kind']) {
  return kind === 'external' ? connectExternalAdapter : connectHomeAssistant
}

export function createIntegrationLifecycle(
  pool: Pool, key: Buffer, socketOptions?: SocketOptions, reportFailure = () => {},
) {
  const cipher = integrationCredentialCipher(key)
  const observations = createObservationCache()
  const json = createJsonConnectorTransport(socketOptions)
  const listeners = new Set<(integrationId: string) => void>()
  const workers = new Map<string, Worker>()
  const connected = new Map<string, Connected>()
  const probes = new Set<Promise<Probe>>()
  const closing = new AbortController()
  // Reports and events dropped for not matching their capability's schema, per connection, since the server started.
  const rejected = new Map<string, number>()
  const omittedSensors = new Map<string, number>()

  const readCalendar = (source: SetSourceRow) =>
    observations.read(source.integrationId, source.generation, source.resourceId, calendarCapability, source.connected)

  function changed(id: string) {
    for (const listener of listeners) listener(id)
  }

  async function attempt(id: string, signal: AbortSignal) {
    const stored = await inV1Transaction(pool, db => beginCatalogConnection(db, cipher, id))
    if (!stored || signal.aborted) return null
    const { generation, providerInstanceId } = stored
    changed(id)
    if (!providerInstanceId) {
      await recordIntegrationStatus(pool, id, generation, 'incompatible')
      return { status: 'incompatible', reachedBaseline: false } as const
    }
    observations.begin(id, generation)
    const capabilities = stored.kind === 'external' ? await connectionCapabilities(pool, stored.extensionId) : v2StandardCapabilities
    const onRejected = (count: number) => { rejected.set(id, Math.min((rejected.get(id) ?? 0) + count, Number.MAX_SAFE_INTEGER)) }
    let reachedBaseline = false
    let status: Status
    const pending: Connected['pending'] = new Map()
    try {
      const onUpdate = async (update: AdapterSessionUpdate, sessionSignal: AbortSignal) => {
        if (signal.aborted || sessionSignal.aborted) throw new Error('Integration was interrupted.')
        let current = true
        let identities: CatalogResourceIdentity[] | null | undefined
        if (update.type === 'ready') {
          // The ingress keeps only the capabilities this connection may serve.
          if (update.providerInstanceId !== providerInstanceId || !update.capabilities.length) {
            throw new AdapterProtocolError('Adapter identity or capabilities do not match this integration.')
          }
        } else if (update.type === 'catalog.complete') {
          identities = await inV1Transaction(pool, async db =>
            (await replaceResourceCatalog(db, id, generation, update.seq, update.resources)) ? activeCatalogIdentities(db, id) : null)
        } else if (update.type === 'resources.changed') {
          const { upserts, retiredKeys } = update
          identities = await inV1Transaction(pool, async db =>
            (await applyResourceChanges(db, id, generation, update.seq, { upserts, retiredKeys })) ? activeCatalogIdentities(db, id) : null)
        } else if (update.type === 'observations') {
          if (observations.record(id, generation, update.observations)) changed(id)
        } else if (update.type === 'result') {
          pending.get(update.invocationId)?.(update.outcome)
        } else if (update.type === 'baseline.end') {
          current = await recordIntegrationStatus(pool, id, generation, 'ready')
          reachedBaseline = current
          if (current && !signal.aborted && !sessionSignal.aborted) observations.setConnected(id, generation, true)
          if (current) changed(id)
        }
        if (!current || identities === null) throw new Error('Integration generation was replaced.')
        if (identities && !signal.aborted && !sessionSignal.aborted) {
          if ((update.type === 'catalog.complete' || update.type === 'resources.changed') && update.sensorsOmitted !== undefined) {
            if (update.sensorsOmitted) omittedSensors.set(id, update.sensorsOmitted)
            else omittedSensors.delete(id)
          }
          observations.setCatalog(id, generation, identities)
          changed(id)
        }
      }
      let session: Session
      if (stored.kind === calendarSetsKind) {
        session = connectCalendarSets({
          pool, providerInstanceId, generation,
          read: readCalendar,
          markStale: setId => {
            const resourceId = observations.resourceOf(id, generation, setId)
            if (resourceId && observations.markStale(id, generation, resourceId, calendarCapability)) changed(id)
          },
          subscribe: listener => {
            listeners.add(listener)
            return () => { listeners.delete(listener) }
          },
        }, onUpdate)
      } else if (stored.kind === 'http-json') {
        if (!stored.connector) throw new AdapterProtocolError('The installed connector is unavailable.')
        const token: string | null = JSON.parse(stored.credential)
        session = json.connect({ endpoint: stored.endpoint, allowPrivateEndpoint: stored.allowPrivateEndpoint, token: token ?? undefined },
          stored.connector, providerInstanceId, generation, onUpdate)
      } else {
        session = await adapterFor(stored.kind)({ integrationId: id, ...stored, capabilities, onRejected }, onUpdate, socketOptions)
      }
      connected.set(id, { generation, session, pending })
      if (signal.aborted) session.close()
      else signal.addEventListener('abort', session.close, { once: true })
      const outcome = await session.closed
      signal.removeEventListener('abort', session.close)
      status = outcome === 'invalidCredentials' || outcome === 'incompatible' ? outcome : 'offline'
    } catch (error) {
      status = failure(error)
    } finally {
      if (connected.get(id)?.generation === generation) connected.delete(id)
      for (const finish of pending.values()) finish('unknown')
      observations.setConnected(id, generation, false)
      changed(id)
    }
    if (!signal.aborted) await recordIntegrationStatus(pool, id, generation, status)
    return { status, reachedBaseline }
  }

  async function run(id: string, worker: Worker) {
    let retryMs = 1000
    while (!closing.signal.aborted) {
      worker.interrupted = false
      worker.wake = new AbortController()
      const signal = worker.wake.signal
      let result
      try { result = await attempt(id, signal) }
      catch {
        reportFailure()
        result = { status: 'offline', reachedBaseline: false }
      }
      if (worker.interrupted) {
        retryMs = 1000
        continue
      }
      if (!result || result.status !== 'offline' || closing.signal.aborted) return
      if (result.reachedBaseline) retryMs = 1000
      await sleep(retryMs / 2 + Math.random() * retryMs / 2, undefined, { signal }).catch(() => undefined)
      retryMs = Math.min(retryMs * 2, 30000)
    }
  }

  function wake(id: string) {
    if (closing.signal.aborted) return
    const existing = workers.get(id)
    if (existing) {
      existing.interrupted = true
      existing.wake?.abort()
      return
    }
    const worker: Worker = { interrupted: false }
    workers.set(id, worker)
    worker.done = run(id, worker).catch(reportFailure).finally(() => {
      workers.delete(id)
      if (worker.interrupted) wake(id)
    })
  }

  async function testConnection(input: IntegrationConfiguration, capabilities: V2CapabilityRegistry): Promise<Probe> {
    const { kind, endpoint, credential } = input
    let capabilityIds: string[] = []
    let providerInstanceId: string | undefined
    let session: Session | undefined
    let timer: NodeJS.Timeout | undefined
    let resolveBaseline!: (probe: Probe) => void
    const baseline = new Promise<Probe>(resolve => { resolveBaseline = resolve })
    const stop = () => {
      resolveBaseline({ result: 'unreachable', capabilities: [] })
      session?.close()
    }
    try {
      closing.signal.addEventListener('abort', stop, { once: true })
      timer = setTimeout(stop, probeDeadlineMs)
      session = await adapterFor(kind)({ endpoint, credential, integrationId: randomUUID(), generation: randomUUID(), capabilities }, async update => {
        if (update.type === 'ready') {
          providerInstanceId = update.providerInstanceId
          capabilityIds = update.capabilities
        }
        if (update.type === 'baseline.end') {
          resolveBaseline(providerInstanceId && capabilityIds.length
            ? { result: 'ready', providerInstanceId, capabilities: capabilityIds }
            : { result: 'incompatible', capabilities: [] })
        }
      }, socketOptions)
      return await Promise.race([
        baseline,
        session.closed.then((status): Probe => ({
          result: status === 'invalidCredentials' || status === 'incompatible' ? status : 'unreachable',
          capabilities: [],
        })),
      ])
    } catch (error) {
      return { result: failure(error) === 'incompatible' ? 'incompatible' : 'unreachable', capabilities: [] }
    } finally {
      clearTimeout(timer)
      closing.signal.removeEventListener('abort', stop)
      if (session) {
        session.close()
        await session.closed
      }
    }
  }

  /** The capabilities a new or edited connection may serve; an extension link is only for external adapters. */
  async function enrollmentCapabilities(input: ExternalEnrollment) {
    if (!input.extensionId) return v2StandardCapabilities
    if (input.kind !== 'external') throw new V1Problem(422, 'EXTENSION_LINK_UNSUPPORTED', 'Unprocessable Content')
    await getExtension(pool, input.extensionId)
    return connectionCapabilities(pool, input.extensionId)
  }

  async function probeCandidate(input: ExternalEnrollment) {
    if (closing.signal.aborted) throw new V1Problem(503, 'UNAVAILABLE', 'Service Unavailable')
    if (probes.size >= maximumProbes) throw new V1Problem(429, 'TRY_LATER', 'Too Many Requests', 1)
    const capabilities = await enrollmentCapabilities(input)
    if (probes.size >= maximumProbes) throw new V1Problem(429, 'TRY_LATER', 'Too Many Requests', 1)
    const probe = testConnection(input, capabilities).finally(() => { probes.delete(probe) })
    probes.add(probe)
    return probe
  }

  async function requireTestedProvider(input: ExternalEnrollment) {
    const probe = await probeCandidate(input)
    if (closing.signal.aborted) throw new V1Problem(503, 'UNAVAILABLE', 'Service Unavailable')
    if (probe.result !== 'ready') throw new V1Problem(422, 'INTEGRATION_TEST_FAILED', 'Unprocessable Content')
    return probe.providerInstanceId
  }

  async function reconfigure(
    id: string, current: Awaited<ReturnType<typeof readIntegrationConfiguration>>, input: IntegrationConfiguration,
    audit: AuditActor, action: 'integration.update' | 'integration.credential',
  ) {
    if (!current.providerInstanceId || input.kind !== current.kind) throw new V1Problem(409, 'PROVIDER_CHANGED', 'Conflict')
    // The extension link is fixed for the connection's life.
    const providerInstanceId = await requireTestedProvider({ ...input, extensionId: current.extensionId })
    if (providerInstanceId !== current.providerInstanceId) throw new V1Problem(409, 'PROVIDER_CHANGED', 'Conflict')
    const envelope = cipher.seal(id, input.credential)
    const updated = await auditedChange(pool, audit, action, [id], db =>
      replaceIntegrationConfiguration(db, id, current.version, providerInstanceId, input.name, input.endpoint, envelope))
    changed(id)
    if (updated.enabled) wake(id)
    return updated
  }

  async function installedConnector(packageId: string) {
    const extension = await getExtension(pool, packageId)
    const release = await getExtensionRelease(pool, packageId, extension.activeVersion)
    if (!release?.connector) throw new V1Problem(422, 'EXTENSION_HAS_NO_CONNECTOR', 'Unprocessable Content')
    return { version: release.version, connector: release.connector }
  }

  async function probeJson(packageId: string, input: JsonConnectionInput) {
    const installed = await installedConnector(packageId)
    const result = await json.probe(input, installed.connector, closing.signal)
    return { ...installed, result }
  }

  async function saveJson(packageId: string, request: JsonConnectionInput, audit: AuditActor, integrationId?: string) {
    const current = integrationId ? await readIntegrationConfiguration(pool, integrationId) : undefined
    if (current && (current.kind !== 'http-json' || !current.providerInstanceId || current.extensionId !== packageId
      || current.endpoint !== request.endpoint || current.allowPrivateEndpoint !== request.allowPrivateEndpoint)) {
      throw new V1Problem(409, 'PROVIDER_CHANGED', 'Conflict')
    }
    // Editing without a token keeps the stored one. It is only reused for the same endpoint, which the check above enforces.
    const input = current && integrationId && request.token === undefined && current.secretEnvelope
      ? { ...request, token: (JSON.parse(cipher.open(integrationId, current.secretEnvelope)) as string | null) ?? undefined }
      : request
    const { version, result } = await probeJson(packageId, input)
    if (result.result !== 'ready') throw new V1Problem(422, 'CONNECTOR_TEST_FAILED', 'Unprocessable Content')
    const credential = JSON.stringify(input.token ?? null)
    const integration = await inV1Transaction(pool, async db => {
      await lockExtensions(db)
      if ((await getExtension(db, packageId)).activeVersion !== version) throw new V1Problem(409, 'EXTENSION_VERSION_CHANGED', 'Conflict')
      if (current && integrationId && current.providerInstanceId) {
        const updated = await replaceIntegrationConfiguration(db, integrationId, current.version, current.providerInstanceId,
          input.name, input.endpoint, cipher.seal(integrationId, credential), input.allowPrivateEndpoint)
        await recordAudit(db, audit, 'integration.update', [integrationId, packageId])
        return updated
      }
      const created = await createIntegration(db, cipher, { kind: 'http-json', name: input.name, endpoint: input.endpoint,
        credential, extensionId: packageId, allowPrivateEndpoint: input.allowPrivateEndpoint }, randomUUID())
      await recordAudit(db, audit, 'integration.create', [created.id, packageId])
      return created
    })
    changed(integration.id)
    if (integration.enabled) wake(integration.id)
    return integration
  }

  return {
    observations,
    markStale(id: string, generation: string, resourceId: string, capability: string) {
      if (observations.markStale(id, generation, resourceId, capability)) changed(id)
    },
    /** A media resource's cover art from its connection, or undefined when the connection can't serve it. */
    async artwork(id: string, generation: string, key: string, reference: string, signal: AbortSignal) {
      const connection = connected.get(id)
      if (!connection || connection.generation !== generation || closing.signal.aborted) return undefined
      return connection.session.fetchArtwork?.(key, reference, AbortSignal.any([signal, closing.signal]))
    },
    invoke(id: string, generation: string, invocation: AdapterV1Invocation, signal: AbortSignal): Promise<InvocationOutcome> {
      const connection = connected.get(id)
      const remaining = Date.parse(invocation.expiresAt) - Date.now()
      if (!connection || connection.generation !== generation || connection.pending.size >= 8
        || connection.pending.has(invocation.invocationId) || signal.aborted || remaining <= 0 || closing.signal.aborted) {
        return Promise.resolve('unavailable')
      }
      return new Promise(resolve => {
        const interrupt = () => finish('unknown')
        const timer = setTimeout(interrupt, remaining)
        const finish = (outcome: InvocationOutcome) => {
          clearTimeout(timer)
          signal.removeEventListener('abort', interrupt)
          connection.pending.delete(invocation.invocationId)
          resolve(outcome)
        }
        signal.addEventListener('abort', interrupt, { once: true })
        connection.pending.set(invocation.invocationId, finish)
        if (!connection.session.invoke(invocation)) finish('unavailable')
      })
    },
    subscribe(listener: (integrationId: string) => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    async start() {
      for (const id of await resetIntegrations(pool)) wake(id)
    },
    async close() {
      closing.abort()
      for (const worker of workers.values()) worker.wake?.abort()
      await Promise.all([...probes, ...[...workers.values()].map(worker => worker.done)])
    },
    async testJson(packageId: string, input: JsonConnectionInput) {
      return (await probeJson(packageId, input)).result
    },
    async configureJson(packageId: string, input: JsonConnectionInput, audit: AuditActor, integrationId?: string) {
      return saveJson(packageId, input, audit, integrationId)
    },
    refreshExtension(integrationIds: string[]) {
      for (const id of integrationIds) {
        changed(id)
        wake(id)
      }
    },
    /** Dropped reports and events for a connection since the server started. */
    rejectedReports(id: string) {
      return rejected.get(id) ?? 0
    },
    sensorsOmitted(id: string) {
      return omittedSensors.get(id)
    },
    async test(input: ExternalEnrollment) {
      const { result, capabilities } = await probeCandidate(input)
      return { result, capabilities }
    },
    /** Home Assistant and external adapters start with device control on (ADR-025) unless the Owner turns it off. */
    async create(input: ExternalEnrollment, audit: AuditActor, allowDeviceControl = true) {
      const providerInstanceId = await requireTestedProvider(input)
      const created = await inV1Transaction(pool, async db => {
        if (input.extensionId) {
          await lockExtensions(db)
          await getExtension(db, input.extensionId)
        }
        const integration = await createIntegration(db, cipher, input, providerInstanceId)
        await recordAudit(db, audit, 'integration.create', input.extensionId ? [integration.id, input.extensionId] : [integration.id])
        if (!allowDeviceControl) return integration
        const writable = await setIntegrationWritePolicy(db, integration.id, true)
        await recordAudit(db, audit, 'integration.write.enable', [integration.id])
        return writable
      })
      wake(created.id)
      return created
    },
    async update(id: string, input: IntegrationConfiguration, audit: AuditActor) {
      return reconfigure(id, await readIntegrationConfiguration(pool, id), input, audit, 'integration.update')
    },
    async rotate(id: string, credential: string, audit: AuditActor) {
      const current = await readIntegrationConfiguration(pool, id)
      if (current.kind === 'http-json') throw new V1Problem(409, 'CONNECTOR_CONFIGURATION_REQUIRED', 'Conflict')
      if (current.kind === calendarSetsKind) throw new V1Problem(409, 'INTEGRATION_BUILT_IN', 'Conflict')
      return reconfigure(id, current, { name: current.name, endpoint: current.endpoint, kind: current.kind, credential },
        audit, 'integration.credential')
    },
    /** Owner-made calendar sets. Each change restarts the calendar-sets connection, so its catalog and reports follow. */
    calendarSets: {
      list: () => listCalendarSets(pool, readCalendar),
      sources: () => listCalendarSources(pool),
      async save(input: CalendarSetInput, audit: AuditActor, setId?: string) {
        const saved = await inV1Transaction(pool, async db => {
          const result = setId ? await updateCalendarSet(db, cipher, setId, input) : await createCalendarSet(db, cipher, input)
          await recordAudit(db, audit, setId ? 'calendar-set.update' : 'calendar-set.create', [result.id])
          return result
        })
        changed(saved.integrationId)
        wake(saved.integrationId)
        return saved.id
      },
      async remove(setId: string, audit: AuditActor) {
        const removed = await auditedChange(pool, audit, 'calendar-set.delete', [setId], db => deleteCalendarSet(db, cipher, setId))
        changed(removed.integrationId)
        wake(removed.integrationId)
      },
    },
    async reconnect(id: string, audit: AuditActor) {
      await auditedChange(pool, audit, 'integration.reconnect', [id], db => requestIntegrationReconnect(db, id))
      changed(id)
      wake(id)
    },
    async retire(id: string, audit: AuditActor) {
      await auditedChange(pool, audit, 'integration.retire', [id], db => retireIntegration(db, id))
      observations.forget(id)
      rejected.delete(id)
      omittedSensors.delete(id)
      changed(id)
      wake(id)
    },
    async setEnabled(id: string, enabled: boolean, audit: AuditActor) {
      const result = await inV1Transaction(pool, async db => {
        const change = await setIntegrationEnabled(db, id, enabled)
        if (change.changed) await recordAudit(db, audit, enabled ? 'integration.enable' : 'integration.disable', [id])
        return change
      })
      if (result.changed) {
        changed(id)
        wake(id)
      }
      return result.integration
    },
  }
}
