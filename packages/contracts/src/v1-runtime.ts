import { z } from 'zod'
import { v1ConfigurationSchema, v1PageIdSchema } from './v1-publication.ts'
import { v2ActionNameSchema, v2CapabilityDefinitionSchema } from './v2-capabilities.ts'
import { iconNameMaxLength, isIconName } from './icons.ts'
import { v1ExtensionImagesSchema } from './extension-images.ts'
import type { WidgetPackage } from './widgets/types.ts'
import { displayEventKindNames, type DisplayEventKind } from './widgets/events.ts'

/**
 * The most one display may ever be sent, checked at publish as if every report were as long as its schema allows, so real
 * snapshots are far smaller. It leaves room for a display's 100 widgets at about 80 KB each (HAK-709).
 */
export const v1SnapshotMaxBytes = 8 * 1024 * 1024
export const v1DisplayFrameMaxBytes = 256 * 1024
export const v1DisplaySubprotocol = 'haku.display.v1'
/** Offered before v1 by displays that understand settings frames (ADR-030). Older displays never receive them. */
export const v1DisplaySettingsSubprotocol = 'haku.display.v1.settings'
const id = z.uuid()
const key = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/)
const receivedAt = z.iso.datetime().nullable()
// A capability report. The server checks it against the capability's report schema before it reaches a display.
const value = z.record(z.string().max(64), z.json())
/** `loading` (doc 30, HAK-322): bound to a usable resource that hasn't reported yet; the display draws a skeleton. */
const inputState = z.discriminatedUnion('availability', [
  z.strictObject({ availability: z.enum(['ready', 'stale']), value, receivedAt: z.iso.datetime() }),
  z.strictObject({ availability: z.literal('unavailable'), value: z.null(), receivedAt }),
  z.strictObject({ availability: z.literal('loading'), value: z.null(), receivedAt: z.null() }),
])
/** Each group's members once, by resource ID; the widget inputs bound to the group leave them out (see v1-group-members.ts). */
const members = z.record(id, z.json()).refine(entries => Object.keys(entries).length <= 3200).optional()
const widgetState = z.strictObject({
  instanceId: id,
  inputs: z.record(key, inputState).refine(inputs => Object.keys(inputs).length <= 32),
  /**
   * The actions the display may send. For a list input (HAK-481) each entry's resource is granted on its own and names
   * it in `resourceId`; the command then names the same resource (HAK-482).
   */
  availableActions: z.array(z.strictObject({ inputKey: key, action: v2ActionNameSchema, resourceId: id.optional() })).max(256),
  /**
   * The entries of list inputs that the display reads on request (history, HAK-481): each bound resource's key, name,
   * icon, colour and place, with the Owner's overrides applied. The display fills each entry with its own history.
   */
  entries: z.record(key, z.array(z.strictObject({ key: id, name: z.string().max(120), icon: z.string().max(64).optional(),
    color: z.enum(['amber', 'blue', 'red', 'green', 'purple', 'teal', 'pink', 'grey']), index: z.int().min(0).max(63) })).max(32))
    .refine(entries => Object.keys(entries).length <= 32).optional(),
  /**
   * The least time between two commands to each controllable input's device, in ms (HAK-349): set by the integration
   * and capability, and enforced on the command route. Absent when no input takes commands.
   */
  commandIntervals: z.record(key, z.number().int().min(0).max(10000)).refine(entries => Object.keys(entries).length <= 32).optional(),
})
/** One state per widget and per complication: up to 100 widgets on a display, each with up to 8 complications (HAK-787). */
const widgetStates = z.array(widgetState).max(900)
/**
 * A widget package as the server stores it (HAK-322). Only its shape is checked here: a client validates it
 * with `validateManifest` against the registry from the handshake, which also holds the extension capabilities.
 */
export const v1StoredPackageSchema = z.looseObject({
  formatVersion: z.literal(1), kind: z.enum(['widget', 'complication']), key: z.string().min(1).max(128), release: z.string().min(1).max(64),
}).transform(value => value as unknown as WidgetPackage)
export const v1WidgetVersionSchema = z.strictObject({
  id,
  definitionId: id,
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  package: v1StoredPackageSchema,
  createdAt: z.iso.datetime(),
})
export type V1WidgetVersion = z.infer<typeof v1WidgetVersionSchema>
/**
 * The capabilities installed extensions define (ADR-031), for Studio to draw and check their widgets as displays do:
 * with these beside the standard registry. As many as the installed extensions define.
 */
export const v1CapabilityListSchema = z.object({ items: z.array(v2CapabilityDefinitionSchema) })
export type V1CapabilityList = z.infer<typeof v1CapabilityListSchema>
/** Smart rotate signals (ADR-026): something started playing, or a calendar event is starting. */
export const v1SmartRotateSignals = ['mediaPlaying', 'calendarEvent'] as const
/** A page Smart rotate chose for the display, until the signal ends or someone navigates (ADR-026, R11). */
const navigation = z.strictObject({
  revisionId: id, navigationId: id, pageId: v1PageIdSchema, returnPageId: v1PageIdSchema, expiresAt: z.iso.datetime(),
  /** What chose the page, for the R11 label. Optional so snapshots cached by an older display still load. */
  signal: z.enum(v1SmartRotateSignals).optional(),
})
/**
 * An event this display shows as a cover now (doc 29, HAK-326). `pageId` is the published cover page for the kind, whose
 * presenting input the snapshot fills with `resourceId`'s report; null shows the plain built-in cover. Rotates arrive as
 * `navigation` instead. `expiresAt` is set once the occurrence resolved and is lingering, or when it ends by a timer.
 */
