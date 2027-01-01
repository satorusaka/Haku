import { z } from 'zod'
import { v1PageIdSchema } from './v1-publication.ts'

// Shared contract for device-first pairing, the Studio notification tray and the display overview (HAK-404, doc 01 in
// P-HAK-13). Server, Display and Studio work build on these types in parallel.

const id = z.uuid()
const date = z.iso.datetime()
const name = z.string().min(1).max(120)

// ---------------------------------------------------------------------------------------------------------------
// Codes

/** The characters a code uses: digits and capitals without 0/O and 1/I/L, so a code reads and types without doubt. */
export const displayRequestCodeAlphabet = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
export const displayRequestCodeLength = 6
/** A code as the server sends and compares it: six characters, upper case, no separator. */
export const displayRequestCodeSchema = z.string().regex(/^[2-9A-HJKMNP-Z]{6}$/)

/** Upper-cases what someone typed and drops spaces, dots and dashes; the result may still be invalid. */
export function normalizeDisplayRequestCode(input: string) {
  return input.toUpperCase().replace(/[\s·.\-_]/g, '')
}

/** "K7Q4MX" → "K7Q·4MX", the way the screen, the tray and Activity show it. */
export function formatDisplayRequestCode(code: string) {
  return code.length === displayRequestCodeLength ? `${code.slice(0, 3)}·${code.slice(3)}` : code
}

// ---------------------------------------------------------------------------------------------------------------
// What a screen says about itself

/** The browser's viewport in CSS pixels and its pixel ratio, as the display measures them. */
export const v1ScreenReportSchema = z.strictObject({
  widthCssPx: z.int().min(160).max(10000),
  heightCssPx: z.int().min(160).max(10000),
  devicePixelRatio: z.number().min(0.5).max(8),
})
export type V1ScreenReport = z.infer<typeof v1ScreenReportSchema>

/** The server's short reading of the browser's user agent and address. Never sent by the browser itself. */
export const v1ScreenClientSchema = z.object({
  browser: z.string().min(1).max(60),
  os: z.string().min(1).max(60),
  address: z.string().min(1).max(64),
})
export type V1ScreenClient = z.infer<typeof v1ScreenClientSchema>

// ---------------------------------------------------------------------------------------------------------------
// Display requests: the screen's side (no sign-in)

/** Header that carries a waiting screen's secret on check-in and claim. */
export const displayRequestSecretHeader = 'x-haku-display-request'

/** POST /api/v1/display-requests */
export const v1DisplayRequestCreateSchema = z.strictObject({ screen: v1ScreenReportSchema })
export const v1DisplayRequestCreatedSchema = z.object({
  id,
  /** Opaque token the screen keeps (localStorage) and sends in displayRequestSecretHeader. Shown once. */
  secret: z.string().min(32).max(128),
  code: displayRequestCodeSchema,
  codeExpiresAt: date,
  /** How often the screen should check in. The request ends about a minute after the last check-in. */
  checkInSeconds: z.int().min(1).max(60),
})
export type V1DisplayRequestCreated = z.infer<typeof v1DisplayRequestCreatedSchema>

/**
 * GET /api/v1/display-requests/current (secret header). A request that ended (expired, claimed, or the server forgot
 * it) answers 410 DISPLAY_REQUEST_ENDED; the screen then starts a new one.
 */
export const v1DisplayRequestCheckInSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('waiting'), code: displayRequestCodeSchema, codeExpiresAt: date }),
  /** The Owner approved: the screen claims its pairing next. */
  z.object({ state: z.literal('approved'), displayId: id, displayName: name }),
  z.object({ state: z.literal('denied') }),
])
export type V1DisplayRequestCheckIn = z.infer<typeof v1DisplayRequestCheckInSchema>
// POST /api/v1/display-requests/current/claim (secret header) answers v1PairingSessionSchema and sets the
// haku_display cookie, exactly as pairing does today.

