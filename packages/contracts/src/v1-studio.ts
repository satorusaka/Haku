import { z } from 'zod'
import { gridProfileSchema } from './display.ts'
import { v2ActionNameSchema } from './v2-capabilities.ts'
import { adapterV1CapabilityNameSchema } from './v1-adapter.ts'
import { v2IconNames } from './v2-icons.ts'
import { v1ConfigurationSchema, v1DraftParkingSchema } from './v1-publication.ts'
import { v1RuntimeSnapshotSchema } from './v1-runtime.ts'

const id = z.uuid()
const date = z.iso.datetime()
const name = z.string().min(1).max(120)

function page<T>(item: z.ZodType<T>) {
  return z.object({ items: z.array(item).max(100), nextCursor: z.string().min(1).max(512).nullable() })
}

export const v1DisplaySummarySchema = z.object({
  id, spaceId: id, name, activeRevisionId: id.nullable(), lastSeenAt: date.nullable(), archived: z.boolean(),
  publishedAt: date.nullable().optional(), profile: gridProfileSchema.nullable().optional(),
  publishedControlCount: z.int().nonnegative().optional(),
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
export const v1PairLinkSchema = z.object({
  launchUrl: z.url({ protocol: /^https$/ }), pairingUrl: z.url({ protocol: /^https$/ }), expiresAt: date,
})
const resourceSummary = z.object({
  id, integrationId: id, label: name, allowDeviceControl: z.boolean(), capabilities: z.array(adapterV1CapabilityNameSchema).min(1).max(16),
  availability: z.enum(['ready', 'stale', 'unavailable', 'retired']),
  /** The device's resource when this one is a part of it (ADR-036). */
  partOf: id.optional(),
})
// The Owner catalog reports enablement and usage. Older servers omit them; Studio treats a missing value as enabled.
export const v1ResourcePageSchema = page(resourceSummary.extend({
  enabled: z.boolean().default(true), disabledAt: date.nullable().optional(), publishedWidgetCount: z.int().nonnegative().optional(),
}))
// Every enabled resource a Space's Editors can bind (ADR-025).
// With values=true each row carries its capabilities' current reports, for the editor's live preview.
// icon is the integration's suggestion; an icon this Studio doesn't know reads as none.
export const v1SpaceResourcePageSchema = page(resourceSummary.extend({
  integrationName: name.optional(), icon: z.enum(v2IconNames).nullable().optional().catch(null), values: z.record(z.string().max(128), z.unknown()).optional(),
}))
export const v1ResourceEnablementSchema = z.object({ id, enabled: z.boolean() })
export const v1InstalledWidgetPageSchema = page(z.object({
  id, key: z.string(), title: name, activeVersionId: id, retired: z.literal(false),
  // Older servers omit it; Studio treats a missing extension as built-in.
  extension: z.object({ title: name, version: z.string().min(1).max(64) }).nullable().default(null),
}))
export const v1IntegrationWriteImpactPageSchema = page(z.object({
  id, displayName: name, spaceName: name,
  controls: z.array(z.object({ instanceId: id, inputKey: z.string(), resourceId: id, resourceLabel: name, action: v2ActionNameSchema })),
}))
export const v1IntegrationImpactSchema = z.object({
  displayIds: z.array(id).max(500), resourceCount: z.int().nonnegative(),
})
export const v1IntegrationSchema = z.object({
  id, name, kind: z.enum(['home-assistant', 'external', 'http-json']), enabled: z.boolean(), allowDeviceControl: z.boolean(), lastGoodAt: date.nullable(),
  status: z.enum(['connecting', 'ready', 'offline', 'invalidCredentials', 'incompatible', 'disabled']),
  /** The installed extension whose capabilities the connection provides (ADR-031). Older servers omit it. */
  extensionId: id.nullable().optional(),
  /** Reports and events dropped since the server started for not matching their capability's schema. */
  rejectedReports: z.int().nonnegative().optional(),
  /** Eligible Home Assistant sensors omitted to stay within the resource limit. */
  sensorsOmitted: z.int().nonnegative().optional(),
})
export const v1IntegrationPageSchema = page(v1IntegrationSchema)
/**
 * Calendar sets (HA round-out, part 3): Owner-made lists of calendars from any integration, merged by the server into
 * one calendar resource. resourceId is the set's own resource once its connection has catalogued it.
 */
export const v1CalendarSetListSchema = z.object({
  items: z.array(z.object({
    id, name, resourceId: id.nullable(),
    sources: z.array(z.object({ resourceId: id, label: name, availability: z.enum(['ready', 'stale', 'unavailable', 'retired']) })).max(8),
  })).max(16),
})
export const v1CalendarSourceListSchema = z.object({
  items: z.array(z.object({ resourceId: id, label: name, integrationName: name })).max(200),
})
export const v1CalendarSetSavedSchema = z.object({ id })
export const v1OwnerDiagnosticsSchema = z.object({
  serverVersion: z.string().min(1).max(64), schemaVersion: z.int().nonnegative(), storageReady: z.boolean(),
  socketCount: z.int().nonnegative(), pendingCommands: z.int().nonnegative(), smartRotations: z.int().nonnegative(),
  integrations: z.array(v1IntegrationSchema).max(100),
})
export const v1OwnerAuditPageSchema = page(z.object({
  id, at: date, actorType: z.enum(["owner", "editor", "pairing", "rule", "integration", "system"]),
  actorId: id.nullable(), action: name, targetIds: z.array(id).max(32),
  result: z.string().min(1).max(100), requestId: id,
}))
export const v1IntegrationTestSchema = z.object({
  result: z.enum(['ready', 'unreachable', 'invalidCredentials', 'incompatible']),
  capabilities: z.array(z.string().min(1).max(100)).max(64),
})

const count = z.int().nonnegative()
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

/** One display's active revision with live widget states, for the Overview display wall. Null before its first publication. */
export const v1OwnerDisplayLiveSchema = z.object({ displayId: id, snapshot: v1RuntimeSnapshotSchema.nullable() })

/** An uploaded background image (HAK-126). Renditions are WebP widths the server made. */
export const v1BackgroundImageSchema = z.object({
  id, label: name, width: z.int().positive(), height: z.int().positive(), bytes: z.int().nonnegative(), uploadedAt: date,
  renditions: z.array(z.int().positive()).max(8),
})
export const v1BackgroundImagePageSchema = page(v1BackgroundImageSchema)
/** Images share one household allowance. */
export const v1BackgroundImageUsageSchema = z.object({ usedBytes: z.int().nonnegative(), capBytes: z.int().positive(), count: z.int().nonnegative() })
