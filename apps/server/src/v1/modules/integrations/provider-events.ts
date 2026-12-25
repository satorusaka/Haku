// The provider event model (HAK-509, P-HAK-19 milestone 1). Every session, whether an extension's runtime module or Haku's
// own, reports to the integration lifecycle in these events.
import type { ProviderFrame, ProviderResource } from '@haku/contracts'

type Frame<T extends ProviderFrame['type']> = Extract<ProviderFrame, { type: T }>

/** The provider identified itself and says which capabilities it serves (only those the connection may serve). */
export type ProviderReady = Frame<'ready'>
/** The provider's whole catalog, replacing what Haku held for the connection. */
export type ProviderCatalog = {
  type: 'catalog.complete'; seq: number; snapshotId: string; resources: ProviderResource[]
  /** Resources left out to stay within the resource limit. */
  resourcesOmitted?: number
}
/** Resources added, changed or retired since the catalog. */
export type ProviderResourceChanges = Frame<'resources.changed'> & { resourcesOmitted?: number }
/** A batch of current values; `baseline` while the provider is still reporting its first values. */
export type ProviderObservations = Frame<'observations'> & { baseline: boolean }
/** Every first value is in: the connection is ready. */
export type ProviderBaselineComplete = Frame<'baseline.end'>
/** How the provider answered a command Haku sent it. */
export type ProviderCommandResult = Frame<'result'>

export type ProviderEvent =
  | ProviderReady | ProviderCatalog | ProviderResourceChanges | ProviderObservations
  | ProviderBaselineComplete | ProviderCommandResult

/** How a provider session ended, which sets the connection's status. */
export type ProviderSessionOutcome = 'stopped' | 'offline' | 'invalidCredentials' | 'incompatible' | 'overloaded'
