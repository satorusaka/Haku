// The provider event model (HAK-509, P-HAK-19 milestone 1). Every provider session, native (Home Assistant), sandboxed
// (an extension's runtime module) or remote (an external adapter), reports to the integration lifecycle in these events.
// The adapter WebSocket protocol is only one way to produce them: its envelope (`v`, `generation`) stays at the wire,
// so retiring external adapters (HAK-522) removes a transport, not the model the rest of Haku reads.
import type { AdapterV1FromAdapter, AdapterV1Resource } from '@haku/contracts'

type Frame<T extends AdapterV1FromAdapter['type']> = Extract<AdapterV1FromAdapter, { type: T }>
/** Fields only the adapter wire envelope carries. */
type WireOnly = 'v' | 'generation'

/** The provider identified itself and says which capabilities it serves (only those the connection may serve). */
export type ProviderReady = Omit<Frame<'ready'>, WireOnly>
/** The provider's whole catalog, replacing what Haku held for the connection. */
export type ProviderCatalog = {
  type: 'catalog.complete'; seq: number; snapshotId: string; resources: AdapterV1Resource[]
  /** Resources left out to stay within the resource limit, such as Home Assistant sensors. */
  resourcesOmitted?: number
}
/** Resources added, changed or retired since the catalog. */
export type ProviderResourceChanges = Omit<Frame<'resources.changed'>, WireOnly> & { resourcesOmitted?: number }
/** A batch of current values; `baseline` while the provider is still reporting its first values. */
export type ProviderObservations = Omit<Frame<'observations'>, WireOnly> & { baseline: boolean }
/** Every first value is in: the connection is ready. */
export type ProviderBaselineComplete = Omit<Frame<'baseline.end'>, WireOnly>
/** Something happened to a resource, such as a button press. */
export type ProviderChange = Omit<Frame<'event'>, WireOnly>
/** How the provider answered a command Haku sent it. */
export type ProviderCommandResult = Omit<Frame<'result'>, WireOnly>

export type ProviderEvent =
  | ProviderReady | ProviderCatalog | ProviderResourceChanges | ProviderObservations
  | ProviderBaselineComplete | ProviderChange | ProviderCommandResult

/** How a provider session ended, which sets the connection's status. */
export type ProviderSessionOutcome = 'stopped' | 'offline' | 'invalidCredentials' | 'incompatible' | 'overloaded'

/** Leaves the adapter wire envelope behind: what the lifecycle reads is the same for every provider. */
export function providerEvent<T extends object>(frame: T): WithoutWire<T> {
  const { v: _v, generation: _generation, ...event } = frame as T & { v?: unknown; generation?: unknown }
  return event as WithoutWire<T>
}
type WithoutWire<T> = T extends unknown ? Omit<T, WireOnly> : never
