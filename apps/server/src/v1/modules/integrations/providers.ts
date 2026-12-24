// Provider-neutral integrations (P-HAK-19, HAK-507). Every connection is made by a provider kind, and everything that
// used to check for Home Assistant by name reads the kind's description here instead: what it serves, how its address
// is checked, how it signs in, which capabilities and settings it has and how often a display may command it.
// Execution (native code in the server or a sandboxed runtime module) is the server's concern; Studio,
// publication and displays only see features and capabilities.
import { homeAssistantSettings } from '@haku/contracts'
import type { IconName, V1ExtensionConnectionSetting } from '@haku/contracts'

/** The bundled extension that takes the place of the built-in Home Assistant connection (HAK-524). */
export const homeAssistantExtension = 'haku.home-assistant'
const homeAssistantCapabilities = [
  'light.power.v1', 'light.control.v1', 'light.warmth.v1', 'climate.control.v1', 'media.playback.v1', 'cover.position.v1', 'fan.control.v1',
  'control.power.v1', 'control.level.v1', 'control.number.v1', 'control.mode.v1', 'control.press.v1', 'sensor.number.v1', 'sensor.state.v1',
  'calendar.events.v1', 'calendar.range.v1', 'weather.forecast.v1',
]
/** What the integrations that come with Haku offer, where their manifest doesn't say, so Studio can show it before they are connected. */
export const knownCapabilities: Readonly<Record<string, readonly string[]>> = {
  'home-assistant': homeAssistantCapabilities, [homeAssistantExtension]: homeAssistantCapabilities, 'haku.open-meteo': ['weather.forecast.v1'],
}
/** What stands in for a credential on a connection that runs extension code, whose secrets are settings. */
export const runtimeCredential = 'haku-runtime'

export const providerKinds = ['home-assistant', 'extension'] as const
/** Haku reporting on itself to widgets (HAK-607). It has a connection like any provider, but nobody adds or manages it. */
export const hakuProvider = 'haku'
export type ProviderKind = typeof providerKinds[number] | typeof hakuProvider

export type ProviderDescriptor = {
  kind: ProviderKind
  /** The name Haku gives a connection the Owner left unnamed, before the provider's own name. */
  title: string
  /** Its Add integration card's line and icon; an extension's come from its manifest. */
  description: string | null
  icon: IconName | null
  /** Where its code runs. Native code ships in the server image; sandboxed code in an extension release. `server` is Haku itself. */
  execution: 'native' | 'sandbox' | 'server'
  /** The address the Owner types, or null when the connection has none (an extension names its module). */
  address: { protocols: readonly string[]; placeholder: string } | null
  /** Sign-in strategies the provider accepts, in Studio's order. */
  signIn: readonly ('token' | 'oauth-at-address' | 'module')[]
  /** How Studio asks for a token, when the provider takes one. */
  token: { label: string; help: string } | null
  /** Capabilities: Haku's standard set, or the linked extension's declared ones on top. */
  capabilities: 'standard' | 'extension'
  /** Settings for the connection's Settings tab: built in, or the linked extension's `connection.settings`. */
  settings: 'extension' | V1ExtensionConnectionSetting[] | null
  features: {
    /** Serves the pictures its reports name through its session (HAK-504). */
    pictures: boolean
    /** Reports bounded history: for every resource it offers (a module's history handler), or per resource capability. */
    history: 'module' | 'capability' | false
    /** Answers calendar.range.v1 itself; otherwise Haku derives ranges from calendar.events.v1 reports. */
    calendarRanges: 'native' | 'derived'
    /** Offers photos to backgrounds and Photos widgets, when its module declares `runtime.photos` (HAK-543). */
    photos: 'module' | false
    /** Starts slowly on first run (a module may download what it lists), so tests wait longer. */
    slowFirstStart: boolean
  }
}

/** A capability not in the table below, such as an extension's own (HAK-349). */
export const defaultCommandIntervalMs = 500
/** The least ms between two commands from one display to one device. Covers, climate and fans are slow to answer. */
const commandIntervals: Readonly<Record<string, number>> = {
  'light.control.v1': 250, 'light.power.v1': 250, 'light.warmth.v1': 250, 'control.power.v1': 250, 'control.level.v1': 250,
  'control.number.v1': 250, 'control.mode.v1': 250, 'control.press.v1': 250, 'media.playback.v1': 250,
  'cover.position.v1': 500, 'climate.control.v1': 500, 'fan.control.v1': 400,
}

const providers: Record<ProviderKind, ProviderDescriptor> = {
  'home-assistant': {
    kind: 'home-assistant', title: 'Home Assistant', execution: 'native',
    description: 'Lights, climate, media, sensors and calendars from your Home Assistant server.', icon: 'home',
    address: { protocols: ['http:', 'https:'], placeholder: 'http://192.168.1.20:8123' },
    signIn: ['oauth-at-address', 'token'],
    token: { label: 'Long-lived access token', help: 'Create one under Security in your Home Assistant profile.' },
    capabilities: 'standard', settings: homeAssistantSettings,
    features: { pictures: true, history: 'capability', calendarRanges: 'native', photos: false, slowFirstStart: false },
  },
  extension: {
    kind: 'extension', title: 'Extension', execution: 'sandbox', description: null, icon: null, address: null,
    signIn: ['module'], token: null, capabilities: 'extension', settings: 'extension',
    features: { pictures: true, history: 'module', calendarRanges: 'derived', photos: 'module', slowFirstStart: true },
  },
  haku: {
    kind: 'haku', title: 'Haku', execution: 'server', description: null, icon: null, address: null,
    signIn: [], token: null, capabilities: 'standard', settings: null,
    features: { pictures: false, history: false, calendarRanges: 'derived', photos: false, slowFirstStart: false },
  },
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
export const offersPhotosSql = `(integration.kind IN (${kindsWith(provider => provider.features.photos === 'module')}))`

/** SQL over a haku_v1.integrations row: a connection someone added, not Haku's own. Everything the Owner manages uses it. */
export const managedIntegrationSql = (row = 'integrations') => `(${row}.kind <> '${hakuProvider}')`

const historyCapabilities = ['history.sample.v1', 'history.envelope.v1', 'history.delta.v1', 'history.state.v1']
/** SQL over `integration` and `resource`: whether the resource's connection can report its bounded history. */
export const reportsHistorySql = `(integration.kind IN (${kindsWith(provider => provider.features.history === 'module')})
  OR (integration.kind IN (${kindsWith(provider => provider.features.history === 'capability')})
    AND resource.capabilities && ARRAY[${historyCapabilities.map(name => `'${name}'`).join(', ')}]))`

/** The least time between two commands from one display to one device, in ms (HAK-349). */
export function commandIntervalMs(capability: string) {
  return Object.hasOwn(commandIntervals, capability) ? commandIntervals[capability]! : defaultCommandIntervalMs
}
