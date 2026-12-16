import { z } from 'zod'
import { v1ConfigurationSchema, v1PageIdSchema } from './v1-publication.ts'
import { v2ActionNameSchema, v2CapabilityDefinitionSchema } from './v2-capabilities.ts'
import { v2StoredWidgetPackageSchema } from './v2-widgets.ts'
import { isIconName } from './icons.ts'

export const v1SnapshotMaxBytes = 2 * 1024 * 1024
export const v1DisplayFrameMaxBytes = 256 * 1024
export const v1DisplaySubprotocol = 'haku.display.v1'
/** Offered before v1 by displays that understand settings frames (ADR-030). Older displays never receive them. */
export const v1DisplaySettingsSubprotocol = 'haku.display.v1.settings'
const id = z.uuid()
const key = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/)
const receivedAt = z.iso.datetime().nullable()
// A capability report. The server checks it against the capability's report schema before it reaches a display.
const value = z.record(z.string().max(64), z.json())
const inputState = z.discriminatedUnion('availability', [
  z.strictObject({ availability: z.enum(['ready', 'stale']), value, receivedAt: z.iso.datetime() }),
  z.strictObject({ availability: z.literal('unavailable'), value: z.null(), receivedAt }),
])
/** Each group's members once, by resource ID; the widget inputs bound to the group leave them out (see v1-group-members.ts). */
const members = z.record(id, z.json()).refine(entries => Object.keys(entries).length <= 3200).optional()
const widgetState = z.strictObject({
  instanceId: id,
  inputs: z.record(key, inputState).refine(inputs => Object.keys(inputs).length <= 32),
  availableActions: z.array(z.strictObject({ inputKey: key, action: v2ActionNameSchema })).max(16),
})
export const v1WidgetVersionSchema = z.strictObject({
  id,
  definitionId: id,
  digest: z.string().regex(/^[a-f0-9]{64}$/),
  package: v2StoredWidgetPackageSchema,
  createdAt: z.iso.datetime(),
})
/** Smart rotate signals (ADR-026): something started playing, or a calendar event is starting. */
export const v1SmartRotateSignals = ['mediaPlaying', 'calendarEvent'] as const
/** A page Smart rotate chose for the display, until the signal ends or someone navigates (ADR-026, R11). */
const navigation = z.strictObject({
  revisionId: id, navigationId: id, pageId: v1PageIdSchema, returnPageId: v1PageIdSchema, expiresAt: z.iso.datetime(),
  /** What chose the page, for the R11 label. Optional so snapshots cached by an older display still load. */
  signal: z.enum(v1SmartRotateSignals).optional(),
})
/** A page someone chose on the display, so Smart rotate returns there and stops rotating for the current signal. */
export const v1ManualNavigationSchema = z.strictObject({ revisionId: id.toLowerCase(), pageId: v1PageIdSchema })
export type V1ManualNavigation = z.infer<typeof v1ManualNavigationSchema>
const counter = z.int().nonnegative()
const paths = z.array(z.string().min(1).max(16384)).min(1).max(16)
/**
 * Drawings of the Material Symbols the revision and its reports use, by name (HAK-300). Displays carry only a few
 * glyphs of their own, so the server sends the rest; the display keeps them with its cached snapshot.
 */
export const v1IconDrawingsSchema = z.record(z.string().max(64).refine((name): boolean => isIconName(name), 'A Material Symbols name.'), z.strictObject({ regular: paths, fill: paths }))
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

export const v1DisplayStreamSchema = z.discriminatedUnion('type', [
  frame.extend({ type: z.literal('sync'), revisionId: id.nullable(), projectionVersion: counter }),
  frame.extend({
    type: z.literal('state'), revisionId: id, projectionVersion: counter, widgets: z.array(widgetState).max(100), members,
    /** Drawings for icons that the reports started using since the display last loaded its snapshot. */
    icons: v1IconDrawingsSchema.optional(),
  }),
  frame.extend({ type: z.literal('heartbeat') }),
  frame.extend({ type: z.literal('revoked'), pairingId: id }),
  frame.extend({ type: z.literal('navigation'), ...navigation.shape }),
  // Display settings or the household schedule changed (ADR-030): read GET /api/v1/runtime/settings again.
  frame.extend({ type: z.literal('settings'), version: counter, householdVersion: counter }),
  frame.extend({
    type: z.literal('command.result'), revisionId: id, commandId: id,
    outcome: commandOutcome,
  }),
])

export const v1RuntimeSnapshotSchema = z.strictObject({
  revisionId: id,
  projectionVersion: counter,
  configuration: v1ConfigurationSchema,
  definitions: z.array(v1WidgetVersionSchema).max(100),
  widgets: z.array(widgetState).max(100),
  members,
  navigation: navigation.nullable(),
  /** The extension capabilities the widgets use (ADR-031), so controls can build their arguments. Absent when there are none. */
  capabilities: z.array(v2CapabilityDefinitionSchema).max(32).optional(),
  /** Drawings for the icons the configuration, widgets and reports use. Absent when there are none. */
  icons: v1IconDrawingsSchema.optional(),
})
export type V1RuntimeSnapshot = z.infer<typeof v1RuntimeSnapshotSchema>
export type V1RuntimeWidgetState = z.infer<typeof widgetState>
export type V1Navigation = z.infer<typeof navigation>
export type V1RuntimeInputState = z.infer<typeof inputState>
export type V1DisplayStreamFrame = z.infer<typeof v1DisplayStreamSchema>
export type V1CommandRequest = z.infer<typeof v1CommandRequestSchema>
export type V1Command = z.infer<typeof v1CommandSchema>
