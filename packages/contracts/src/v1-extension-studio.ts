import { v1ExtensionImageSchema } from './extension-images.ts'
import { z } from 'zod'
import {
  extensionDigestSchema, extensionIdSchema, extensionLabelSchema, extensionRepositorySchema, extensionSummarySchema,
  extensionPartsMax, extensionVersionSchema, hakuVersionSchema, v1ExtensionManifestSchema,
} from './v1-extensions.ts'
import { v2CapabilityDefinitionSchema } from './v2-capabilities.ts'
import { v1StoredPackageSchema } from './v1-runtime.ts'
import { v1DisplayLossSchema } from './v1-studio.ts'

const repository = extensionRepositorySchema
const version = extensionVersionSchema
const githubId = z.string().regex(/^[1-9][0-9]{0,15}$/)
const releasePin = z.object({
  version, githubId,
  commit: z.string().regex(/^[a-f0-9]{40}$/),
  manifestDigest: extensionDigestSchema,
})

/** Where an extension comes from: Haku's catalog, the community catalog, or a repository the Owner added (HAK-763). */
export const v1ExtensionOriginSchema = z.enum(['official', 'community', 'own'])
export type V1ExtensionOrigin = z.infer<typeof v1ExtensionOriginSchema>
const catalogStatus = z.enum(['unconfigured', 'ready', 'stale', 'unavailable'])

export const v1ExtensionBrowseSchema = z.object({
  officialStatus: catalogStatus,
  community: z.object({
    enabled: z.boolean(),
    /** Off, not hidden yet, and with something in it: Discover offers to turn it on. */
    offered: z.boolean(),
    /** `null` while it is off. */
    status: catalogStatus.nullable(),
  }),
  items: z.array(z.object({
    repository, origin: v1ExtensionOriginSchema, title: extensionLabelSchema, version: version.nullable(),
    /** The catalog that has it, also when `origin` is `own` because the Owner added its repository. */
    listedIn: v1ExtensionOriginSchema.exclude(['own']).nullable(),
    /** What the community catalog says, so a long list needs none of the releases. */
    author: extensionLabelSchema.nullable(), description: extensionSummarySchema.nullable(),
  })).max(632),
})
export const v1ExtensionCommunitySchema = z.object({ enabled: z.boolean() })

/** A line of a release's notes as plain text. The publisher writes them, so they carry no markup, links or images. */
export const v1ReleaseNoteSchema = z.object({ kind: z.enum(['heading', 'text', 'item']), text: z.string().min(1).max(401) })
export type V1ReleaseNote = z.infer<typeof v1ReleaseNoteSchema>

/** An extension's newest tagged releases, newest first, with whether each can run on this server (K11). */
export const v1ExtensionReleaseListSchema = z.object({
  items: z.array(z.object({
    version, publishedAt: z.iso.datetime().nullable(), prerelease: z.boolean(),
    compatibility: z.enum(['compatible', 'incompatible', 'invalid', 'unknown']),
    /** The oldest Haku an incompatible release works on, when it says. */
    needsHaku: hakuVersionSchema.nullable(),
    /** The GitHub release's text. */
    notes: z.array(v1ReleaseNoteSchema).max(30),
  })).max(10),
  /** The newest compatible release that isn't a prerelease. */
  latestCompatible: version.nullable(),
})

export const v1ExtensionSourceSchema = z.object({ id: z.uuid(), repository, githubId })
export const v1ExtensionSourceListSchema = z.object({ items: z.array(v1ExtensionSourceSchema).max(32) })

/**
 * The GitHub account the Owner connected (HAK-375). `configured` is false when this server has no GitHub OAuth client,
 * so Studio can't offer to connect. `rejected` means GitHub refused the stored token: Haku reads anonymously again.
 */
export const v1GitHubAccountSchema = z.object({
  configured: z.boolean(),
  account: z.object({ login: z.string().min(1).max(39), connectedAt: z.iso.datetime({ offset: true }) }).nullable(),
  rejected: z.boolean(),
})
/** A device sign-in under way: the code to enter at `verificationUri`, and how often to ask whether it was approved. */
export const v1GitHubDeviceFlowSchema = z.object({
  flowId: z.uuid(),
  userCode: z.string().min(1).max(32),
  verificationUri: z.url(),
  expiresAt: z.iso.datetime({ offset: true }),
  interval: z.int().min(1).max(60),
})
export const v1GitHubDeviceStatusSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('pending'), interval: z.int().min(1).max(60) }),
  z.object({ status: z.literal('connected'), account: z.object({ login: z.string().min(1).max(39), connectedAt: z.iso.datetime({ offset: true }) }) }),
  z.object({ status: z.enum(['expired', 'denied']) }),
])

