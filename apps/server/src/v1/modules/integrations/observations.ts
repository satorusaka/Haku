import type { AdapterV1FromAdapter } from '@haku/contracts'

export type ProviderObservation = Extract<AdapterV1FromAdapter, { type: 'observations' }>['observations'][number]
export type InputObservation = {
  availability: 'ready' | 'stale' | 'unavailable'
  value: ProviderObservation['value']
  receivedAt: string | null
}
export type CatalogResourceIdentity = { id: string; key: string; capabilities: string[] }
type Report = { value: ProviderObservation['value']; generation: string; sourceTime: string; receivedAt: string; acceptedAt: number }
type Source = { generation: string; connected: boolean; byKey: Map<string, CatalogResourceIdentity>; reports: Map<string, Map<string, Report>> }
const freshnessMs = 60000
const unavailable: InputObservation = { availability: 'unavailable', receivedAt: null, value: null }

function chronologicalTime(value: string) {
  const utc = new Date(value).toISOString().slice(0, -1)
  const fraction = value.match(/\.(\d+)/)?.[1] ?? ''
  return utc + fraction.padEnd(9, '0').slice(3, 9)
}

export function createObservationCache(monotonic = () => performance.now(), wallClock = () => new Date()) {
  const sources = new Map<string, Source>()
  return {
    begin(integrationId: string, generation: string) {
      const reports = sources.get(integrationId)?.reports ?? new Map<string, Map<string, Report>>()
      sources.set(integrationId, { generation, connected: false, byKey: new Map(), reports })
    },
    setConnected(integrationId: string, generation: string, connected: boolean) {
      const source = sources.get(integrationId)
      if (source?.generation !== generation) return
      source.connected = connected
      if (connected) {
        for (const reports of source.reports.values()) {
          for (const [capability, report] of reports) {
            if (report.generation !== generation) reports.delete(capability)
          }
        }
      }
    },
    setCatalog(integrationId: string, generation: string, entries: CatalogResourceIdentity[]) {
      const source = sources.get(integrationId)
      if (!source || source.generation !== generation) return
      source.byKey = new Map(entries.map(entry => [entry.key, entry]))
      const byId = new Map(entries.map(entry => [entry.id, entry]))
      for (const [resourceId, reports] of source.reports) {
        const entry = byId.get(resourceId)
        if (!entry) source.reports.delete(resourceId)
        else for (const capability of reports.keys()) if (!entry.capabilities.includes(capability)) reports.delete(capability)
      }
    },
    record(integrationId: string, generation: string, observations: ProviderObservation[]) {
      const source = sources.get(integrationId)
      if (!source || source.generation !== generation || !observations.length) return
      const acceptedAt = monotonic()
      const receivedAt = wallClock().toISOString()
      for (const observation of observations) {
        const identity = source.byKey.get(observation.key)
        if (!identity || !identity.capabilities.includes(observation.capability)) continue
        const reports = source.reports.get(identity.id) ?? new Map<string, Report>()
        const previous = reports.get(observation.capability)
        const sourceTime = chronologicalTime(observation.reportedAt)
        if (previous?.generation === generation && sourceTime < previous.sourceTime) continue
        reports.set(observation.capability, { value: observation.value, generation, sourceTime, receivedAt, acceptedAt })
        source.reports.set(identity.id, reports)
      }
    },
    read(integrationId: string, generation: string | null, resourceId: string, capability: string, connected: boolean): InputObservation {
      const source = sources.get(integrationId)
      const report = source?.reports.get(resourceId)?.get(capability)
      if (!report) return unavailable
      if (report.value === null) return { ...unavailable, receivedAt: report.receivedAt }
      const fresh = connected && source?.connected && generation === source.generation && report.generation === generation
        && monotonic() - report.acceptedAt < freshnessMs
      return { availability: fresh ? 'ready' : 'stale', value: report.value, receivedAt: report.receivedAt }
    },
    forget(integrationId: string) {
      sources.delete(integrationId)
    },
  }
}

export type ObservationCache = ReturnType<typeof createObservationCache>
