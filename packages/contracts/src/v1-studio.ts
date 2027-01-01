import { z } from 'zod'
import { gridProfileSchema } from './display.ts'
import { v2ActionNameSchema } from './v2-capabilities.ts'
import { providerCapabilityNameSchema, providerMaxResources } from './v1-provider.ts'
import { apiKeyCreateSchema, choiceCodeMax, connectionSettingsMax, extensionCreditSchema, v1ExtensionConnectionSettingSchema } from './v1-extensions.ts'
import { iconNameSchema } from './icons.ts'
import { calendarColors } from './widgets/calendar-range.ts'
import { v1ConfigurationSchema, v1DraftParkingSchema } from './v1-publication.ts'
import { v1RuntimeSnapshotSchema } from './v1-runtime.ts'

const id = z.uuid()
const date = z.iso.datetime()
const count = z.int().nonnegative()
const name = z.string().min(1).max(120)

/** A connection can list 10,000 resources (HAK-561), so the server sends them and Studio reads them in larger pages than other lists. */
export const v1LargestResourcePage = 1000
/** The longest page of installed widgets: Haku and the extensions that come with it already bring over 100. */
export const v1LargestWidgetPage = 1000

function page<T>(item: z.ZodType<T>, largest = 100) {
  return z.object({ items: z.array(item).max(largest), nextCursor: z.string().min(1).max(512).nullable() })
}

export const v1DisplaySummarySchema = z.object({
  id, spaceId: id, name, activeRevisionId: id.nullable(), lastSeenAt: date.nullable(), archived: z.boolean(),
  publishedAt: date.nullable().optional(), profile: gridProfileSchema.nullable().optional(),
  publishedControlCount: z.int().nonnegative().optional(),
  /** Widgets a refit left without a place, until someone moves, places or removes them. */
  widgetsToPlace: z.int().nonnegative().optional(),
})
export const v1DisplayPageSchema = page(v1DisplaySummarySchema)
export const v1DisplayDraftSchema = z.object({
  version: z.int().nonnegative(), configuration: v1ConfigurationSchema, activeRevisionId: id.nullable(),
  parking: v1DraftParkingSchema.optional(),
})
const revisionSummary = z.object({ id, displayId: id, publishedAt: date })
export const v1DisplayRevisionPageSchema = page(revisionSummary)
export const v1DisplayRevisionSchema = revisionSummary.extend({ configuration: v1ConfigurationSchema })
export const v1PairingPageSchema = page(z.object({ id, displayId: id, createdAt: date, revokedAt: date.nullable(), lastSeenAt: date }))
const resourceSummary = z.object({
  id, integrationId: id, label: name, allowDeviceControl: z.boolean(), capabilities: z.array(providerCapabilityNameSchema).min(1).max(16),
  availability: z.enum(['ready', 'stale', 'unavailable', 'retired']),
  /** The device's resource when this one is a part of it (ADR-036). */
  partOf: id.optional(),
  /** The resource's place in pickers when its provider gives one, lowest first; others follow by label. */
  order: z.int().min(0).max(9999).optional(),
  /**
   * A calendar's colour in every widget (HAK-371): the Owner's choice when colorChosen, else automaticColor (its
   * provider's, or the one it was given). Only calendars have one.
   */
  color: z.enum(calendarColors).optional(),
  automaticColor: z.enum(calendarColors).optional(),
  colorChosen: z.boolean().optional(),
})
export const v1ResourceColorSchema = z.object({ id, color: z.enum(calendarColors), automaticColor: z.enum(calendarColors), colorChosen: z.boolean() })
// The Owner catalog reports enablement and usage. Older servers omit them; Studio treats a missing value as enabled.
// key is the provider's own name for the resource, so Studio can match it to a setting's item (a bus stop's code).
export const v1ResourcePageSchema = page(resourceSummary.extend({
  key: z.string().max(128).optional(), enabled: z.boolean().default(true), disabledAt: date.nullable().optional(), publishedWidgetCount: z.int().nonnegative().optional(),
}), v1LargestResourcePage)
// Every enabled resource a Space's Editors can bind (ADR-025).
// With values=true each row carries its capabilities' current reports, for the editor's live preview.
// icon is the integration's suggestion; an icon this Studio doesn't know reads as none. requestedIcon is the provider's
// own icon when Haku has no Material Symbol for it (HAK-301, HAK-305), such as Home Assistant's mdi:ray-vertex.
// deviceClass is the provider's kind of device (HAK-491), for preset suggestions.
export const v1SpaceResourcePageSchema = page(resourceSummary.extend({
  integrationName: name.optional(), icon: iconNameSchema.nullable().optional().catch(null),
  requestedIcon: z.string().max(128).nullable().optional().catch(null),
  /** The provider's kind of device, such as Home Assistant's `battery` device class (HAK-491); older servers omit it. */
  /** Whether its extension marked it as the one new widgets start with (HAK-665). */
  default: z.boolean().optional(),
  deviceClass: z.string().max(32).nullable().optional().catch(null), values: z.record(z.string().max(128), z.unknown()).optional(),
}), v1LargestResourcePage)
export const v1ResourceEnablementSchema = z.object({ id, enabled: z.boolean() })
export const v1InstalledWidgetPageSchema = page(z.object({
  id, key: z.string(), title: name, activeVersionId: id, retired: z.literal(false),
  // Older servers omit it; Studio treats a missing extension as built-in.
  extension: z.object({ id, title: name, version: z.string().min(1).max(64) }).nullable().default(null),
}), v1LargestWidgetPage)
/** Where this server serves the logo an extension ships (HAK-592). Its `icon` symbol stands in when it has none. */
const iconUrl = z.string().startsWith('/api/v1/').max(500).nullable()
/**
 * An integration the household has connected, as the Add widgets picker groups by it: its extension's id (or the
 * built-in provider's kind), what its resources offer, and whether it offers photos. Several connections of one
 * provider are one item.
 */
