import { isDeepStrictEqual } from 'node:util'
import type { ProviderFrame, V1RuntimeInputState } from '@haku/contracts'

export type ProviderObservation = Extract<ProviderFrame, { type: 'observations' }>['observations'][number]
export type CatalogResourceIdentity = { id: string; key: string; capabilities: string[] }
type Report = { value: ProviderObservation['value']; generation: string; sourceTime: string; receivedAt: string; acceptedAt: number; epoch: number; version: number }
type Source = { generation: string; connected: boolean; freshMs: number; live?: { up: boolean; epoch: number }; followed?: { keys: Set<string>; ids: Set<string> }; byKey: Map<string, CatalogResourceIdentity>; reports: Map<string, Map<string, Report>> }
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
      && (source.live ? source.live.up && report.epoch === source.live.epoch : monotonic() - report.acceptedAt < source.freshMs)
    return { report, fresh }
  }

  function read(integrationId: string, generation: string | null, resourceId: string, capability: string, connected: boolean): V1RuntimeInputState {
    const { report, fresh } = current(integrationId, generation, resourceId, capability, connected)
    if (!report) return unavailableObservation
    if (report.value === null) return { availability: 'unavailable', value: null, receivedAt: report.receivedAt }
    return { availability: fresh ? 'ready' : 'stale', value: report.value, receivedAt: report.receivedAt }
  }

  return {
    /**
     * `refreshMs` is how often the provider reports on its own schedule; without one, a report lasts a minute.
     * With `live`, reports last as long as the provider's connection does instead (HAK-562); see setLive. With `used`,
     * only the resources it follows have any (HAK-564); see setFollowed.
     */
    begin(integrationId: string, generation: string, refreshMs = 0, live: boolean | 'used' = false) {
      const reports = sources.get(integrationId)?.reports ?? new Map<string, Map<string, Report>>()
      sources.set(integrationId, { generation, connected: false, freshMs: refreshMs + graceMs, ...(live ? { live: { up: false, epoch: 0 } } : {}), ...(live === 'used' ? { followed: { keys: new Set<string>(), ids: new Set<string>() } } : {}), byKey: new Map(), reports })
    },
    /** Whether a live provider's connection is up. Each time it comes up, only what is reported from then on is fresh. */
    setLive(integrationId: string, generation: string, up: boolean) {
      const source = sources.get(integrationId)
      if (source?.generation !== generation || !source.live) return
      source.live = { up, epoch: source.live.epoch + (up ? 1 : 0) }
    },
    /** The resources a provider that follows only what is in use follows now, by its keys. The others keep no report. */
    setFollowed(integrationId: string, generation: string, keys: Iterable<string>) {
      const source = sources.get(integrationId)
      if (source?.generation !== generation || !source.followed) return
      const followed = { keys: new Set(keys), ids: new Set<string>() }
      for (const { key, id } of source.byKey.values()) {
        if (followed.keys.has(key)) followed.ids.add(id)
        else source.reports.delete(id)
      }
      source.followed = followed
    },
    /** Whether a connected provider has no report of a resource only because nothing uses it. */
    idle(integrationId: string, generation: string | null, resourceId: string) {
      const source = sources.get(integrationId)
      return Boolean(source?.followed && source.connected && source.live?.up && source.generation === generation && !source.followed.ids.has(resourceId))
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
    /**
     * Keeps the newer reports. Answers the resources whose reports it kept, and which of them now read differently:
     * another value, or fresh again. A report that repeats the last one only keeps its resource fresh.
     */
    record(integrationId: string, generation: string, observations: ProviderObservation[]) {
      const source = sources.get(integrationId)
      const kept = new Set<string>()
      const changed = new Set<string>()
      if (!source || source.generation !== generation || !observations.length) return { kept, changed }
      const acceptedAt = monotonic()
      const receivedAt = wallClock().toISOString()
      for (const observation of observations) {
        const identity = source.byKey.get(observation.key)
        if (!identity || !identity.capabilities.includes(observation.capability)) continue
        if (source.followed && !source.followed.keys.has(observation.key)) continue
        const reports = source.reports.get(identity.id) ?? new Map<string, Report>()
        const previous = reports.get(observation.capability)
        const sourceTime = chronologicalTime(observation.reportedAt)
        if (previous?.generation === generation && sourceTime < previous.sourceTime) continue
        const observationVersion = previous?.generation === generation && sourceTime === previous.sourceTime ? previous.version : ++version
        const before = read(integrationId, generation, identity.id, observation.capability, true)
        reports.set(observation.capability, { value: observation.value, generation, sourceTime, receivedAt, acceptedAt, epoch: source.live?.epoch ?? 0, version: observationVersion })
        source.reports.set(identity.id, reports)
        kept.add(identity.id)
        const after = read(integrationId, generation, identity.id, observation.capability, true)
        if (!previous || before.availability !== after.availability || !isDeepStrictEqual(before.value, after.value)) changed.add(identity.id)
      }
      return { kept, changed }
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
    /** Marks a capability's report stale after a command whose outcome is unknown, and answers the resource's provider key. */
    markStale(integrationId: string, generation: string, resourceId: string, capability: string) {
      const { fresh, report } = current(integrationId, generation, resourceId, capability, true)
      if (!fresh || !report) return undefined
      report.acceptedAt = -Infinity
      report.epoch = -1
      return [...sources.get(integrationId)!.byKey.values()].find(entry => entry.id === resourceId)?.key
    },
    forget(integrationId: string) {
      sources.delete(integrationId)
    },
  }
}

export type ObservationCache = ReturnType<typeof createObservationCache>