// ---------------------------------------------------------------------------------------------------------------
// Display requests: the Owner's side

/** A screen waiting to be added. The code is included so the tray can show it (decided 18 Dec 2026). */
export const v1DisplayRequestSchema = z.object({
  id,
  code: displayRequestCodeSchema,
  screen: v1ScreenReportSchema,
  client: v1ScreenClientSchema,
  createdAt: date,
  lastSeenAt: date,
})
export type V1DisplayRequest = z.infer<typeof v1DisplayRequestSchema>
/** GET /api/v1/display-requests: every waiting request, newest first (at most 20 exist). */
export const v1DisplayRequestListSchema = z.object({ items: z.array(v1DisplayRequestSchema).max(20) })

/** POST /api/v1/display-requests/approve */
export const v1DisplayRequestApproveSchema = z.strictObject({
  code: displayRequestCodeSchema,
  target: z.discriminatedUnion('kind', [
    /** A new display in this Space, sized from the screen's report. */
    z.strictObject({ kind: z.literal('new'), name, spaceId: id }),
    /** An existing display; its current pairing, if any, is revoked when the screen claims. */
    z.strictObject({ kind: z.literal('existing'), displayId: id }),
  ]),
})
export type V1DisplayRequestApprove = z.infer<typeof v1DisplayRequestApproveSchema>
/** Unknown or expired codes answer 404 DISPLAY_REQUEST_NOT_FOUND; too many wrong codes answer 429. */
export const v1DisplayRequestApprovedSchema = z.object({ requestId: id, displayId: id, created: z.boolean() })
// POST /api/v1/display-requests/:requestId/deny answers 204.

// ---------------------------------------------------------------------------------------------------------------
// Presence: what a paired screen reports, for the display overview (HAK-412)

/**
 * POST /api/v1/runtime/presence (display cookie), when the shown page changes and with each reconnect.
 * pageId is null while the display shows Settings or a cover.
 */
export const v1DisplayPresenceReportSchema = z.strictObject({
  revisionId: id.toLowerCase().nullable(),
  pageId: v1PageIdSchema.nullable(),
  screen: v1ScreenReportSchema,
  appVersion: z.string().min(1).max(64),
})
export type V1DisplayPresenceReport = z.infer<typeof v1DisplayPresenceReportSchema>

/** GET /api/v1/displays/:displayId/screen (Studio). null when no browser is paired. */
export const v1DisplayScreenSchema = z.object({
  pairingId: id,
  pairedAt: date,
  lastSeenAt: date,
  online: z.boolean(),
  client: v1ScreenClientSchema,
  screen: v1ScreenReportSchema.nullable(),
  appVersion: z.string().min(1).max(64).nullable(),
  /** The page on the screen and since when, or the last one known while offline. */
  showing: z.object({ revisionId: id.nullable(), pageId: v1PageIdSchema.nullable(), since: date }).nullable(),
}).nullable()
export type V1DisplayScreen = z.infer<typeof v1DisplayScreenSchema>

// ---------------------------------------------------------------------------------------------------------------
// Notifications (Studio tray)

const displayRef = z.object({ id, name })
const notificationBase = { id: z.string().min(1).max(128), at: date, unread: z.boolean() }

/**
 * One tray row. The server sends facts and Studio writes the words. Kinds Studio doesn't know are dropped by the
 * client, so the server can add kinds later.
 */