const releasePackages = z.array(z.object({
  key: z.string().min(1).max(128), title: extensionLabelSchema, release: z.string().min(1).max(64),
  /** A widget format 1 package (HAK-330). */
  package: v1StoredPackageSchema,
})).max(extensionPartsMax)

/** What a release holds, for drawing it before it's installed. */
const releaseContents = z.object({
  repository, version,
  manifest: v1ExtensionManifestSchema,
  widgets: releasePackages,
  complications: releasePackages.default([]),
  /** The capabilities this release defines (ADR-031), so Studio draws its widgets' previews before it is installed. */
  capabilities: z.array(v2CapabilityDefinitionSchema).max(extensionPartsMax).default([]),
})

/** The release Discover shows for a repository that isn't installed (HAK-594). It can't be installed from: it carries no pin. */
export const v1ExtensionSummarySchema = releaseContents
  .refine(release => release.version === release.manifest.version && release.repository === release.manifest.repository)
export type V1ExtensionSummary = z.infer<typeof v1ExtensionSummarySchema>

const runtimeWideningList = z.array(z.object({
  kind: z.enum(['code', 'host', 'device', 'location', 'secret', 'actions', 'storage', 'signin', 'events']), text: z.string().max(400),
})).max(64)

export const v1ExtensionPreviewSchema = releasePin.extend(releaseContents.shape).extend({
  origin: v1ExtensionOriginSchema,
  /** Whether the Owner has seen the one-time notice about extensions that run code. */
  codeNoticeSeen: z.boolean().default(false),
  /**
   * What this release's code may do beyond the installed one's, or everything it may do for a new install (HAK-213).
   * Non-empty means installing or updating needs allowRuntime; empty means it applies without asking again.
   */
  runtimeWidening: runtimeWideningList.default([]),
}).refine(release => release.version === release.manifest.version && release.repository === release.manifest.repository)

/** A .haku file the Owner chose, checked but not installed (HAK-600). Installing sends the file again with its digest. */
export const v1ExtensionTestBuildCheckSchema = releaseContents.extend({
  manifestDigest: extensionDigestSchema,
  codeNoticeSeen: z.boolean(),
  /** What the Owner must allow: everything for the first test build, then only what a later one adds. */
  runtimeWidening: runtimeWideningList,
  /** The extension's own icon as the server drew it. */
  icon: z.string().max(400_000).startsWith('data:image/webp;base64,').nullable(),
  /** The installed version this file would replace. */
  replaces: z.object({ id: z.uuid(), version, testBuild: z.boolean() }).nullable(),
  /** Displays that use the extension, which change as soon as it is installed. */
  displayIds: z.array(z.uuid()).max(500),
})
export type V1ExtensionTestBuildCheck = z.infer<typeof v1ExtensionTestBuildCheckSchema>
export const v1ExtensionDeveloperModeSchema = z.object({ enabled: z.boolean() })

/** An unpublished build installed from a file (HAK-600), or sent by `haku dev` on the computer named (HAK-619). */
const testBuild = z.object({ file: z.string().min(1).max(120), uploadedAt: z.iso.datetime(), computer: z.string().min(1).max(120).nullable() })
const installation = z.object({
  /** Null until a test build's extension is installed from GitHub. */
  githubId: githubId.nullable(),
  id: z.uuid(), packageKey: extensionIdSchema, repository, origin: v1ExtensionOriginSchema,
  activeVersion: version, previousVersion: version.nullable(),
  /** Set while a test build is active. `previousVersion` is then the published version it replaced. */
  testBuild: testBuild.nullable(),
})
const storedRelease = releasePin.omit({ githubId: true }).extend({
  /** A test build has no commit. */
  commit: releasePin.shape.commit.nullable(),
  manifest: v1ExtensionManifestSchema,
})

/** Why an update waits for the Owner instead of applying on its own (HAK-393). */
export const v1ExtensionUpdateWaitingSchema = z.enum(['major', 'minor', 'permissions', 'settings', 'releaseChanged', 'releaseRemoved', 'refused'])
export const v1ExtensionUpdatePolicySchema = z.enum(['automatic', 'notify'])

/**
 * An installed extension's updates (HAK-393, doc 13): the policy in force and the extension's own override, the last
 * daily check, the update found and why it waits (null when it may apply on its own after `appliesAfter`, in the
 * 3–5 AM window), skipped versions, the watch after an automatic update, and the last thing Haku did on its own.
 */
