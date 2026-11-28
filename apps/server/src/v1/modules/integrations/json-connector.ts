import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { adapterV1BatchSize, adapterV1ResourceSchema, extensionLabelSchema } from '@haku/contracts'
import type { AdapterV1Resource, V1JsonConnector } from '@haku/contracts'
import { z } from 'zod'
import { HttpReadError, readHttpJson } from './bounded-http.ts'
import type { SocketOptions } from './adapter-socket.ts'
import type { AdapterSessionOutcome, AdapterSessionUpdate } from './external-session.ts'
import type { ProviderObservation } from './observations.ts'

export const jsonConnectionInput = z.strictObject({
  name: extensionLabelSchema.trim().min(1),
  endpoint: z.string().max(2048).refine(value => {
    if (/[\p{Cc}\s]/u.test(value)) return false
    const url = URL.parse(value)
    return Boolean(url?.hostname && ['http:', 'https:'].includes(url.protocol)
      && !url.username && !url.password && !url.search && !url.hash)
  }).transform(value => new URL(value).href),
  allowPrivateEndpoint: z.boolean().default(false),
  token: z.string().min(1).max(2048).regex(/^[A-Za-z0-9._~+/-]+={0,2}$/).optional(),
})

export type JsonConnectionInput = z.infer<typeof jsonConnectionInput>
type Destination = Pick<JsonConnectionInput, 'endpoint' | 'allowPrivateEndpoint' | 'token'>
const capability = 'sensor.number.v1' as const
const divisors = { identity: 1, bytesToGiB: 1024 ** 3, millisecondsToSeconds: 1000 } as const
/** How many values a successful test shows (K13). */
export const jsonPreviewLimit = 5

function select(root: unknown, path: (string | number)[]) {
  let value = root
  for (const key of path) {
    if (!value || typeof value !== 'object' || Array.isArray(value) !== (typeof key === 'number') || !Object.hasOwn(value, key)) return undefined
    value = (value as Record<string | number, unknown>)[key]
  }
  return value
}

export function mapJsonObservations(input: unknown, connector: V1JsonConnector, timestamp: string) {
  const { mapping } = connector
  const resources: AdapterV1Resource[] = []
  const observations: ProviderObservation[] = []
  const seen = new Set<string>()
  const rows = mapping.type === 'single' ? [input] : select(input, mapping.list)
  if (!Array.isArray(rows) || rows.length > 100) throw new HttpReadError('incompatible')
  for (const row of rows) {
    const sourceKey = mapping.type === 'single' ? mapping.key : select(row, mapping.key)
    const key = typeof sourceKey === 'number' && Number.isSafeInteger(sourceKey) ? String(sourceKey) : sourceKey
    const label = mapping.type === 'list' && mapping.labelField ? select(row, mapping.labelField) : mapping.label
    const definition = adapterV1ResourceSchema.safeParse({ key, label, capabilities: [capability] })
    if (!definition.success || seen.has(definition.data.key)) throw new HttpReadError('incompatible')

    const raw = select(row, mapping.value)
    if (raw !== null && (typeof raw !== 'number' || !Number.isFinite(raw))) throw new HttpReadError('incompatible')
    const unit = mapping.unit ?? (mapping.conversion === 'bytesToGiB' ? 'GiB' : mapping.conversion === 'millisecondsToSeconds' ? 's' : undefined)
    const value = raw === null ? null : { value: raw / divisors[mapping.conversion], ...(unit !== undefined ? { unit } : {}) }

    seen.add(definition.data.key)
    resources.push(definition.data)
    observations.push({
      key: definition.data.key, capability, value, reportedAt: timestamp, availability: value === null ? 'unavailable' : 'ready',
    })
  }
  return { resources, observations }
}

