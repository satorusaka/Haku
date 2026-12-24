import { providerFrameBytes, providerFrameSchema, providerMaxResources, v2ReportValidator, v2StandardCapabilities } from '@haku/contracts'
import type { ProviderFrame, ProviderResource, V2CapabilityRegistry } from '@haku/contracts'

type CatalogFrame = Extract<ProviderFrame, { type: 'catalog' }>
type ObservationFrame = Extract<ProviderFrame, { type: 'observations' }>
type CatalogUpdate = { type: 'catalog.complete'; snapshotId: string; seq: number; resources: ProviderResource[]; resourcesOmitted?: number }
type IngressUpdate = Exclude<ProviderFrame, CatalogFrame | ObservationFrame>
  | (ObservationFrame & { baseline: boolean }) | CatalogUpdate | null

export class ProviderProtocolError extends Error {}

function parseFrame(input: Record<string, unknown>): ProviderFrame {
  if (Buffer.byteLength(JSON.stringify(input)) > providerFrameBytes) throw new ProviderProtocolError('Provider frame exceeds the size limit.')
  const frame = providerFrameSchema.safeParse(input)
  if (!frame.success) throw new ProviderProtocolError('Provider frame does not match its schema.')
  return frame.data
}

/**
 * Checks what an extension's module reports before Haku keeps any of it. A ProviderProtocolError ends the session.
 * `capabilities` are the ones this connection may serve: the standard ones and those of the extension it is linked to.
 * The connection serves those its ready frame lists; other advertised capabilities, such as unknown versions or those of
 * another extension, are unsupported and their resources, reports and events are left out. A report or event that
 * doesn't match its capability's schema is dropped and counted with `onRejected`, which hears what was wrong; the connection stays open.
 */