export const v1ExtensionUpdateStateSchema = z.object({
  policy: v1ExtensionUpdatePolicySchema,
  override: v1ExtensionUpdatePolicySchema.nullable(),
  /** This Haku can't draw some of the installed release's widgets (HAK-713). */
  outdated: z.boolean(),
  /** Why the community catalog blocked the installed release: its code doesn't run (HAK-764). */
  blocked: extensionSummarySchema.nullable(),
  checkedAt: z.iso.datetime().nullable(),
  problem: z.string().max(64).nullable(),
  skipped: z.array(version).max(20),
  candidate: z.object({
    version, seenAt: z.iso.datetime(), waiting: v1ExtensionUpdateWaitingSchema.nullable(), appliesAfter: z.iso.datetime().nullable(),
  }).nullable(),
  watchUntil: z.iso.datetime().nullable(),
  lastEvent: z.object({ kind: z.enum(['updated', 'rolledBack']), from: version, to: version, at: z.iso.datetime() }).nullable(),
})
export type V1ExtensionUpdateState = z.infer<typeof v1ExtensionUpdateStateSchema>
export const v1ExtensionHouseholdPolicySchema = z.object({ policy: v1ExtensionUpdatePolicySchema })

export const v1ExtensionInstalledListSchema = z.object({
  items: z.array(installation.extend(storedRelease.pick({ manifest: true, commit: true, manifestDigest: true }).shape)
    .extend({ update: v1ExtensionUpdateStateSchema })).max(32),
})

export const v1ExtensionActivationSchema = z.object({
  extension: installation, release: storedRelease,
  affectedDisplayIds: z.array(z.uuid()), integrationIds: z.array(z.uuid()).max(16),
  /** Displays that couldn't take a changed widget and kept the version they were published with (HAK-463). */
  heldDisplayIds: z.array(z.uuid()).max(500),
})

export const v1ExtensionDetailSchema = z.object({
  extension: installation, release: storedRelease, rollback: storedRelease.nullable(),
})

export const v1ExtensionImpactSchema = z.object({
  connections: z.array(z.object({ id: z.uuid(), name: extensionLabelSchema })).max(16),
  displayIds: z.array(z.uuid()).max(500),
})

/** What removing an extension takes with it (HAK-643): its connections, and what each display loses, published or in its draft. */
export const v1ExtensionRemovalSchema = z.object({
  connections: z.array(z.object({ id: z.uuid(), name: extensionLabelSchema })).max(16),
  displays: z.array(v1DisplayLossSchema),
})
export type V1ExtensionRemoval = z.infer<typeof v1ExtensionRemovalSchema>

/** What an update takes off displays because the new release can't show it, for the Owner to confirm (HAK-659). */
export const v1ExtensionUpdateImpactSchema = z.object({
  displays: z.array(z.object({
    id: z.uuid(), name: z.string(),
    /** The titles of the widgets that go. */
    widgets: z.array(z.string()),
    /** The titles of the complications that leave a page which stays. */
    complications: z.array(z.string()),
    /** It shows photos the new release can't bring up to date. */
    photos: z.boolean(),
    /**
     * The labels of the extension's icons it shows that the new release no longer has (doc 34). The update still goes
     * ahead; each place then shows its widget's default icon.
     */
    icons: z.array(z.string()).default([]),
  })),
})
export type V1ExtensionUpdateImpact = z.infer<typeof v1ExtensionUpdateImpactSchema>

/** The update an installed extension should take, verified, or null when it's current (HAK-394). */
export const v1ExtensionUpdateCheckSchema = z.object({ update: v1ExtensionPreviewSchema.nullable() })

export type V1ExtensionPreview = z.infer<typeof v1ExtensionPreviewSchema>
export type V1ExtensionReleaseList = z.infer<typeof v1ExtensionReleaseListSchema>

/** The icons installed extensions add, for Studio's icon picker (doc 34, HAK-337). Path data only. */
export const v1ExtensionIconListSchema = z.object({
  items: z.array(z.object({
    /** `<extension id>:<icon>`. */
    name: z.string(),
    label: z.string(),
    keywords: z.array(z.string()),
    extension: z.object({ id: z.uuid(), title: z.string() }),
    regular: z.array(z.string()),
    fill: z.array(z.string()),
  })),
})
export type V1ExtensionIconList = z.infer<typeof v1ExtensionIconListSchema>

/** Where installed extensions' own images are, by full name, for Studio's previews (HAK-840). */
export const v1ExtensionImageListSchema = z.object({ images: z.record(z.string(), v1ExtensionImageSchema) })