export const v1NotificationSchema = z.discriminatedUnion('kind', [
  /** Stays at the top until the request is approved, denied or ends. Owners only. */
  z.object({ ...notificationBase, kind: z.literal('displayRequest'), request: v1DisplayRequestSchema }),
  z.object({ ...notificationBase, kind: z.literal('displayPaired'), display: displayRef, code: displayRequestCodeSchema.nullable() }),
  /** Derived: a paired display not seen for 10 minutes. Disappears when it's back. */
  z.object({ ...notificationBase, kind: z.literal('displayOffline'), display: displayRef, lastSeenAt: date }),
  /** Haku updated an extension on its own (HAK-397). Owners only. */
  z.object({ ...notificationBase, kind: z.literal('extensionUpdated'), extension: z.object({ id: z.string().min(1).max(200), label: name, repository: z.string().max(200) }), from: z.string().max(64), to: z.string().max(64) }),
  /** Haku rolled an automatic update back because it broke the extension's connections (HAK-398). Owners only. */
  z.object({ ...notificationBase, kind: z.literal('extensionRolledBack'), extension: z.object({ id: z.string().min(1).max(200), label: name, repository: z.string().max(200) }), from: z.string().max(64), to: z.string().max(64) }),
  /**
   * Derived: an update waiting for the Owner, with why (null when the extension's policy is "notify"). Disappears once
   * it's applied or skipped. Owners only.
   */
  z.object({ ...notificationBase, kind: z.literal('extensionUpdateAvailable'), extension: z.object({ id: z.string().min(1).max(200), label: name, repository: z.string().max(200) }), version: z.string().max(64),
    reason: z.enum(['major', 'minor', 'permissions', 'settings', 'releaseChanged', 'releaseRemoved', 'refused']).nullable() }),
  /**
   * Derived: a Haku update left an extension with widgets it can't draw, and the extension won't update on its own
   * (HAK-713). `version` is the installed one. Disappears once another version is installed. Owners only.
   */
  z.object({ ...notificationBase, kind: z.literal('extensionOutdated'), extension: z.object({ id: z.string().min(1).max(200), label: name, repository: z.string().max(200) }), version: z.string().max(64) }),
  /** Derived: the community catalog blocked the installed release, so Haku stopped it (HAK-764). Owners only. */
  z.object({ ...notificationBase, kind: z.literal('extensionBlocked'), extension: z.object({ id: z.string().min(1).max(200), label: name, repository: z.string().max(200) }), reason: z.string().max(200) }),
  /** Derived: a build `haku dev` sent waits for the Owner: the first one, or one that needs new access (HAK-621). Owners only. */
  z.object({ ...notificationBase, kind: z.literal('extensionBuildWaiting'), extension: z.object({ id: z.string().min(1).max(200), label: name, repository: z.string().max(200) }),
    computer: name, first: z.boolean() }),
  z.object({ ...notificationBase, kind: z.literal('integrationDisconnected'), integration: z.object({ id, name }) }),
  /**
   * Derived: a display that couldn't take a widget's new version and kept the one it was published with (HAK-463),
   * with the first reason. Disappears once the display is published again or the widget goes back to that version.
   */
  z.object({ ...notificationBase, kind: z.literal('displayHeldBack'), display: displayRef, widget: z.object({ label: name }),
    kept: z.string().max(64), latest: z.string().max(64), problem: z.object({ code: z.string().max(64), message: z.string().max(512) }).nullable() }),
])
export type V1Notification = z.infer<typeof v1NotificationSchema>
export const v1NotificationKinds = ['displayRequest', 'displayPaired', 'displayOffline', 'extensionUpdated', 'extensionRolledBack', 'extensionUpdateAvailable', 'extensionOutdated', 'extensionBlocked', 'extensionBuildWaiting', 'integrationDisconnected', 'displayHeldBack'] as const

/** GET /api/v1/notifications: newest first, display requests first of all. */
export const v1NotificationFeedSchema = z.object({
  items: z.array(z.unknown()).max(50),
  unreadCount: z.int().nonnegative(),
  readThrough: date.nullable(),
})
/** Parses a feed and drops rows of kinds this client doesn't know. */
export function parseNotificationFeed(value: unknown) {
  const feed = v1NotificationFeedSchema.parse(value)
  return { ...feed, items: feed.items.flatMap(item => {
    const parsed = v1NotificationSchema.safeParse(item)
    return parsed.success ? [parsed.data] : []
  }) }
}
/** PUT /api/v1/notifications/read: everything at or before readThrough counts as read. Answers 204. */
export const v1NotificationReadSchema = z.strictObject({ readThrough: date })

