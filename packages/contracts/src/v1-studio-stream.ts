import { z } from 'zod'

// The Studio live connection (HAK-422, doc 00 in P-HAK-16). Studio opens GET /api/v1/studio/stream with this subprotocol
// and its session cookie. Frames say what changed, not the data: Studio reads the REST routes again for the topics it
// shows. A missed frame costs at most one refetch, because Studio refetches everything on every (re)connect.

export const v1StudioSubprotocol = 'haku.studio.v1'
/** Studio frames are small: invalidations, and the reports of the resources that just changed. */
export const v1StudioFrameMaxBytes = 64 * 1024
/** Heartbeats come every 15 seconds; after this much silence Studio treats the connection as lost and reconnects. */
export const v1StudioSilenceMs = 45_000

/**
 * What can change. Each topic maps to the Studio queries that show it.
 *
 * - `activity`: an audited change; ids are the entry's targets (displays, pairings, requests, accounts, …).
 * - `displayRequests`: screens waiting to be added (Owner only).
 * - `screen`: a display's screen: paired, unpaired, online, offline, what it shows. Ids are display ids (Owner only).
 * - `notifications`: the account's notification feed.
 * - `display`: a display's draft, publication, settings or name. Ids are display ids.
 * - `displays`: the list of displays in a Space. Ids are Space ids.
 * - `integration`: a connection's status, settings or catalog; not its value reports. Ids are integration ids (Owner only).
 * - `resources`: what Spaces can pick from changed (a resource enabled, renamed, gone, or its connection's state).
 *   Resources are shared by every Space, so ids are empty.
 * - `extensions`: installed extensions and their updates (Owner only).
 * - `people`: accounts, invitations and Space members (Owner only).
 * - `household`: the household's location, time zone, formats and defaults. A connection adding or retiring a calendar,
 *   weather source or media player can change the defaults too, under `resources`.
 * - `space`: a Space was created, renamed or archived. Ids are Space ids.
 */
export const v1StudioTopics = [
  'activity', 'displayRequests', 'screen', 'notifications', 'display', 'displays',
  'integration', 'resources', 'extensions', 'people', 'household', 'space',
] as const
export const v1StudioTopicSchema = z.enum(v1StudioTopics)
export type V1StudioTopic = z.infer<typeof v1StudioTopicSchema>
/** Topics an Editor never receives, whatever its Spaces. */
export const v1StudioOwnerTopics: readonly V1StudioTopic[] = ['activity', 'displayRequests', 'screen', 'people', 'extensions', 'integration']

const counter = z.int().min(1).max(Number.MAX_SAFE_INTEGER)
const frame = z.strictObject({ v: z.literal(1), seq: counter })

export const v1StudioChangeSchema = z.strictObject({
  topic: v1StudioTopicSchema,
  /** The ids that changed. Empty means "anything under this topic". */
  ids: z.array(z.uuid()).max(64),
})
export type V1StudioChange = z.infer<typeof v1StudioChangeSchema>

export const v1StudioResourceValuesSchema = z.strictObject({
  id: z.uuid(),
  availability: z.enum(['ready', 'stale', 'unavailable', 'retired']),
  values: z.record(z.string().max(128), z.unknown()),
})
export type V1StudioResourceValues = z.infer<typeof v1StudioResourceValuesSchema>

export const v1StudioStreamSchema = z.discriminatedUnion('type', [
  /** First frame on every connection: Studio refetches what it shows, because the server doesn't replay. */
  frame.extend({ type: z.literal('sync') }),
  frame.extend({ type: z.literal('heartbeat') }),
  frame.extend({ type: z.literal('changed'), topics: z.array(v1StudioChangeSchema).min(1).max(32) }),
  /** The account's role or Spaces changed: refetch everything. */
  frame.extend({ type: z.literal('access') }),
  /** The session was signed out, revoked or expired. The server closes the connection right after. */
  frame.extend({ type: z.literal('session.ended') }),
  /**
   * The latest reports of resources that changed, for a Space this tab watches: at most one frame a second per Space.
   * Each entry replaces that resource's `availability` and `values` in GET /spaces/:id/resources?values=true. A
   * resource Studio doesn't have yet, or one whose reports are too big for a frame, comes as `changed` `resources`.
   */
  frame.extend({ type: z.literal('values'), spaceId: z.uuid(), resources: z.array(v1StudioResourceValuesSchema).min(1).max(256) }),
])
export type V1StudioStreamFrame = z.infer<typeof v1StudioStreamSchema>

/** Most Spaces one tab watches at once. */
export const v1StudioWatchMax = 16
/**
 * The only frame Studio sends: the Spaces whose resource values it shows now (the editor's, the Overview's). Each
 * replaces the last; an empty list stops values. Spaces the account can't see are ignored.
 */
export const v1StudioClientSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('watch'), spaceIds: z.array(z.uuid()).max(v1StudioWatchMax) }),
])
export type V1StudioClientFrame = z.infer<typeof v1StudioClientSchema>
