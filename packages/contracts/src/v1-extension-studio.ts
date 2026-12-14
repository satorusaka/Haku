import { z } from 'zod'
import {
  extensionDigestSchema, extensionIdSchema, extensionLabelSchema, extensionRepositorySchema,
  extensionVersionSchema, v1ExtensionManifestSchema, v1JsonConnectorSchema,
} from './v1-extensions.ts'
import { v2StoredWidgetPackageSchema } from './v2-widgets.ts'

const repository = extensionRepositorySchema
const version = extensionVersionSchema
const githubId = z.string().regex(/^[1-9][0-9]{0,15}$/)
const releasePin = z.object({
  version, githubId,
  commit: z.string().regex(/^[a-f0-9]{40}$/),
  manifestDigest: extensionDigestSchema,
})

export const v1ExtensionBrowseSchema = z.object({
  curatedStatus: z.enum(['unconfigured', 'ready', 'stale', 'unavailable']),
  items: z.array(z.object({
    repository, curated: z.boolean(), title: extensionLabelSchema, version: version.nullable(),
  })).max(132),
})

/** An extension's newest tagged releases, newest first, with whether each can run on this server (K11). */
export const v1ExtensionReleaseListSchema = z.object({
  items: z.array(z.object({
    version, publishedAt: z.iso.datetime().nullable(), prerelease: z.boolean(),
    compatibility: z.enum(['compatible', 'incompatible', 'invalid', 'unknown']),
    serverMajor: z.int().positive().nullable(),
  })).max(10),
  /** The newest compatible release that isn't a prerelease. */
  latestCompatible: version.nullable(),
})

export const v1ExtensionSourceSchema = z.object({ id: z.uuid(), repository, githubId })
export const v1ExtensionSourceListSchema = z.object({ items: z.array(v1ExtensionSourceSchema).max(32) })

export const v1ExtensionPreviewSchema = releasePin.extend({
  repository,
  curated: z.boolean(),
  manifest: v1ExtensionManifestSchema,
  widgets: z.array(z.object({
    key: z.string().min(1).max(128), title: extensionLabelSchema, release: z.string().min(1).max(64), package: v2StoredWidgetPackageSchema,
  })).max(8),
  hasConnector: z.boolean(),
  connector: v1JsonConnectorSchema.nullable(),
  /** Whether the Owner has seen the one-time notice about extensions that run code. */
  codeNoticeSeen: z.boolean().default(false),
  /**
   * What this release's code may do beyond the installed one's, or everything it may do for a new install (HAK-213).
   * Non-empty means installing or updating needs allowRuntime; empty means it applies without asking again.
   */
  runtimeWidening: z.array(z.object({
    kind: z.enum(['code', 'host', 'device', 'location', 'secret', 'actions', 'storage']), text: z.string().max(400),
  })).max(64).default([]),
}).refine(release => release.version === release.manifest.version && release.repository === release.manifest.repository)

const installation = releasePin.pick({ githubId: true }).extend({
  id: z.uuid(), packageKey: extensionIdSchema, repository, curated: z.boolean(),
  activeVersion: version, previousVersion: version.nullable(),
})
const storedRelease = releasePin.omit({ githubId: true }).extend({
  manifest: v1ExtensionManifestSchema, connector: v1JsonConnectorSchema.nullable(),
})

export const v1ExtensionInstalledListSchema = z.object({
  items: z.array(installation.extend(storedRelease.pick({ manifest: true, commit: true, manifestDigest: true }).shape)).max(32),
})

export const v1ExtensionActivationSchema = z.object({
  extension: installation, release: storedRelease,
  affectedDisplayIds: z.array(z.uuid()), integrationIds: z.array(z.uuid()).max(16),
})

export const v1ExtensionDetailSchema = z.object({
  extension: installation, release: storedRelease, rollback: storedRelease.nullable(),
})

export const v1ExtensionImpactSchema = z.object({
  connections: z.array(z.object({ id: z.uuid(), name: extensionLabelSchema })).max(16),
  displayIds: z.array(z.uuid()).max(500),
})

export const v1ExtensionConnectionTestSchema = z.object({
  result: z.enum(['ready', 'unreachable', 'invalidCredentials', 'incompatible', 'restrictedEndpoint']),
  resourceCount: z.int().nonnegative(),
  /** The first values read during the test (K13), in the order the service lists them. Older servers omit it. */
  preview: z.array(z.object({
    key: z.string().min(1).max(128), label: z.string().min(1).max(120),
    value: z.number().nullable(), unit: z.string().max(32).optional(),
  })).max(5).optional(),
})

export const v1ExtensionConnectionSchema = z.object({
  id: z.uuid(), name: extensionLabelSchema, endpoint: z.string().max(2048), allowPrivateEndpoint: z.boolean(),
})

export type V1ExtensionPreview = z.infer<typeof v1ExtensionPreviewSchema>
export type V1ExtensionReleaseList = z.infer<typeof v1ExtensionReleaseListSchema>