export const v1WidgetIntegrationSchema = z.object({
  id: z.string().min(1).max(64), title: name, icon: iconNameSchema.nullable().catch(null), iconUrl,
  capabilities: z.array(z.string().max(128)), photos: z.boolean(),
  /** Its connections' ids, which the resources of a Space name. */
  connections: z.array(id),
})
export type V1WidgetIntegration = z.infer<typeof v1WidgetIntegrationSchema>
export const v1WidgetIntegrationListSchema = z.object({ items: z.array(v1WidgetIntegrationSchema) })
export const v1IntegrationWriteImpactPageSchema = page(z.object({
  id, displayName: name, spaceName: name,
  controls: z.array(z.object({ instanceId: id, inputKey: z.string(), resourceId: id, resourceLabel: name, action: v2ActionNameSchema })),
}))
/** What a display loses, published or in its draft, when an extension or a connection goes (HAK-643). */
export const v1DisplayLossSchema = z.object({
  id, name: z.string(),
  widgetCount: z.int().nonnegative(),
  /** Complications that leave a page which stays. */
  complicationCount: z.int().nonnegative(),
  /** Its background, or a page's, shows photos from one of the connections. */
  photoBackground: z.boolean(),
})
export type V1DisplayLoss = z.infer<typeof v1DisplayLossSchema>
/** What retiring a connection takes with it. */
export const v1IntegrationImpactSchema = z.object({ resourceCount: z.int().nonnegative(), displays: z.array(v1DisplayLossSchema) })
export type V1IntegrationImpact = z.infer<typeof v1IntegrationImpactSchema>
export const v1IntegrationSchema = z.object({
  id, name, kind: z.literal('extension'), enabled: z.boolean(), allowDeviceControl: z.boolean(), lastGoodAt: date.nullable(),
  status: z.enum(['connecting', 'ready', 'offline', 'invalidCredentials', 'incompatible', 'disabled']),
  /** The installed extension whose capabilities the connection provides (ADR-031). Older servers omit it. */
  extensionId: id.nullable().optional(),
  /** Reports and events dropped since the server started for not matching their capability's schema. */
  rejectedReports: z.int().nonnegative().optional(),
  /** Resources left out to stay within the resource limit. */
  resourcesOmitted: z.int().nonnegative().optional(),
  /** While the connection is broken: the extension's reason, such as a service that is busy or a permission its API key is missing. */
  problem: z.string().max(500).optional(),
  /** Why the community catalog blocked its extension, which then doesn't run (HAK-764). */
  blocked: z.string().max(200).nullable().optional(),
})
export const v1IntegrationPageSchema = page(v1IntegrationSchema)
/**
 * What the Owner can connect (HAK-517): every extension that runs code, those that come with Haku first. Studio draws
 * the Add integration card, the connect form and the connection's pages from this, and knows no provider by name.
 */
