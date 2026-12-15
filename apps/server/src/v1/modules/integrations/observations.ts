import type { AdapterV1FromAdapter, V1RuntimeInputState } from '@haku/contracts'

export type ProviderObservation = Extract<AdapterV1FromAdapter, { type: 'observations' }>['observations'][number]
export type CatalogResourceIdentity = { id: string; key: string; capabilities: string[] }
type Report = { value: ProviderObservation['value']; generation: string; sourceTime: string; receivedAt: string; acceptedAt: number; version: number }
type Source = { generation: string; connected: boolean; byKey: Map<string, CatalogResourceIdentity>; reports: Map<string, Map<string, Report>> }
const freshnessMs = 60000
export const unavailableObservation: V1RuntimeInputState = { availability: 'unavailable', receivedAt: null, value: null }

function chronologicalTime(value: string) {
  const utc = new Date(value).toISOString().slice(0, -1)
  const fraction = value.match(/\.(\d+)/)?.[1] ?? ''
  return utc + fraction.padEnd(9, '0').slice(3, 9)
}

export function createObservationCache(monotonic = () => performance.now(), wallClock = () => new Date()) {
  const sources = new Map<string, Source>()
  let version = 0

  function current(integrationId: string, generation: string | null, resourceId: string, capability: string, connected: boolean) {
    const source = sources.get(integrationId)
    const report = source?.reports.get(resourceId)?.get(capability)
    const fresh = report && connected && source?.connected && generation === source.generation && report.generation === generation
      && monotonic() - report.acceptedAt < freshnessMs
    return { report, fresh }
  }

  function read(integrationId: string, generation: string | null, resourceId: string, capability: string, connected: boolean): V1RuntimeInputState {
    const { report, fresh } = current(integrationId, generation, resourceId, capability, connected)
    if (!report) return unavailableObservation
    if (report.value === null) return { ...unavailableObservation, receivedAt: report.receivedAt }
    return { availability: fresh ? 'ready' : 'stale', value: report.value, receivedAt: report.receivedAt }
  }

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
      if (!source || source.generation !== generation || !observations.length) return false
      const acceptedAt = monotonic()
      const receivedAt = wallClock().toISOString()
      let recorded = false
      for (const observation of observations) {
        const identity = source.byKey.get(observation.key)
        if (!identity || !identity.capabilities.includes(observation.capability)) continue
        const reports = source.reports.get(identity.id) ?? new Map<string, Report>()
        const previous = reports.get(observation.capability)
        const sourceTime = chronologicalTime(observation.reportedAt)
        if (previous?.generation === generation && sourceTime < previous.sourceTime) continue
        const observationVersion = previous?.generation === generation && sourceTime === previous.sourceTime ? previous.version : ++version
        reports.set(observation.capability, { value: observation.value, generation, sourceTime, receivedAt, acceptedAt, version: observationVersion })
        source.reports.set(identity.id, reports)
        recorded = true
      }
      return recorded
    },
    read,
    /** The report of one capability on a resource, from whichever connection supplies it (v3 publish measurement). */
    readResource(resourceId: string, capability: string): V1RuntimeInputState {
      for (const [integrationId, source] of sources) {
        if (source.reports.has(resourceId)) return read(integrationId, source.generation, resourceId, capability, source.connected)
      }
      return unavailableObservation
    },
    /** The fresh report of one capability on a connected resource, for command checks; undefined when stale or absent. */
    readFresh(integrationId: string, generation: string, resourceId: string, capability: string) {
      const { fresh, report } = current(integrationId, generation, resourceId, capability, true)
      if (!fresh || !report?.value) return undefined
      return { version: report.version, value: report.value as unknown, receivedAt: Date.parse(report.receivedAt) }
    },
    /** Marks a capability's report stale after a command whose outcome is unknown. */
    markStale(integrationId: string, generation: string, resourceId: string, capability: string) {
      const { fresh, report } = current(integrationId, generation, resourceId, capability, true)
      if (!fresh || !report) return false
      report.acceptedAt = -Infinity
      return true
    },
    forget(integrationId: string) {
      sources.delete(integrationId)
    },
  }
}

export type ObservationCache = ReturnType<typeof createObservationCache>
