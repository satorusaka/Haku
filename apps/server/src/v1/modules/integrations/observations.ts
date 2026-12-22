import type { ProviderFrame, V1RuntimeInputState } from '@haku/contracts'

export type ProviderObservation = Extract<ProviderFrame, { type: 'observations' }>['observations'][number]
export type CatalogResourceIdentity = { id: string; key: string; capabilities: string[] }
type Report = { value: ProviderObservation['value']; generation: string; sourceTime: string; receivedAt: string; acceptedAt: number; version: number }
type Source = { generation: string; connected: boolean; freshMs: number; byKey: Map<string, CatalogResourceIdentity>; reports: Map<string, Map<string, Report>> }
/** How long a report may be late before it is stale. */
const graceMs = 60000
export const unavailableObservation = { availability: 'unavailable', receivedAt: null, value: null } as const satisfies V1RuntimeInputState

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
      && monotonic() - report.acceptedAt < source.freshMs
    return { report, fresh }
  }

  function read(integrationId: string, generation: string | null, resourceId: string, capability: string, connected: boolean): V1RuntimeInputState {
    const { report, fresh } = current(integrationId, generation, resourceId, capability, connected)
    if (!report) return unavailableObservation
    if (report.value === null) return { availability: 'unavailable', value: null, receivedAt: report.receivedAt }
    return { availability: fresh ? 'ready' : 'stale', value: report.value, receivedAt: report.receivedAt }
  }

  return {
    /** `refreshMs` is how often the provider reports on its own schedule; without one, a report lasts a minute. */
    begin(integrationId: string, generation: string, refreshMs = 0) {
      const reports = sources.get(integrationId)?.reports ?? new Map<string, Map<string, Report>>()
      sources.set(integrationId, { generation, connected: false, freshMs: refreshMs + graceMs, byKey: new Map(), reports })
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
    /** Adds, changes and retires single resources, leaving the others alone. */
    changeCatalog(integrationId: string, generation: string, entries: CatalogResourceIdentity[], retiredKeys: string[]) {
      const source = sources.get(integrationId)
      if (!source || source.generation !== generation) return
      for (const key of retiredKeys) {
        const entry = source.byKey.get(key)
        if (!entry) continue
        source.byKey.delete(key)
        source.reports.delete(entry.id)
      }
      for (const entry of entries) {
        source.byKey.set(entry.key, entry)
        const reports = source.reports.get(entry.id)
        for (const capability of reports?.keys() ?? []) if (!entry.capabilities.includes(capability)) reports!.delete(capability)
      }
    },
    /** Keeps the newer reports and answers the resources whose reports it kept. */
    record(integrationId: string, generation: string, observations: ProviderObservation[]) {
      const source = sources.get(integrationId)
      const recorded = new Set<string>()
      if (!source || source.generation !== generation || !observations.length) return recorded
      const acceptedAt = monotonic()
      const receivedAt = wallClock().toISOString()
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
        recorded.add(identity.id)
      }
      return recorded
    },
    read,
    /** The latest report of one capability on a resource of the connection's generation, by its provider key. */
    latest(integrationId: string, generation: string, key: string, capability: string) {
      const source = sources.get(integrationId)
      const identity = source?.generation === generation ? source.byKey.get(key) : undefined
      if (!identity || !source?.connected) return undefined
      const report = source.reports.get(identity.id)?.get(capability)
      return report?.generation === generation ? report.value : undefined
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
