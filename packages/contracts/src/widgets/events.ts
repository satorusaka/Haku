// Event kinds a display can react to (doc 29; Extension Runtime doc 11). The host owns the list: each kind names the
// capability of the resource it is about, so a cover's `presents` input can be bound to the event's resource, how long
// it lingers once resolved, how urgent it is, and the reaction it suggests. Integrations raise these through the
// extension runtime's `ctx.events` (HAK-264) or the built-in adapters; they cannot invent a kind or an urgency.
import { z } from 'zod'
import type { V2ValueSchema as Schema } from '../v2-capabilities.ts'

/** What a display does when an event reaches it, from most to least intrusive. */
export const displayReactions = ['cover', 'rotate', 'off'] as const
export type DisplayReaction = (typeof displayReactions)[number]
const reactionRank: Record<DisplayReaction, number> = { off: 0, rotate: 1, cover: 2 }
/** The less intrusive of two reactions: a person can turn a reaction down, never up. */
export const lowerReaction = (a: DisplayReaction, b: DisplayReaction): DisplayReaction => reactionRank[a] <= reactionRank[b] ? a : b

export type DisplayEventKindSpec = {
  title: string
  /** The capability of the event's resource. The cover's presenting input must declare the same one. */
  capability: string
  /** How long a cover stays after the occurrence resolves, such as playback stopping. */
  lingerMs: number
  /** `critical` only exists on host safety kinds. It reaches every display in the home and outranks every cover. */
  urgency: 'normal' | 'critical'
  /** The reaction a display starts with before anyone changes it. */
  suggests: DisplayReaction
  /** The key of the built-in widget a display covers the kind with when no cover page of its own does (doc 35, HAK-417). */
  builtInCover?: string
}
export const displayEventKinds = {
  'media.playing': { title: 'Media playing', capability: 'media.playback.v1', lingerMs: 30_000, urgency: 'normal', suggests: 'cover', builtInCover: 'haku.now-playing' },
  // Smart rotate's calendar signal (ADR-026) as an event: the first 10 minutes of a timed calendar event.
  'calendar.starting': { title: 'Event starting', capability: 'calendar.events.v1', lingerMs: 0, urgency: 'normal', suggests: 'rotate' },
  // The first safety kind: proves critical precedence with the plain built-in cover. Alarm and doorbell follow (HAK-268).
  'safety.smoke': { title: 'Smoke detected', capability: 'sensor.state.v1', lingerMs: 0, urgency: 'critical', suggests: 'cover' },
} as const satisfies Record<string, DisplayEventKindSpec>
export type DisplayEventKind = keyof typeof displayEventKinds
export const isEventKind = (kind: string): kind is DisplayEventKind => Object.hasOwn(displayEventKinds, kind)
export const displayEventKindNames = Object.keys(displayEventKinds) as DisplayEventKind[]
/** A display's reaction per kind (display settings). A kind left out uses the integration's, else the kind's suggestion. */
export const displayReactionsSchema = z.partialRecord(z.enum(displayEventKindNames as [DisplayEventKind, ...DisplayEventKind[]]), z.enum(displayReactions))
export type DisplayReactions = z.infer<typeof displayReactionsSchema>
export const isCriticalKind = (kind: string) => isEventKind(kind) && displayEventKinds[kind].urgency === 'critical'

/** The read-only `$event` scope a cover reads: the kind's title, when it started, and the resource's name. */
export const eventScope: Schema = {
  type: 'object', required: ['kind', 'title', 'at', 'source'],
  properties: {
    kind: { type: 'string', maxLength: 64 },
    title: { type: 'string', maxLength: 80 },
    at: { type: 'string', maxLength: 40 },
    source: { type: 'string', maxLength: 120 },
  },
}

/**
 * One event kind an extension's runtime module may raise, declared in the manifest's `runtime.events`. `suggests` is
 * only where each display starts; `ends` says who ends an occurrence: the module (`resolve`), a timer, or a person.
 */
export const runtimeEventSchema = z.strictObject({
  kind: z.string().max(64).refine(isEventKind, 'Use a host event kind, such as media.playing.'),
  /** Where each display starts. `none` starts it off. */
  suggests: z.enum(['cover', 'rotate', 'none']).optional(),
  ends: z.enum(['resolve', 'timeout', 'action']).default('resolve'),
  timeoutMs: z.int().min(5_000).max(600_000).optional(),
}).refine(item => (item.ends === 'timeout') === (item.timeoutMs !== undefined), { path: ['timeoutMs'], message: 'Set timeoutMs exactly when ends is timeout.' })
export const runtimeEventsSchema = z.array(runtimeEventSchema).max(16)
  .refine(list => new Set(list.map(item => item.kind)).size === list.length, 'Declare each event kind once.')
export type RuntimeEventDeclaration = z.infer<typeof runtimeEventSchema>
/** The reaction a declaration suggests, or the kind's own when it doesn't say. */
export const suggestedReaction = (item: { kind: string; suggests?: 'cover' | 'rotate' | 'none' }): DisplayReaction =>
  item.suggests === 'none' ? 'off' : item.suggests ?? (isEventKind(item.kind) ? displayEventKinds[item.kind].suggests : 'off')

/** Bounds on what one extension may raise (doc 11). */
export const runtimeEventLimits = { perMinute: 10, live: 4, payloadBytes: 2048 } as const

export type WidgetRole = 'owner' | 'editor'
/**
 * Whether a person may set a reaction. Anyone may choose Cover, Rotate or Off for a normal kind; only the Owner may turn
 * a critical kind off, and a critical kind can't be made a rotate, since an alarm must be seen.
 */
export function reactionChangeIssue(kind: string, reaction: DisplayReaction, role: WidgetRole): { code: string; message: string } | undefined {
  if (!isEventKind(kind)) return { code: 'EVENT_UNKNOWN', message: 'Choose a host event kind.' }
  if (!isCriticalKind(kind)) return undefined
  if (reaction === 'rotate') return { code: 'CRITICAL_COVER_ONLY', message: 'Alarms show as a cover or not at all.' }
  if (reaction === 'off' && role !== 'owner') return { code: 'OWNER_ONLY', message: 'Only the Owner can turn alarms off.' }
  return undefined
}

/**
 * What one display does for one occurrence. The integration's choice caps every display's; a display reacts only to
 * resources in its own Space, except critical kinds, which reach the whole home. A normal cover with no published
 * cover widget rotates to a page that shows the resource when there is one, else uses the plain built-in cover.
 */
export function effectiveReaction(input: {
  kind: DisplayEventKind
  integration?: DisplayReaction
  display?: DisplayReaction
  sameSpace: boolean
  hasCover: boolean
  pageShowsResource: boolean
}): DisplayReaction {
  const spec: DisplayEventKindSpec = displayEventKinds[input.kind]
  if (spec.urgency !== 'critical' && !input.sameSpace) return 'off'
  const chosen = lowerReaction(input.integration ?? spec.suggests, input.display ?? input.integration ?? spec.suggests)
  if (chosen === 'cover' && spec.urgency !== 'critical' && !input.hasCover && input.pageShowsResource) return 'rotate'
  if (chosen === 'rotate' && !input.pageShowsResource) return 'off'
  return chosen
}