export const v1DisplayEventSchema = z.strictObject({
  id, kind: z.enum(displayEventKindNames as [DisplayEventKind, ...DisplayEventKind[]]), title: z.string().max(80), at: z.iso.datetime(),
  source: z.string().max(120), resourceId: id, urgency: z.enum(['normal', 'critical']),
  pageId: v1PageIdSchema.nullable(), expiresAt: z.iso.datetime().optional(),
})
export type V1DisplayEvent = z.infer<typeof v1DisplayEventSchema>
/** A page someone chose on the display, so Smart rotate returns there and stops rotating for the current signal. */
export const v1ManualNavigationSchema = z.strictObject({ revisionId: id.toLowerCase(), pageId: v1PageIdSchema })
export type V1ManualNavigation = z.infer<typeof v1ManualNavigationSchema>
const counter = z.int().nonnegative()
const paths = z.array(z.string().min(1).max(16384)).min(1).max(16)
/**
 * Drawings of the Material Symbols and extension icons the revision and its reports use, by name (HAK-300, HAK-335). Displays carry only a few
 * glyphs of their own, so the server sends the rest; the display keeps them with its cached snapshot.
 */
export const v1IconDrawingsSchema = z.record(z.string().max(iconNameMaxLength).refine((name): boolean => isIconName(name), 'A Material Symbols name or an extension icon.'), z.strictObject({ regular: paths, fill: paths }))
  .refine(icons => Object.keys(icons).length <= 400, 'At most 400 icon drawings.')
export type V1IconDrawings = z.infer<typeof v1IconDrawingsSchema>
const frame = z.strictObject({ v: z.literal(1), seq: z.int().positive() })
const commandOutcome = z.enum(['confirmed', 'different', 'failed', 'unknown', 'canceled'])

export const v1CommandRequestSchema = z.strictObject({
  commandId: id.toLowerCase(),
  revisionId: id.toLowerCase(),
  instanceId: id.toLowerCase(),
  inputKey: key,
  action: v2ActionNameSchema,
  /** For a list input (HAK-482): the bound resource of the entry whose control sent it. */
  resourceId: id.toLowerCase().optional(),
  /** For a button on a list's row (HAK-616): the row's key, so commands for different rows never replace each other. */
  row: z.string().min(1).max(256).optional(),
  // Checked against the bound capability's argument schema by the server.
  args: z.record(z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,63}$/), z.union([z.string().max(4096), z.number(), z.boolean(), z.null()]))
    .refine(args => Object.keys(args).length <= 8, 'An action takes at most 8 arguments.'),
})
export const v1CommandSchema = z.strictObject({
  commandId: id,
  revisionId: id,
  status: z.enum(['accepted', 'dispatching', ...commandOutcome.options]),
  expiresAt: z.iso.datetime(),
})

const stateFrame = frame.extend({
  type: z.literal('state'), revisionId: id, projectionVersion: counter, widgets: widgetStates, members,
  /** Drawings for icons that the reports started using since the display last loaded its snapshot. */
  icons: v1IconDrawingsSchema.optional(),
})
const otherFrames = [
  frame.extend({ type: z.literal('sync'), revisionId: id.nullable(), projectionVersion: counter }),
  frame.extend({ type: z.literal('heartbeat') }),
  frame.extend({ type: z.literal('revoked'), pairingId: id }),
  // The Owner asked the screen to reload the display app (HAK-412).
  frame.extend({ type: z.literal('reload') }),
  frame.extend({ type: z.literal('navigation'), ...navigation.shape }),
  // Display settings, the household schedule or a photo list changed (ADR-030): read GET /api/v1/runtime/settings again.
  frame.extend({ type: z.literal('settings'), version: counter, householdVersion: counter, photosVersion: z.string().max(64).optional() }),
  frame.extend({
    type: z.literal('command.result'), revisionId: id, commandId: id,
    outcome: commandOutcome,
  }),
] as const
export const v1DisplayStreamSchema = z.discriminatedUnion('type', [stateFrame, ...otherFrames])

export const v1RuntimeSnapshotSchema = z.strictObject({
  revisionId: id,
  projectionVersion: counter,
  configuration: v1ConfigurationSchema,
  definitions: z.array(v1WidgetVersionSchema).max(100),
  widgets: widgetStates,
  members,
  navigation: navigation.nullable(),
  /** Events showing as covers now, newest first. Absent when there are none. */
  events: z.array(v1DisplayEventSchema).max(8).optional(),
  /**
   * The extension capabilities the widgets use (ADR-031), so controls can build their arguments. Absent when there are none.
   * No count limit: publishing doesn't check one, so a display over it could never load its pages. The server keeps the
   * whole snapshot within `v1SnapshotMaxBytes`.
   */
  capabilities: z.array(v2CapabilityDefinitionSchema).optional(),
  /** Drawings for the icons the configuration, widgets and reports use. Absent when there are none. */
  icons: v1IconDrawingsSchema.optional(),
  /** Where the extension images its widgets show are (HAK-840). Absent when there are none. */
  images: v1ExtensionImagesSchema.optional(),
})
/**
 * `availableActions` are the binding's grants (the actions its placed footprints send) while the report is fresh and
 * control is allowed (HAK-322).
 */
export type V1RuntimeSnapshot = z.infer<typeof v1RuntimeSnapshotSchema>

export type V1RuntimeWidgetState = z.infer<typeof widgetState>
export type V1Navigation = z.infer<typeof navigation>
export type V1RuntimeInputState = z.infer<typeof inputState>
export type V1DisplayStreamFrame = z.infer<typeof v1DisplayStreamSchema>
export type V1CommandRequest = z.infer<typeof v1CommandRequestSchema>
export type V1Command = z.infer<typeof v1CommandSchema>
