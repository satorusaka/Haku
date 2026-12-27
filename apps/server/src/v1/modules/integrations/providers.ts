// Provider-neutral integrations (P-HAK-19, HAK-507). Every connection someone adds runs an extension's code, and Haku has
// one of its own that reports on itself. What differs between the two is described here, so nothing else checks a
// connection's kind by name: which capabilities and settings it has, and how often a display may command it.

/** What the integrations that come with Haku offer, where their manifest doesn't say, so Studio can show it before they are connected. */
export const knownCapabilities: Readonly<Record<string, readonly string[]>> = {
  'haku.home-assistant': [
    'light.power.v1', 'light.control.v1', 'light.warmth.v1', 'climate.control.v1', 'media.playback.v1', 'cover.position.v1', 'fan.control.v1',
    'control.power.v1', 'control.level.v1', 'control.number.v1', 'control.mode.v1', 'control.press.v1', 'sensor.number.v1', 'sensor.state.v1',
    'calendar.events.v1', 'calendar.range.v1', 'weather.forecast.v1', 'tasks.list.v1',
  ],
  'haku.calendar-links': ['calendar.events.v1', 'calendar.range.v1', 'tasks.list.v1'],
  'haku.open-meteo': ['weather.forecast.v1'],
}
/** What stands in for a credential on a connection that runs extension code, whose secrets are settings. */
export const runtimeCredential = 'haku-runtime'

export const providerKinds = ['extension'] as const
/** Haku reporting on itself to widgets (HAK-607). It has a connection like any provider, but nobody adds or manages it. */
export const hakuProvider = 'haku'
export type ProviderKind = typeof providerKinds[number] | typeof hakuProvider

export type ProviderDescriptor = {
  /** The name Haku gives a connection the Owner left unnamed, before its extension's or the provider's own. */
  title: string
  /** Where its code runs: in the sandbox, from an extension's release, or in `server`, which is Haku itself. */
  execution: 'sandbox' | 'server'
  /** Whether it has a linked extension's capabilities on top of Haku's standard set, and that extension's settings. */
  extension: boolean
  features: {
    /** Serves the pictures its reports name through its session (HAK-504). */
    pictures: boolean
    /** Reports bounded history for the resources its module offers (HAK-211). */
    history: boolean
    /** Offers photos to backgrounds and Photos widgets, when its module declares `runtime.photos` (HAK-543). */
    photos: boolean
  }
}

/** A capability not in the table below, such as an extension's own (HAK-349). */
export const defaultCommandIntervalMs = 500
/** The least ms between two commands from one display to one device. Covers, climate and fans are slow to answer. */
const commandIntervals: Readonly<Record<string, number>> = {
  'light.control.v1': 250, 'light.power.v1': 250, 'light.warmth.v1': 250, 'control.power.v1': 250, 'control.level.v1': 250,
  'control.number.v1': 250, 'control.mode.v1': 250, 'control.press.v1': 250, 'media.playback.v1': 250,
  // Each tick is for another task of the same list, so they come close together.
  'tasks.list.v1': 100,
  'cover.position.v1': 500, 'climate.control.v1': 500, 'fan.control.v1': 400,
}

const providers: Record<ProviderKind, ProviderDescriptor> = {
  extension: { title: 'Extension', execution: 'sandbox', extension: true, features: { pictures: true, history: true, photos: true } },
  haku: { title: 'Haku', execution: 'server', extension: false, features: { pictures: false, history: false, photos: false } },
}

export const isProviderKind = (kind: unknown): kind is ProviderKind => typeof kind === 'string' && Object.hasOwn(providers, kind)

/** The description of a connection's provider kind. Throws for a retired kind, which no live code path should reach. */
export function providerOf(kind: string): ProviderDescriptor {
  if (!isProviderKind(kind)) throw new Error(`Unknown integration provider kind: ${kind}`)
  return providers[kind]
}

const kindsWith = (has: (provider: ProviderDescriptor) => boolean) =>
  providerKinds.filter(kind => has(providers[kind])).map(kind => `'${kind}'`).join(', ')

/**
 * SQL over `integration` (a haku_v1.integrations row): whether the connection serves pictures. One rule for
 * snapshots, Studio's resources and the picture routes, so a report never names a picture its route then refuses.
 */
export const servesPicturesSql = `(integration.kind IN (${kindsWith(provider => provider.features.pictures)}))`

/** SQL over `integration`: whether the kind of connection can offer photos. Its release's manifest says if it does. */
export const offersPhotosSql = `(integration.kind IN (${kindsWith(provider => provider.features.photos)}))`

/** SQL over a haku_v1.integrations row: a connection someone added, not Haku's own. Everything the Owner manages uses it. */
export const managedIntegrationSql = (row = 'integrations') => `(${row}.kind <> '${hakuProvider}')`

/** SQL over `integration`: whether the connection can report its resources' bounded history. */
export const reportsHistorySql = `(integration.kind IN (${kindsWith(provider => provider.features.history)}))`

/** The least time between two commands from one display to one device, in ms (HAK-349). */
export function commandIntervalMs(capability: string) {
  return Object.hasOwn(commandIntervals, capability) ? commandIntervals[capability]! : defaultCommandIntervalMs
}
