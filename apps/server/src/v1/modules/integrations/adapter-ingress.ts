import { adapterV1FrameBytes, adapterV1FromAdapterSchema, adapterV1MaxResources } from '@haku/contracts'
import type { AdapterV1FromAdapter, AdapterV1Resource } from '@haku/contracts'

type CatalogFrame = Extract<AdapterV1FromAdapter, { type: 'catalog' }>
type ObservationFrame = Extract<AdapterV1FromAdapter, { type: 'observations' }>
type CatalogUpdate = { type: 'catalog.complete'; snapshotId: string; seq: number; resources: AdapterV1Resource[] }
type IngressUpdate = Exclude<AdapterV1FromAdapter, CatalogFrame | ObservationFrame>
  | (ObservationFrame & { baseline: boolean }) | CatalogUpdate | null

export class AdapterProtocolError extends Error {
  readonly closeCode: 1008 | 1009

  constructor(message: string, closeCode: 1008 | 1009 = 1008) {
    super(message)
    this.closeCode = closeCode
  }
}

function parseFrame(data: Uint8Array): AdapterV1FromAdapter {
  if (data.byteLength > adapterV1FrameBytes) throw new AdapterProtocolError('Adapter frame exceeds the size limit.', 1009)
  let payload: unknown
  try {
    payload = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(data))
  } catch {
    throw new AdapterProtocolError('Adapter frame is not valid UTF-8 JSON.')
  }
  const frame = adapterV1FromAdapterSchema.safeParse(payload)
  if (!frame.success) throw new AdapterProtocolError('Adapter frame does not match the protocol.')
  return frame.data
}

// A transport must close this connection on an AdapterProtocolError and start a new generation.
export function createAdapterIngress(generation: string) {
  let lastSequence = 0
  let advertised: Set<string> | undefined
  let snapshotId: string | undefined
  let nextBatch = 0
  let stage: 'catalog' | 'baseline' | 'live' = 'catalog'
  const resources = new Map<string, AdapterV1Resource>()

  function requireAdvertised(entries: AdapterV1Resource[]) {
    if (entries.some(entry => entry.capabilities.some(id => !advertised?.has(id)))) {
      throw new AdapterProtocolError('Resource uses a capability the adapter has not advertised.')
    }
  }

  function requireKnown(key: string, capability: AdapterV1Resource['capabilities'][number]) {
    if (!resources.get(key)?.capabilities.includes(capability)) throw new AdapterProtocolError('Observation refers to an unknown resource capability.')
  }

  function collect(frame: CatalogFrame): CatalogUpdate | null {
    if (stage !== 'catalog' || (snapshotId && frame.snapshotId !== snapshotId) || frame.batch !== nextBatch) {
      throw new AdapterProtocolError('Catalog batches must form one complete ordered snapshot.')
    }
    if (!frame.final && !frame.resources.length) throw new AdapterProtocolError('A nonfinal catalog batch must contain resources.')
    if (resources.size + frame.resources.length > adapterV1MaxResources) {
      throw new AdapterProtocolError('Catalog exceeds the resource limit.', 1009)
    }
    requireAdvertised(frame.resources)
    const keys = new Set(frame.resources.map(resource => resource.key))
    if (keys.size !== frame.resources.length || [...keys].some(key => resources.has(key))) {
      throw new AdapterProtocolError('Catalog contains duplicate resource keys.')
    }
    for (const resource of frame.resources) resources.set(resource.key, resource)
    snapshotId = frame.snapshotId
    nextBatch++
    if (!frame.final) return null
    stage = 'baseline'
    return { type: 'catalog.complete', snapshotId, seq: frame.seq, resources: [...resources.values()] }
  }

  function process(frame: AdapterV1FromAdapter): IngressUpdate {
    if (frame.type === 'ready') {
      if (advertised) throw new AdapterProtocolError('Only one ready frame is allowed per connection.')
      advertised = new Set(frame.capabilities)
      return frame
    }
    if (!advertised) throw new AdapterProtocolError('The first adapter frame must be ready.')
    switch (frame.type) {
      case 'catalog':
        return collect(frame)
      case 'observations':
        if (stage === 'catalog') throw new AdapterProtocolError('Observations require a complete catalog.')
        for (const observation of frame.observations) requireKnown(observation.key, observation.capability)
        return { ...frame, baseline: stage === 'baseline' }
      case 'baseline.end':
        if (stage !== 'baseline' || frame.snapshotId !== snapshotId) throw new AdapterProtocolError('Baseline must match the completed catalog snapshot.')
        stage = 'live'
        break
      case 'resources.changed': {
        if (stage !== 'live') throw new AdapterProtocolError('Resource changes require a complete baseline.')
        const keys = new Set([...frame.upserts.map(resource => resource.key), ...frame.retiredKeys])
        if (keys.size !== frame.upserts.length + frame.retiredKeys.length) throw new AdapterProtocolError('Catalog update contains duplicate resource keys.')
        const remaining = resources.size - [...keys].filter(key => resources.has(key)).length
        if (remaining + frame.upserts.length > adapterV1MaxResources) throw new AdapterProtocolError('Catalog exceeds the resource limit.', 1009)
        requireAdvertised(frame.upserts)
        for (const key of frame.retiredKeys) resources.delete(key)
        for (const resource of frame.upserts) resources.set(resource.key, resource)
        break
      }
      case 'event':
        if (stage !== 'live') throw new AdapterProtocolError('Events require a complete baseline.')
        requireKnown(frame.key, frame.capability)
        break
      case 'result':
        if (stage !== 'live') throw new AdapterProtocolError('Results require a complete baseline.')
        break
    }
    return frame
  }

  return {
    accept(data: Uint8Array): IngressUpdate {
      const frame = parseFrame(data)
      if (frame.generation !== generation || frame.seq <= lastSequence) return null
      if (frame.seq !== lastSequence + 1) throw new AdapterProtocolError('Adapter message sequence has a gap.')
      const update = process(frame)
      lastSequence = frame.seq
      return update
    },
  }
}