export function createProviderIngress(
  capabilities: V2CapabilityRegistry = v2StandardCapabilities, onRejected: (count: number, problems: string[]) => void = () => {},
) {
  let lastSequence = 0
  let advertised: Set<string> | undefined
  let supported = new Set<string>()
  const validators = new Map<string, ReturnType<typeof v2ReportValidator>>()
  /** What is wrong with a report, or undefined when it matches its capability. */
  function reportProblem(key: string, capability: string, value: unknown) {
    let validator = validators.get(capability)
    if (!validator) {
      validator = v2ReportValidator(capabilities[capability])
      validators.set(capability, validator)
    }
    const checked = validator.safeParse(value)
    if (checked.success) return undefined
    const [issue] = checked.error.issues
    return `${capability} for ${key}${issue?.path.length ? ` at ${issue.path.join('.')}` : ''}: ${issue?.message ?? 'doesn’t match its capability.'}`
  }
  let snapshotId: string | undefined
  let nextBatch = 0
  let stage: 'catalog' | 'baseline' | 'live' = 'catalog'
  const resources = new Map<string, ProviderResource>()

  function requireAdvertised(entries: ProviderResource[]) {
    if (entries.some(entry => entry.capabilities.some(id => !advertised?.has(id)))) {
      throw new ProviderProtocolError('Resource uses a capability the provider has not advertised.')
    }
  }

  /** The resources as Haku records them: supported capabilities only, and none without one. */
  function served(entries: ProviderResource[]) {
    return entries.map(entry => ({ ...entry, capabilities: entry.capabilities.filter(id => supported.has(id)) }))
      .filter(entry => entry.capabilities.length)
  }

  function requireKnown(key: string, capability: ProviderResource['capabilities'][number]) {
    if (!resources.get(key)?.capabilities.includes(capability)) throw new ProviderProtocolError('Observation refers to an unknown resource capability.')
  }

  function collect(frame: CatalogFrame): CatalogUpdate | null {
    if (stage !== 'catalog' || (snapshotId && frame.snapshotId !== snapshotId) || frame.batch !== nextBatch) {
      throw new ProviderProtocolError('Catalog batches must form one complete ordered snapshot.')
    }
    if (!frame.final && !frame.resources.length) throw new ProviderProtocolError('A nonfinal catalog batch must contain resources.')
    if (resources.size + frame.resources.length > providerMaxResources) {
      throw new ProviderProtocolError('Catalog exceeds the resource limit.')
    }
    requireAdvertised(frame.resources)
    const keys = new Set(frame.resources.map(resource => resource.key))
    if (keys.size !== frame.resources.length || [...keys].some(key => resources.has(key))) {
      throw new ProviderProtocolError('Catalog contains duplicate resource keys.')
    }
    for (const resource of frame.resources) resources.set(resource.key, resource)
    snapshotId = frame.snapshotId
    nextBatch++
    if (!frame.final) return null
    stage = 'baseline'
    return { type: 'catalog.complete', snapshotId, seq: frame.seq, resources: served([...resources.values()]) }
  }

  function process(frame: ProviderFrame): IngressUpdate {
    if (frame.type === 'ready') {
      if (advertised) throw new ProviderProtocolError('Only one ready frame is allowed per connection.')
      advertised = new Set(frame.capabilities)
      supported = new Set(frame.capabilities.filter(id => Object.hasOwn(capabilities, id)))
      return { ...frame, capabilities: [...supported] }
    }
    if (!advertised) throw new ProviderProtocolError('The first frame must be ready.')
    switch (frame.type) {
      case 'catalog':
        return collect(frame)
      case 'observations':
        if (stage === 'catalog') throw new ProviderProtocolError('Observations require a complete catalog.')
        for (const observation of frame.observations) requireKnown(observation.key, observation.capability)
        {
          const relevant = frame.observations.filter(item => supported.has(item.capability))
          const problems: string[] = []
          const accepted = relevant.filter(item => {
            const problem = item.value === null ? undefined : reportProblem(item.key, item.capability, item.value)
            if (problem) problems.push(problem)
            return !problem
          })
          if (problems.length) onRejected(problems.length, problems)
          return { ...frame, observations: accepted, baseline: stage === 'baseline' }
        }
      case 'baseline.end':
        if (stage !== 'baseline' || frame.snapshotId !== snapshotId) throw new ProviderProtocolError('Baseline must match the completed catalog snapshot.')
        stage = 'live'
        break
      case 'resources.changed': {
        if (stage !== 'live') throw new ProviderProtocolError('Resource changes require a complete baseline.')
        const keys = new Set([...frame.upserts.map(resource => resource.key), ...frame.retiredKeys])
        if (keys.size !== frame.upserts.length + frame.retiredKeys.length) throw new ProviderProtocolError('Catalog update contains duplicate resource keys.')
        const remaining = resources.size - [...keys].filter(key => resources.has(key)).length
        if (remaining + frame.upserts.length > providerMaxResources) throw new ProviderProtocolError('Catalog exceeds the resource limit.')
        requireAdvertised(frame.upserts)
        for (const key of frame.retiredKeys) resources.delete(key)
        for (const resource of frame.upserts) resources.set(resource.key, resource)
        const upserts = served(frame.upserts)
        const unserved = frame.upserts.filter(resource => !upserts.some(item => item.key === resource.key)).map(resource => resource.key)
        return { ...frame, upserts, retiredKeys: [...frame.retiredKeys, ...unserved] }
      }
      case 'event':
        if (stage !== 'live') throw new ProviderProtocolError('Events require a complete baseline.')
        requireKnown(frame.key, frame.capability)
        if (!supported.has(frame.capability)) return null
        {
          const problem = reportProblem(frame.key, frame.capability, frame.value)
          if (problem) {
            onRejected(1, [problem])
            return null
          }
        }
        break
      case 'result':
        if (stage !== 'live') throw new ProviderProtocolError('Results require a complete baseline.')
        break
    }
    return frame
  }

  return {
    accept(input: Record<string, unknown>): IngressUpdate {
      const frame = parseFrame({ ...input, seq: lastSequence + 1 })
      const update = process(frame)
      lastSequence = frame.seq
      return update
    },
  }
}
