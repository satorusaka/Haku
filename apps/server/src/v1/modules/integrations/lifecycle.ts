import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { adapterV1CapabilitySchema } from '@haku/contracts'
import type { Pool } from 'pg'
import { inV1Transaction } from '../../database.ts'
import { V1Problem } from '../../problem.ts'
import { AdapterProtocolError } from './adapter-ingress.ts'
import { AdapterEndpointError } from './adapter-socket.ts'
import { applyResourceChanges, beginCatalogConnection, replaceResourceCatalog } from './catalog.ts'
import type { IntegrationConfiguration } from './catalog.ts'
import { integrationCredentialCipher } from './credentials.ts'
import { connectExternalAdapter } from './external-session.ts'
import { createIntegration, recordIntegrationStatus, resetExternalIntegrations, setIntegrationEnabled } from './lifecycle-store.ts'
import type { Status } from './lifecycle-store.ts'

type SocketOptions = Parameters<typeof connectExternalAdapter>[2]
type Session = Awaited<ReturnType<typeof connectExternalAdapter>>
type Worker = { interrupted: boolean; wake?: AbortController; done?: Promise<void> }
type Probe = { result: 'ready' | 'unreachable' | 'invalidCredentials' | 'incompatible'; capabilities: string[] }
const maximumProbes = 2
const probeDeadlineMs = 8000

function failure(error: unknown): 'offline' | 'incompatible' {
  return error instanceof AdapterEndpointError && error.reason !== 'unreachable' ? 'incompatible' : 'offline'
}

export function createIntegrationLifecycle(pool: Pool, key: Buffer, socketOptions?: SocketOptions, reportFailure = () => {}) {
  const cipher = integrationCredentialCipher(key)
  const workers = new Map<string, Worker>()
  const probes = new Set<Promise<Probe>>()
  const closing = new AbortController()

  async function attempt(id: string, signal: AbortSignal) {
    const stored = await inV1Transaction(pool, db => beginCatalogConnection(db, cipher, id))
    if (!stored || stored.kind !== 'external' || signal.aborted) return null
    const { generation } = stored
    let reachedBaseline = false
    let status: Status
    try {
      const session = await connectExternalAdapter({ integrationId: id, ...stored }, async (update, sessionSignal) => {
        if (signal.aborted || sessionSignal.aborted) throw new Error('Integration was interrupted.')
        let current = true
        if (update.type === 'ready' && !update.capabilities.some(id => adapterV1CapabilitySchema.safeParse(id).success)) {
          throw new AdapterProtocolError('Adapter advertises no supported capabilities.')
        } else if (update.type === 'catalog.complete') {
          current = await inV1Transaction(pool, db => replaceResourceCatalog(db, id, generation, update.seq, update.resources))
        } else if (update.type === 'resources.changed') {
          const { upserts, retiredKeys } = update
          current = await inV1Transaction(pool, db => applyResourceChanges(db, id, generation, update.seq, { upserts, retiredKeys }))
        } else if (update.type === 'baseline.end') {
          current = await recordIntegrationStatus(pool, id, generation, 'ready')
          reachedBaseline = current
        }
        if (!current) throw new Error('Integration generation was replaced.')
      }, socketOptions)
      if (signal.aborted) session.close()
      else signal.addEventListener('abort', session.close, { once: true })
      const outcome = await session.closed
      signal.removeEventListener('abort', session.close)
      status = outcome === 'invalidCredentials' || outcome === 'incompatible' ? outcome : 'offline'
    } catch (error) {
      status = failure(error)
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

  async function testConnection(input: IntegrationConfiguration): Promise<Probe> {
    const { kind, endpoint, credential } = input
    if (kind !== 'external') return { result: 'incompatible', capabilities: [] }
    let capabilityIds: string[] = []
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
      session = await connectExternalAdapter({ endpoint, credential, integrationId: randomUUID(), generation: randomUUID() }, async update => {
        if (update.type === 'ready') capabilityIds = update.capabilities.filter(id => adapterV1CapabilitySchema.safeParse(id).success)
        if (update.type === 'baseline.end') {
          resolveBaseline({ result: capabilityIds.length ? 'ready' : 'incompatible', capabilities: capabilityIds })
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

  function test(input: IntegrationConfiguration) {
    if (closing.signal.aborted) throw new V1Problem(503, 'UNAVAILABLE', 'Service Unavailable')
    if (probes.size >= maximumProbes) throw new V1Problem(429, 'TRY_LATER', 'Too Many Requests', 1)
    const probe = testConnection(input).finally(() => { probes.delete(probe) })
    probes.add(probe)
    return probe
  }

  return {
    async start() {
      for (const id of await resetExternalIntegrations(pool)) wake(id)
    },
    async close() {
      closing.abort()
      for (const worker of workers.values()) worker.wake?.abort()
      await Promise.all([...probes, ...[...workers.values()].map(worker => worker.done)])
    },
    test,
    async create(input: IntegrationConfiguration) {
      const { result } = await test(input)
      if (closing.signal.aborted) throw new V1Problem(503, 'UNAVAILABLE', 'Service Unavailable')
      if (result !== 'ready') throw new V1Problem(422, 'INTEGRATION_TEST_FAILED', 'Unprocessable Content')
      const created = await inV1Transaction(pool, db => createIntegration(db, cipher, input))
      wake(created.id)
      return created
    },
    async setEnabled(id: string, enabled: boolean) {
      const { integration, changed } = await inV1Transaction(pool, db => setIntegrationEnabled(db, id, enabled))
      if (changed && integration.kind === 'external') wake(id)
      return integration
    },
  }
}
