import { z } from 'zod'

const uuid = z.uuid()
const issue = z.object({
  path: z.string().max(512), code: z.string().min(1).max(100), message: z.string().min(1).max(512),
})

export const v1HttpProblemSchema = z.object({
  type: z.string(),
  title: z.string().min(1).max(120),
  status: z.int().min(400).max(599),
  requestId: uuid,
  code: z.string().min(1).max(100),
  detail: z.string().min(1).max(512).optional(),
  currentRevisionId: uuid.nullable().optional(),
  issues: z.array(issue).max(100).optional(),
  affectedDisplayIds: z.array(uuid).max(500).optional(),
  affectedRuleIds: z.array(uuid).max(256).optional(),
  /** With INTEGRATION_TEST_FAILED or CONNECTOR_TEST_FAILED: why the connection couldn't be verified. Older servers omit it. */
  testResult: z.enum(['unreachable', 'invalidCredentials', 'incompatible', 'restrictedEndpoint']).optional(),
  /** An extension module's own words for why it stopped, such as a setting it needs (HAK-363). */
  testMessage: z.string().max(500).optional(),
  /** With SETTING_SEARCH_FAILED: the field of the form the extension says is wrong (HAK-842). */
  field: z.string().max(32).optional(),
  /** With GITHUB_RATE_LIMITED: when GitHub takes requests from this server again (HAK-374). */
  retryAt: z.iso.datetime().optional(),
  /** With GITHUB_RATE_LIMITED: whether a connected GitHub account's token was used (HAK-375). */
  githubConnected: z.boolean().optional(),
  /** With INCOMPATIBLE_EXTENSION: the oldest Haku the release works on, when it says (HAK-604). */
  needsHaku: z.string().max(32).optional(),
  /** With EXTENSION_BLOCKED: why the community catalog blocked the release (HAK-764). */
  reason: z.string().max(200).optional(),
  /** With EXTENSION_ARTIFACT_MISMATCH: the release file that failed and its digests (K10). Older servers omit it. */
  artifact: z.object({
    path: z.string().min(1).max(256),
    expectedSha256: z.string().regex(/^[a-f0-9]{64}$/),
    receivedSha256: z.string().regex(/^[a-f0-9]{64}$/),
  }).optional(),
})

export const v1AccountSchema = z.object({
  id: uuid, username: z.string().min(1).max(64), role: z.enum(['owner', 'editor']),
  active: z.boolean(), oidcLinked: z.boolean(),
})

export const v1HouseholdAccountSchema = v1AccountSchema.extend({
  spaceIds: z.array(uuid).optional(),
  lastSeenAt: z.iso.datetime().nullable().optional(),
})

export const v1AccountPageSchema = z.object({
  items: z.array(v1HouseholdAccountSchema).max(100),
  nextCursor: z.string().min(1).max(512).nullable(),
})

export const v1SpaceMemberPageSchema = z.object({
  items: z.array(z.object({ spaceId: uuid, userId: uuid, joinedAt: z.iso.datetime().nullable().optional() })).max(100),
  nextCursor: z.string().min(1).max(512).nullable(),
})

export const v1InvitationSchema = z.object({
  id: uuid, code: z.string().regex(/^[A-Za-z0-9_-]{43}$/), expiresAt: z.iso.datetime(),
})

export const v1PendingInvitationSchema = z.object({
  id: uuid, expiresAt: z.iso.datetime(), spaceIds: z.array(uuid).min(1).max(32),
})

export const v1PendingInvitationPageSchema = z.object({
  items: z.array(v1PendingInvitationSchema).max(100),
  nextCursor: z.string().min(1).max(512).nullable(),
})

export const v1AuthStateSchema = z.object({
  bootstrapRequired: z.boolean(),
  /** The signed-in Owner hasn't finished the guided first-time setup. */
  setupOpen: z.boolean(), oidcAvailable: z.boolean(),
  /** Password sign-in is off: HAKU_OIDC_ONLY is set and the Owner has linked the provider. */
  oidcOnly: z.boolean(),
  /** False in home network mode (ADR-043): plain HTTP, and displays that can't reopen their pages without Haku. */
  encrypted: z.boolean(), account: v1AccountSchema.nullable(),
})

export const v1OidcRedirectSchema = z.object({
  redirectUrl: z.url({ protocol: /^https$/ }),
})

export const v1SessionListSchema = z.array(z.object({
  id: uuid, current: z.boolean(), createdAt: z.iso.datetime(), expiresAt: z.iso.datetime(),
})).max(50)

export const v1SpaceSchema = z.object({
  id: uuid, name: z.string().min(1).max(120), archived: z.boolean(), isDefault: z.boolean().optional(),
})

export const v1SpacePageSchema = z.object({
  items: z.array(v1SpaceSchema).max(100),
  nextCursor: z.string().min(1).max(512).nullable(),
})

export const v1PairingSessionSchema = z.object({
  pairingId: uuid, displayId: uuid, activeRevisionId: uuid.nullable(),
  // Shown while the display loads and if it's retired. Older servers omit it.
  displayName: z.string().min(1).max(120).optional(),
})