export function createJsonConnectorTransport(socketOptions?: SocketOptions) {
  let pending = 0

  async function poll(input: Destination, connector: V1JsonConnector, signal: AbortSignal) {
    // The integration limit caps concurrent requests, including probes. There is one poll per connection.
    if (pending >= 16) throw new HttpReadError('unreachable')
    pending++
    try {
      const data = await readHttpJson(new URL(input.endpoint), {
        limit: 256 * 1024, privateEndpoint: input.allowPrivateEndpoint, signal, socketOptions,
        headers: input.token ? { Authorization: 'Bearer ' + input.token } : undefined,
      })
      return mapJsonObservations(data, connector, new Date().toISOString())
    } finally { pending-- }
  }

  return {
    async probe(input: Destination, connector: V1JsonConnector, signal: AbortSignal) {
      try {
        const { resources, observations } = await poll(input, connector, signal)
        const preview = resources.slice(0, jsonPreviewLimit).map((resource, index) => {
          const value = observations[index]?.value as { value: number; unit?: string } | null | undefined
          return { key: resource.key, label: resource.label, value: value?.value ?? null, ...(value?.unit !== undefined ? { unit: value.unit } : {}) }
        })
        return { result: 'ready', resourceCount: resources.length, preview } as const
      } catch (error) {
        const cause = error instanceof HttpReadError ? error : undefined
        const result = cause?.status === 401 || cause?.status === 403 ? 'invalidCredentials'
          : cause?.code === 'incompatible' ? 'incompatible'
          : cause?.code === 'restrictedEndpoint' ? 'restrictedEndpoint' : 'unreachable'
        return { result, resourceCount: 0, preview: [] } as const
      }
    },
    connect(input: Destination, connector: V1JsonConnector, providerInstanceId: string, generation: string,
      onUpdate: (update: AdapterSessionUpdate, signal: AbortSignal) => Promise<void>) {
      const lifetime = new AbortController()
      const signal = lifetime.signal
      const emit = (update: AdapterSessionUpdate) => {
        signal.throwIfAborted()
        return onUpdate(update, signal)
      }
      const closed = (async (): Promise<AdapterSessionOutcome> => {
        try {
          let last: Map<string, AdapterV1Resource> | undefined
          let seq = 0
          const snapshotId = randomUUID()
          const frame = () => ({ v: 1 as const, generation, seq: ++seq })
          await emit({ ...frame(), type: 'ready', major: 1, adapterName: 'Haku HTTP JSON', adapterVersion: '1',
            providerInstanceId, capabilities: [capability] })
          while (!signal.aborted) {
            const { resources, observations } = await poll(input, connector, signal)
            const current = new Map(resources.map(resource => [resource.key, resource]))
            if (!last) await emit({ type: 'catalog.complete', snapshotId, seq: ++seq, resources })
            else {
              const removed = [...last.keys()].filter(key => !current.has(key))
              const changed = resources.filter(resource => last?.get(resource.key)?.label !== resource.label)
              for (let index = 0; index < removed.length; index += adapterV1BatchSize) {
                await emit({ ...frame(), type: 'resources.changed', upserts: [], retiredKeys: removed.slice(index, index + adapterV1BatchSize) })
              }
              for (let index = 0; index < changed.length; index += adapterV1BatchSize) {
                await emit({ ...frame(), type: 'resources.changed', upserts: changed.slice(index, index + adapterV1BatchSize), retiredKeys: [] })
              }
            }
            last = current
            await emit({ ...frame(), type: 'observations', baseline: false, observations })
            await emit({ ...frame(), type: 'baseline.end', snapshotId })
            await sleep(connector.pollSeconds * 1000, undefined, { signal })
          }
          return 'stopped'
        } catch (error) {
          if (signal.aborted) return 'stopped'
          if (error instanceof HttpReadError) {
            if (error.status === 401 || error.status === 403) return 'invalidCredentials'
            if (error.code === 'restrictedEndpoint') return 'incompatible'
          }
          return 'offline'
        }
      })()
      return { closed, invoke: () => false, close: () => lifetime.abort() }
    },
  }
}