export const v1IntegrationProviderSchema = z.object({
  /** The extension's id. */
  id: z.string().min(1).max(64), kind: z.literal('extension'), extensionId: id,
  title: name, description: z.string().max(200).nullable(), icon: iconNameSchema.nullable().catch(null), iconUrl,
  builtIn: z.boolean(), connections: z.int().nonnegative(),
  /** The service its data must be credited to, with a link. */
  credit: extensionCreditSchema.nullable(),
  /** The README of an extension from GitHub, at its "Set it up" part. */
  guide: z.url({ protocol: /^https$/ }).max(300).nullable(),
  /** The address of a provider that runs on the Haku server, and so asks for none. */
  endpoint: z.string().max(2048).nullable(),
  /** The address the Owner types otherwise, with what it looks like. */
  address: z.object({ placeholder: z.string().max(200) }).nullable(),
  /** Whether the Owner signs in on the provider's own page at that address. */
  signsInAtAddress: z.boolean(),
  /** A token the provider takes, instead of that sign-in when it has one. */
  token: z.object({ label: name, help: z.string().max(200) }).nullable(),
  /** The API key the connection signs in with: which of `settings` holds it, and the page that creates one (HAK-540). */
  apiKey: z.object({ setting: z.string().max(32), create: apiKeyCreateSchema.nullable() }).nullable(),
  /** The connection's settings. The connect form asks for the required ones. */
  settings: z.array(v1ExtensionConnectionSettingSchema()).max(connectionSettingsMax),
  /** The address settings Haku can test before they are saved, by key. */
  testableSettings: z.array(z.string().max(32)).max(connectionSettingsMax),
  /** Whether its resources can be controlled, and so whether device control applies. */
  controls: z.boolean(),
  /** Whether it reads the household location. */
  household: z.boolean(),
  /** What it is known to offer before it is connected, beside its own widgets (HAK-645). Empty when only a connection can tell. */
  capabilities: z.array(z.string().max(128)).max(64), photos: z.boolean(),
})
export type V1IntegrationProvider = z.infer<typeof v1IntegrationProviderSchema>
export const v1IntegrationProviderListSchema = z.object({ items: z.array(v1IntegrationProviderSchema).max(500) })
/**
 * What replacing a connection would touch (HAK-518): each of its resources that displays, drafts or the household's
 * defaults use, with the capabilities they need and, once a replacement is chosen, its best match and every candidate.
 */
export const v1IntegrationReplacementPlanSchema = z.object({
  resources: z.array(z.object({
    id, label: name, needs: z.array(providerCapabilityNameSchema), widgetCount: count,
    /** One of the household's defaults, which widgets can follow without naming it. */
    householdDefault: z.boolean(),
    /** `doubt` says why to check it: another name, another kind of sensor, or several resources with that name. */
    match: z.object({ resourceId: id, doubt: z.enum(['name', 'kind', 'several']).nullable() }).nullable(),
  })).max(providerMaxResources),
  candidates: z.array(z.object({ id, label: name, capabilities: z.array(providerCapabilityNameSchema) })).max(providerMaxResources),
  displays: z.array(z.object({
    id, name, published: z.boolean(), unpublishedEdits: z.boolean(),
    /** Each widget that uses the connection, as the ids of the resources it uses. */
    widgets: z.array(z.array(id)),
  })),
  /** How many displays show this connection's photos behind their pages. Replacing leaves them. */
  photoDisplays: count,
})
export type V1IntegrationReplacementPlan = z.infer<typeof v1IntegrationReplacementPlanSchema>
const keptDisplays = z.array(z.object({ id, name }))
export const v1IntegrationReplacementSchema = z.object({
  /** Undoes this replacement while it can be. */
  id,
  displays: z.array(z.object({ id, name, widgetCount: count })),
  /** Displays that couldn't be published with the new resources, and so weren't changed. */
  keptDisplays,
  householdDefaults: z.boolean(),
})
export type V1IntegrationReplacement = z.infer<typeof v1IntegrationReplacementSchema>
/** Displays that changed since the replacement, and so weren't put back. */
export const v1IntegrationReplacementUndoSchema = z.object({ keptDisplays })
/** The editable connection of an integration. Summaries leave the endpoint out. */
export const v1IntegrationConnectionSchema = z.object({
  /** Empty for an extension that signs in at an address, once a restored backup dropped it with the credential. */
  id, name, kind: z.literal('extension'), endpoint: z.string().max(2048),
  /** The linked extension's settings: a plain one's value, and only whether a secret one is set. */
  settings: z.record(z.string().max(32), z.union([z.object({ set: z.boolean() }), z.object({
    value: z.string().max(16384).nullable(),
    /** The sign-ins in an `addresses` setting (HAK-557). `refused`: the server no longer takes the saved password. */
    accounts: z.array(z.object({ id: z.string().max(16), label: z.string().max(120), host: z.string().max(300), username: z.string().max(254), refused: z.boolean() })).optional(),
  })])).optional(),
  /** A provider that signs in at its address only: whether this connection did, rather than using a token. */
  signedIn: z.boolean().optional(),
})
const settingOptionEnd = z.object({ text: z.string().max(16), note: z.string().max(16).optional() })
const settingFormValues = z.record(z.string(), z.string())
/**
 * A runtime module's answer to a search for a setting (doc 12, HAK-842): at most 50 matches, with an optional group
 * heading, two ends and what may follow once it is added. `message` and `try` are for a form without the right match.
 * The values of a form are text.
 */