// ---------------------------------------------------------------------------------------------------------------
// Display overview actions (HAK-412)

/**
 * PATCH /api/v1/displays/:displayId (Owner): rename, move to another Space, or both. Moving keeps the screen paired;
 * widgets that read resources the new Space isn't shared show as unavailable until they are shared there.
 */
export const v1DisplayUpdateSchema = z.strictObject({
  name: name.optional(),
  spaceId: id.optional(),
}).refine(value => value.name !== undefined || value.spaceId !== undefined, { message: 'Nothing to change' })
export type V1DisplayUpdate = z.infer<typeof v1DisplayUpdateSchema>

/**
 * POST /api/v1/displays/:displayId/reload (Owner): asks the screen to reload the display app. `delivered` counts the
 * open connections that got it; 0 means the screen is offline and nothing happens.
 */
export const v1DisplayReloadSchema = z.object({ delivered: z.int().nonnegative() })
export type V1DisplayReload = z.infer<typeof v1DisplayReloadSchema>

/** One audit entry that names the display, for its Activity card. */
export const v1DisplayActivitySchema = z.object({
  id,
  at: date,
  action: z.string().min(1).max(64),
  actorType: z.enum(['owner', 'editor', 'pairing', 'rule', 'integration', 'system']),
  actorId: id.nullable(),
  /** The account's username for people, otherwise null. */
  actorName: z.string().max(64).nullable(),
  targetIds: z.array(id).max(32),
})
/** GET /api/v1/displays/:displayId/activity?limit=&cursor= (Owner): newest first, last 30 days. */
export const v1DisplayActivityPageSchema = z.object({
  items: z.array(v1DisplayActivitySchema).max(100),
  nextCursor: z.string().nullable(),
})
export type V1DisplayActivity = z.infer<typeof v1DisplayActivitySchema>

/** A browser's short name: "Chrome 131" on "Android 14". `touch` is for callers that can see the screen. */
export function describeBrowser(userAgent: string | undefined, touch = false): Pick<V1ScreenClient, 'browser' | 'os'> {
  const agent = userAgent ?? ''
  const version = (pattern: RegExp) => agent.match(pattern)?.[1]?.split('.')[0]
  const browser = /Edg\//.test(agent) ? `Edge ${version(/Edg\/([\d.]+)/)}`
    : /Firefox\//.test(agent) ? `Firefox ${version(/Firefox\/([\d.]+)/)}`
      : /SamsungBrowser\//.test(agent) ? `Samsung Internet ${version(/SamsungBrowser\/([\d.]+)/)}`
        : /(?:Chrome|CriOS)\//.test(agent) ? `${/Chromium\//.test(agent) ? 'Chromium' : 'Chrome'} ${version(/(?:Chrome|CriOS)\/([\d.]+)/)}`
          : /Safari\//.test(agent) && /Version\//.test(agent) ? `Safari ${version(/Version\/([\d.]+)/)}`
            : 'Browser'
  const os = /iPad/.test(agent) ? 'iPadOS'
    : /iPhone/.test(agent) ? 'iOS'
      : /Android/.test(agent) ? `Android${agent.match(/Android ([\d]+)/) ? ' ' + agent.match(/Android ([\d]+)/)![1] : ''}`
        : /CrOS/.test(agent) ? 'ChromeOS'
          : /Windows/.test(agent) ? 'Windows'
            // iPadOS asks for desktop pages as a Mac; a touch screen is the only tell, and a server can't see it.
            : /Mac OS X|Macintosh/.test(agent) ? touch ? 'iPadOS' : 'macOS'
              : /Linux|X11/.test(agent) ? 'Linux'
                : 'Unknown'
  return { browser: browser.replace(/ undefined$/, ''), os }
}