export const v1IntegrationSettingOptionsSchema = z.object({
  options: z.array(z.object({
    value: z.string().max(64), label: z.string().max(120), detail: z.string().max(120).optional(),
    meta: z.string().max(32).optional(), group: z.string().max(40).optional(), code: z.string().max(choiceCodeMax).optional(),
    note: z.string().max(40).optional(), start: settingOptionEnd.optional(), end: settingOptionEnd.optional(), length: z.string().max(16).optional(),
    next: z.object({ label: z.string().max(40), detail: z.string().max(120).optional(), form: z.string().max(32).optional(), fields: settingFormValues }).optional(),
  })).max(50),
  message: z.string().max(200).optional(),
  try: z.array(settingFormValues).max(4).optional(),
})
export type V1IntegrationSettingAnswer = z.infer<typeof v1IntegrationSettingOptionsSchema>
export type V1IntegrationSettingOption = z.infer<typeof v1IntegrationSettingOptionsSchema>['options'][number]
/** Owner-only diagnostics for a connection that runs an extension's code on the Haku server (HAK-207). */
/** What location a runtime module asks for, and whether the Owner lowered it to approximate (about 1 km). */
export const v1IntegrationRuntimeLocationSchema = z.object({ asked: z.enum(['none', 'coarse', 'precise']), approximate: z.boolean() })
const fingerprint = z.string().regex(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/)
/** A local device's certificate the Owner trusted for this connection, SHA-256 by origin such as https://192.168.1.20:5001. */
export const v1IntegrationRuntimeCertificateSchema = z.object({ origin: z.string().max(300), fingerprint })
const trustedCertificates = z.array(v1IntegrationRuntimeCertificateSchema).max(16)
export const v1IntegrationRuntimeCertificatePageSchema = z.object({ items: trustedCertificates })
/**
 * How a connection signs in to its provider (HAK-510), from the one sign-in coordinator: OAuth on the provider's
 * page, which may be at the Owner's own address (`oauth`), or a short code entered on the provider's site
 * (`device`). An API key is a secret setting instead, which the provider's `apiKey` names (HAK-540). Null when the connection has no sign-in.
 */
export const v1IntegrationDeviceSignInSchema = z.object({
  userCode: z.string().max(64), verificationUri: z.string().max(500), verificationUriComplete: z.string().max(1000).nullable(),
  expiresAt: date, status: z.enum(['waiting', 'signed-in', 'denied', 'expired', 'failed']), problem: z.string().max(200).nullable(),
})
export type V1IntegrationDeviceSignIn = z.infer<typeof v1IntegrationDeviceSignInSchema>
export const v1IntegrationSignInSchema = z.object({
  strategy: z.enum(['oauth', 'device']),
  provider: z.string().max(40), host: z.string().max(253), scopes: z.array(z.string().max(200)).max(32),
  /** Where the provider sends the Owner back, which they register with their app. Null when nothing is registered. */
  redirectUri: z.string().max(500).nullable(),
  signedIn: z.boolean(), problem: z.string().max(200).nullable(),
  /** Whether Revoke applies: one that signs in at the Owner's address signs out by removing the connection. */
  revocable: z.boolean(),
  /** The device sign-in waiting for the Owner, or the last one's outcome. */
  device: v1IntegrationDeviceSignInSchema.nullable(),
}).nullable()
export type V1IntegrationSignIn = z.infer<typeof v1IntegrationSignInSchema>
export const v1IntegrationSignInResponseSchema = z.object({ signIn: v1IntegrationSignInSchema })
/** Where Studio sends the Owner to sign in, or the code to show them for a device sign-in. */
export const v1IntegrationSignInStartSchema = z.union([
  z.object({ authorizeUrl: z.string().max(4000) }),
  z.object({ device: v1IntegrationDeviceSignInSchema }),
])
/**
 * What the Owner approved for a connection (HAK-511): the extension's repository and every permission its code may
 * use, worded like the consent they gave. A Home Assistant connection lists its address and how it signs in.
 */
export const v1IntegrationAccessSchema = z.object({
  publisher: z.string().max(200).nullable(), approvedVersion: z.string().max(64).nullable(), approvedAt: date.nullable(),
  items: z.array(z.object({
    kind: z.enum(['code', 'host', 'device', 'location', 'secret', 'actions', 'storage', 'signin', 'events']), text: z.string().max(400),
  })).max(96),
})
export type V1IntegrationAccess = z.infer<typeof v1IntegrationAccessSchema>
/** What the Test button beside an address setting found (HAK-233). */
export const v1IntegrationAddressTestSchema = z.discriminatedUnion('result', [
  z.object({ result: z.literal('reachable'), address: z.string(), detail: z.string().optional() }),
  z.object({ result: z.literal('allowed'), address: z.string() }),
  z.object({ result: z.enum(['refused', 'unreachable']), message: z.string() }),
  z.object({ result: z.literal('untrustedCertificate'), address: z.string(), fingerprint: z.string(), detail: z.string().optional() }),
])
/** What a link pasted into an extension's list of addresses is (HAK-554). */
export const v1IntegrationAddressCheckSchema = z.discriminatedUnion('result', [
  z.object({ result: z.literal('found'), label: z.string().max(120).nullable(), detail: z.string().max(120).nullable() }),
  /** It is a calendar server, so the Owner signs in to it (HAK-557). */
  z.object({ result: z.literal('signIn') }),
  z.object({ result: z.literal('refused'), message: z.string() }),
  z.object({ result: z.literal('untrustedCertificate'), fingerprint: z.string() }),
])
export type V1IntegrationAddressCheck = z.infer<typeof v1IntegrationAddressCheckSchema>
/** What signing in to a calendar server found (HAK-557). `url` is where the account's calendars are. */
export const v1IntegrationAddressAccountSchema = z.discriminatedUnion('result', [
  z.object({ result: z.literal('found'), url: z.string().max(2000), calendars: z.array(z.object({
    label: z.string().max(120), url: z.string().max(2000), color: z.string().optional(),
    /** Its task list, rather than its events (HAK-779). */
    tasks: z.literal(true).optional(),
    /** The saved calendar's id, when the Owner already added it. */
    id: z.string().optional(),
  })).max(200) }),
  z.object({ result: z.literal('rejected') }),
  z.object({ result: z.literal('refused'), message: z.string() }),
])
export type V1IntegrationAddressAccount = z.infer<typeof v1IntegrationAddressAccountSchema>
export type V1IntegrationAddressTest = z.infer<typeof v1IntegrationAddressTestSchema>
export const v1IntegrationRuntimeSchema = z.union([
  z.object({ running: z.literal(false), restarts: count, location: v1IntegrationRuntimeLocationSchema, trustedCertificates }),
  z.object({
    running: z.literal(true), restarts: count, location: v1IntegrationRuntimeLocationSchema, trustedCertificates,
    /** Certificates devices presented that Haku refused because the Owner hasn't trusted them. */
    untrustedCertificates: z.array(v1IntegrationRuntimeCertificateSchema.extend({ at: date })).max(8), module: z.string().max(256), startedAt: date, lastRefreshAt: date.nullable(),
    calls: z.object({ catalog: count, refresh: count, invoke: count, message: count }),
    failedCalls: count, budgetHits: count, requests: count, refused: count,
    refusedBy: z.record(z.string().max(253), count), bytesIn: count, openConnections: count, droppedMessages: count,
    /** `memoryBytes` is what only this connection's process uses, without the Node program every process shares. */
    usage: z.object({ memoryBytes: count, engineBytes: count, cpuPercent: z.number().nonnegative() }).nullable(),
    logs: z.array(z.object({ at: date, level: z.string().max(16), message: z.string().max(600) })).max(50),
  }),
])
/** The About page. `server` is for the Owner only; `commit` and `builtAt` are null when the image was built without them. */
export const v1AboutSchema = z.object({
  version: z.string().min(1).max(64),
  server: z.object({
    address: z.string().min(1).max(300), startedAt: date, commit: z.string().regex(/^[0-9a-f]{7,40}$/).nullable(), builtAt: date.nullable(),
    database: z.string().max(100), platform: z.string().max(100),
  }).nullable(),
})
export type V1About = z.infer<typeof v1AboutSchema>
const aboutRelease = z.object({
  version: z.string().min(1).max(64), publishedAt: date.nullable(), url: z.url(), notes: z.array(z.string().min(1).max(200)).max(6), moreNotes: z.number().int().nonnegative(),
})
/**
 * Haku's own releases. `source` is a build with no release to compare, `unknown` means GitHub couldn't be read.
 * `running` is the release this server runs, when it's a published one.
 */
export const v1AboutReleasesSchema = z.object({
  status: z.enum(['current', 'available', 'source', 'unknown']), running: aboutRelease.nullable(), latest: aboutRelease.nullable(),
})
export type V1AboutReleases = z.infer<typeof v1AboutReleasesSchema>
export const v1OwnerAuditPageSchema = page(z.object({
  id, at: date, actorType: z.enum(["owner", "editor", "pairing", "rule", "integration", "system"]),
  actorId: id.nullable(), action: name, targetIds: z.array(id).max(32),
  result: z.string().min(1).max(100), requestId: id,
}))
export const v1IntegrationTestSchema = z.object({
  result: z.enum(['ready', 'unreachable', 'invalidCredentials', 'incompatible']),
  capabilities: z.array(z.string().min(1).max(100)).max(64),
  /** An extension module's own words for why it stopped (HAK-363). */
  message: z.string().max(500).optional(),
})

const level = z.number().nonnegative()
/** The Owner Overview: fleet health now, sampled history for the range, 30 days of activity and 24 hours of commands. */
export const v1OwnerOverviewSchema = z.object({
  range: z.enum(['24h', '7d', '30d']),
  generatedAt: date,
  current: z.object({
    displaysTotal: count, displaysOnline: count, integrationsTotal: count, integrationsReady: count,
    resourcesReady: count, resourcesStale: count, resourcesUnavailable: count,
  }),
  samples: z.array(z.object({
    at: date, displaysTotal: count, displaysOnline: level, integrationsTotal: count, integrationsReady: level,
    resourcesReady: level, resourcesStale: level, resourcesUnavailable: level,
  })).max(500),
  activity: z.array(z.object({
    day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    publishing: count, sharing: count, people: count, integrations: count, displays: count, other: count,
  })).max(31),
  commands: z.object({ confirmed: count, different: count, failed: count, unknown: count, canceled: count, pending: count }),
})
export type V1OwnerOverview = z.infer<typeof v1OwnerOverviewSchema>

/**
 * One display's active revision with live widget states, for Studio's previews. Null before its first publication. It has
 * no definitions when the request named that revision as known: they are most of a snapshot, and a revision's never change.
 */
export const v1OwnerDisplayLiveSchema = z.object({ displayId: id, snapshot: v1RuntimeSnapshotSchema.partial({ definitions: true }).nullable() })

/** An uploaded background image (HAK-126). Renditions are WebP widths the server made. */
export const v1BackgroundImageSchema = z.object({
  id, label: name, width: z.int().positive(), height: z.int().positive(), bytes: z.int().nonnegative(), uploadedAt: date,
  renditions: z.array(z.int().positive()).max(8),
})
export const v1BackgroundImagePageSchema = page(v1BackgroundImageSchema)
/** Images share one household allowance. */
export const v1BackgroundImageUsageSchema = z.object({ usedBytes: z.int().nonnegative(), capBytes: z.int().positive(), count: z.int().nonnegative() })
