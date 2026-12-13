// Widget package format version 2 (ADR-031). A package is data: one layout per footprint,
// built from Haku primitives and styled through the system's roles, palette and transitions.
import { z } from 'zod'
import { v2CapabilityNameSchema, v2CombinableCapabilities, v2ResolveField, v2StandardCapabilities, type V2CapabilityRegistry, type V2ScalarSchema, type V2ValueSchema } from './v2-capabilities.ts'
import { v2IconNames, type V2IconName } from './v2-icons.ts'
import { isSegmentedShowMode, segmentedArrangements, segmentedShowModes, type SegmentedArrangement, type SegmentedShowMode } from './segmented-layout.ts'
import { v2SettingDeclaration, type V2SettingDeclaration } from './v2-settings.ts'

export { v2StandardCapabilities, type V2CapabilityContract, type V2CapabilityRegistry } from './v2-capabilities.ts'

export const v2WidgetPackageMaxBytes = 256 * 1024

// Provisional render budgets (HAK-106 measures the final numbers on the reference kiosk).
export const v2WidgetBudgets = {
  maxDepth: 12,
  minNodesPerLayout: 32,
  nodesPerCell: 16,
  maxNodesPerLayout: 256,
  maxRepeatItems: 400,
  maxRenderedNodesPerLayout: 1600,
  maxExpressionOperations: 32,
  maxIcons: 64,
  maxIconBytes: 8 * 1024,
} as const

/** The More drawer's limits (HAK-143): its own budget, apart from any layout's. A pair counts as two rows. */
export const v2DrawerBudgets = { maxSections: 4, maxRows: 8, maxLabel: 24 } as const

export function v2NodeBudget(footprint: V2Footprint) {
  if (footprint === 'full') return v2WidgetBudgets.maxNodesPerLayout
  const { cols, rows } = parseFootprint(footprint)
  return Math.min(v2WidgetBudgets.maxNodesPerLayout, Math.max(v2WidgetBudgets.minNodesPerLayout, v2WidgetBudgets.nodesPerCell * cols * rows))
}

// Display reference surfaces (Solid chassis) used for palette contrast checks.
const referenceSurface = { light: '#f4f4f2', dark: '#1a1b1e' } as const

const key = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/)
const boundedText = (max: number) => z.string().min(1).max(max).refine(value => !/[\p{Cc}\p{Cs}]/u.test(value))
const scalar = z.union([z.string().max(512).refine(value => !/[\p{Cs}\0]/u.test(value)), z.number(), z.boolean(), z.null()])
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Use a six-digit hex colour such as #3a7bd5.')
const capabilityName = v2CapabilityNameSchema

const footprintKey = z.string().regex(/^(?:[1-9]|[1-3][0-9]|40)x(?:[1-9]|[1-3][0-9]|40)$|^full$/, "Use a footprint such as '2x2', or 'full'.")
export type V2Footprint = string
function parseFootprint(footprint: string) {
  const [cols = 0, rows = 0] = footprint.split('x').map(Number)
  return { cols, rows }
}

// Expressions: a fixed, bounded set. No JavaScript.
export type V2Expression =
  | string | number | boolean | null
  | { bind: string }
  | { op: 'compare'; cmp: 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte'; args: [V2Expression, V2Expression] }
  | { op: 'and' | 'or'; args: V2Expression[] }
  | { op: 'not'; arg: V2Expression }
  | { op: 'default'; args: [V2Expression, V2Expression] }
  | { op: 'join'; args: V2Expression[]; separator: string }
  /** True when the list holds the value; a missing or non-list `list` is false. */
  | { op: 'includes'; list: V2Expression; value: V2Expression }
  /** The smallest or largest number in a list, or in a field of its items: a week's lowest low. Null when there is none. */
  | { op: 'min' | 'max'; list: V2Expression; field?: string; where?: V2Expression; limit?: number }
  /**
   * `minutes` is whole minutes from now until a time, for countdowns such as "20 MIN TO GO"; `hour` is the hour alone, as an
   * hourly forecast labels its columns (08, or 8 AM); `elapsed` is how long ago a time was, short: 12 min, 3 hr, 2 days.
   * `day` names a time's day as an agenda heads it: Today, Tomorrow, else the weekday and date (Wed 9 Dec); `weekday` is the
   * short weekday alone (Wed), as a forecast heads its columns. `dayOffset` is
   * the number of days from today to that day, 0 today and -1 yesterday, on the display's clock; it is a number, so it
   * compares (a calendar keeps the events of its next few days).
   */
  | { op: 'format'; value: V2Expression; style: 'number' | 'percent' | 'date' | 'time' | 'hour' | 'hourOfDay' | 'duration' | 'relative' | 'minutes' | 'elapsed' | 'capitalize' | 'day' | 'weekday' | 'dayOffset'; digits?: V2Expression; unit?: string; pad?: 2; round?: 'down' }
  | { op: 'scale'; value: V2Expression; domain: [number, number]; steps: number }
  | { op: 'clamp'; value: V2Expression; min: number; max: number }
  /** The case whose key equals the value (as text), else `otherwise`: a weather condition to its colour or its words. */
  | { op: 'match'; value: V2Expression; cases: Record<string, string | number | boolean | null>; otherwise?: string | number | boolean | null }

/**
 * The list setting a repeat walks, when its items are `{ bind: 'setting.X' }` or a default whose first branch is that
 * bind; null otherwise. The setting's kind and choices are the caller's to check.
 */
export function v2RepeatItemSetting(items: V2Expression): string | null {
  if (items === null || typeof items !== 'object') return null
  if ('bind' in items) {
    const [root, name, ...rest] = items.bind.split('.')
    return root === 'setting' && name !== undefined && rest.length === 0 ? name : null
  }
  return items.op === 'default' ? v2RepeatItemSetting(items.args[0]) : null
}

/** The label and icon of a repeated value of a list setting: a fixed choice's own, else the value itself. */
export function v2ListItemChoice(declaration: V2SettingDeclaration | undefined, value: unknown): { label: string; icon?: V2IconName } | null {
  if (declaration?.kind !== 'list' || typeof value !== 'string') return null
  if (!Array.isArray(declaration.of.choices)) return { label: value }
  const choice = declaration.of.choices.find(item => item.value === value)
  return choice ? { label: choice.label, ...(choice.icon ? { icon: choice.icon } : {}) } : { label: value }
}

const bindPath = z.string().max(128).regex(/^[A-Za-z0-9][A-Za-z0-9_-]*(?:\.[A-Za-z0-9_-]+){0,4}$/)
const expression: z.ZodType<V2Expression> = z.lazy(() => z.union([
  scalar,
  z.strictObject({ bind: bindPath }),
  z.strictObject({ op: z.literal('compare'), cmp: z.enum(['eq', 'ne', 'gt', 'gte', 'lt', 'lte']), args: z.tuple([expression, expression]) }),
  z.strictObject({ op: z.enum(['and', 'or']), args: z.array(expression).min(2).max(8) }),
  z.strictObject({ op: z.literal('not'), arg: expression }),
  z.strictObject({ op: z.literal('default'), args: z.tuple([expression, expression]) }),
  z.strictObject({ op: z.literal('join'), args: z.array(expression).min(2).max(8), separator: z.string().max(16) }),
  z.strictObject({ op: z.literal('includes'), list: expression, value: expression }),
  // where (with item and index in scope) and limit keep part of the list first, as a repeat does: the days a list shows.
  z.strictObject({ op: z.enum(['min', 'max']), list: expression, field: z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,63}$/).optional(), where: expression.optional(), limit: z.int().min(1).max(v2WidgetBudgets.maxRepeatItems).optional() }),
  z.strictObject({
    op: z.literal('format'), value: expression, style: z.enum(['number', 'percent', 'date', 'time', 'hour', 'hourOfDay', 'duration', 'relative', 'minutes', 'elapsed', 'capitalize', 'day', 'weekday', 'dayOffset']),
    // pad: 2 left-pads a one-digit result with a figure space (U+2007), which renderers draw as a hidden digit, so a column
    // of numbers or hours keeps its width and lines up on the last digit.
    digits: expression.optional(), unit: boundedText(16).optional(), pad: z.literal(2).optional(),
    // round: 'down' counts whole minutes left, as transit boards do: 3:49 reads 3, and under a minute reads 0.
    round: z.literal('down').optional(),
  }).refine(({ style, pad }) => pad === undefined || style === 'number' || style === 'hourOfDay' || style === 'minutes', {
    path: ['pad'], message: 'Only number, hourOfDay and minutes formatting take pad.',
  }).refine(({ style, round }) => round === undefined || style === 'minutes', {
    path: ['round'], message: 'Only minutes formatting takes round.',
  }).refine(({ style, digits }) => style === 'number' || digits === undefined ||
    (typeof digits === 'number' && Number.isInteger(digits) && digits >= 0 && digits <= 3), {
    path: ['digits'], message: 'Only number formatting supports a digits expression.',
  }),
  z.strictObject({ op: z.literal('scale'), value: expression, domain: z.tuple([z.number(), z.number()]), steps: z.int().min(2).max(9) }),
  z.strictObject({ op: z.literal('clamp'), value: expression, min: z.number(), max: z.number() }),
  z.strictObject({
    op: z.literal('match'), value: expression,
    cases: z.record(z.string().max(64), scalar).refine(cases => Object.keys(cases).length >= 1 && Object.keys(cases).length <= 24, 'A match has 1 to 24 cases.'),
    otherwise: scalar.optional(),
  }),
]))

// Colour: a semantic token, an author palette entry, or a step of a ramp (accent or palette).
const colorToken = z.enum(['primary', 'secondary', 'tertiary', 'accent', 'success', 'warning', 'danger', 'fill', 'fillStrong'])
/** `series` picks one of six theme accents by number (wrapping), so a list's entries keep their own colour: a calendar's dot. */
export type V2Color = z.infer<typeof colorToken> | { palette: string } | { ramp: 'accent' | { palette: string }; step: V2Expression; steps: number }
  | { series: V2Expression }
const color: z.ZodType<V2Color> = z.union([
  colorToken,
  z.strictObject({ series: expression }),
  z.strictObject({ palette: key }),
  z.strictObject({ ramp: z.union([z.literal('accent'), z.strictObject({ palette: key })]), step: expression, steps: z.int().min(2).max(9) }),
])

const typeRole = z.enum(['display', 'title', 'body', 'label', 'caption'])
const transition = z.enum(['crossfade', 'blurSwap', 'slide', 'numberRoll'])
// Gaps count 4 px steps; half steps give the 6 and 14 px spacings of the ADR-032 boards.
const gap = z.number().min(0).max(8).multipleOf(0.5)
const items = z.strictObject({ bind: bindPath })
const imageSource = z.union([z.strictObject({ asset: key }), z.strictObject({ bind: bindPath })])

type Common = {
  id?: string
  when?: V2Expression
  /** Takes an equal share of the space its stack leaves, and may shrink below its content (which then clips or scrolls). */
  grow?: boolean
  accent?: boolean
  priority?: 'required' | 'preferred' | 'optional'
  transition?: z.infer<typeof transition>
}
type Control = { input: string; action: string }
/**
 * Surface controls (ADR-032): a control that is a layout's root owns the whole tile, and its optional `content`
 * draws on the surface. Content never takes touches of its own, so it may not hold controls. A control with content
 * may also be a region: a child of the root horizontal stack, or of a horizontal stack directly inside a vertical
 * root, which owns that part of the tile to its edges (the target stepper of a climate tile, HAK-144).
 */
type SurfaceContent = { content?: V2WidgetNode[]; contentLayout?: 'named' }
export type V2Axis = 'horizontal' | 'vertical'
/** A named Haku icon, a bundled asset, the icon a string setting names (ADR-033), or the icon of a repeated choice. */
/** `{ item: 'icon', setting }` takes the Owner's pick for the item in an optionIcons setting, else the item's own icon. */
export type V2IconRef = { name: V2IconName } | { asset: string } | { setting: string } | { item: 'icon'; setting?: string }
export type V2WidgetNode = Common & (
  | { type: 'stack'; axis?: 'vertical' | 'horizontal'; gap?: number; align?: 'start' | 'center' | 'end' | 'stretch'; justify?: 'start' | 'center' | 'end' | 'between'; inset?: number; children: V2WidgetNode[] }
  | { type: 'grid'; columns: number; gap?: number; children: V2WidgetNode[] }
  | { type: 'overlay'; children: V2WidgetNode[] }
  /** An inset screen for dense data (charts, dot matrices, lists): the only place a widget draws a well (ADR-032). */
  | { type: 'well'; axis?: 'vertical' | 'horizontal'; gap?: number; align?: 'start' | 'center' | 'end' | 'stretch'; justify?: 'start' | 'center' | 'end' | 'between'; children: V2WidgetNode[] }
  | { type: 'spacer' }
  | { type: 'text'; text: V2Expression; role: z.infer<typeof typeRole>; weight?: 'regular' | 'medium' | 'bold'; tabular?: boolean; lines?: number; overflow?: 'marquee'; case?: 'original'; color?: V2Color }
  | { type: 'value'; value: V2Expression; unit?: V2Expression; role?: z.infer<typeof typeRole>; weight?: 'regular' | 'medium' | 'bold'; tabular?: boolean; color?: V2Color }
  /**
   * `fill`, when true, draws the filled glyph: for a state the glyph alone shows (locked, detected, active). `chip` sets the
   * glyph in a 40 px round chip, lit with the tile and amber with the attention tone (a cover's or a garage door's glyph).
   */
  /** `spin`, while true, turns the glyph slowly (a fan that is on); it holds still in low power and under reduced motion. */
  | { type: 'icon'; icon: V2IconRef; fill?: V2Expression; label?: V2Expression; size?: 'small' | 'medium'; chip?: boolean; color?: V2Color; spin?: V2Expression }
  /** `aspect: square` draws the largest square its stack has room for (a cover). */
  | { type: 'image'; source: { asset: string } | { bind: string }; fit?: 'fit' | 'fill'; aspect?: 'square' }
  | { type: 'time'; hourCycle?: V2Expression }
  /** Today's date: `long` (Saturday 21 Nov), `short` (Sat 21), `weekday` (Saturday), `day` (21) or `monthYear` (November 2026). */
  | { type: 'date'; style: 'long' | 'short' | 'weekday' | 'day' | 'monthYear'; role?: z.infer<typeof typeRole> }
  /** Track progress that counts forward between reports: `position` seconds measured `at` a time, while `running`. */
  | { type: 'progress'; position: V2Expression; duration: V2Expression; at?: V2Expression; running?: V2Expression; placeholder?: V2Expression; showTimes?: boolean; color?: V2Color; axis?: V2Axis; input?: string; seek?: string; seekable?: V2Expression }
  /**
   * `groupBy` draws `heading` (in the scope of the run's first item) before each run of items whose value differs from the
   * one before: an agenda's day headings. Headings count against the limit's rendered nodes like the template does.
   */
  | { type: 'repeat'; items: V2Expression; where?: V2Expression; limit: number; axis?: 'vertical' | 'horizontal'; gap?: number; justify?: 'start' | 'center' | 'end' | 'between'; template: V2WidgetNode; groupBy?: { value: V2Expression; heading: V2WidgetNode } }
  | { type: 'gridRepeat'; items: V2Expression; where?: V2Expression; limit: number; flow: 'row' | 'column'; lines: number; gap?: number; cell: V2WidgetNode }
  | { type: 'shape'; shape: 'rect' | 'roundedSquare' | 'circle' | 'capsule' | 'rule'; fill: V2Color }
  /** `indeterminate`, when true, draws a turning arc in place of the value: something moving whose progress isn't known. */
  | { type: 'ring'; value: V2Expression; indeterminate?: V2Expression; color?: V2Color }
  /**
   * A bar fills from 0 to `value` on a 0–100 scale. With `from` it fills only between `from` and `value`, and `min` and `max`
   * set the scale's ends: a day's low to high across the week's span.
   */
  | { type: 'bar'; value: V2Expression; from?: V2Expression; min?: V2Expression; max?: V2Expression; axis?: 'horizontal' | 'vertical'; color?: V2Color }
  | { type: 'sparkline'; points: { bind: string }; limit: number; color?: V2Color }
  | { type: 'chart'; kind: 'line' | 'bar' | 'heatmap'; series: { bind: string }; limit: number; color?: V2Color }
  /** `mixed` is true when a group is partly on: the surface is half lit (ADR-032), with a count in the content. */
  /** Inside a tile, a `chip` toggle with an `icon` draws as a round chip that is lit when on (a climate power chip). */
  | ({ type: 'toggle'; value: V2Expression; presentation?: 'lit' | 'chip'; mixed?: V2Expression; icon?: V2IconRef } & Control & SurfaceContent)
  /** `actionCases` picks the action from a value (a cover's state: open when closed, close when open, stop while it moves); `action` is the rest. */
  | ({ type: 'button'; label?: V2Expression; icon?: V2IconRef; color?: V2Color; disabled?: V2Expression; args?: Record<string, V2Expression>; presentation?: 'flat' | 'pill' | 'chip'
    actionCases?: { value: V2Expression; cases: Record<string, string> } } & Control & SurfaceContent)
  /** `slats` draws a blind: slats from the top for the closed amount. `stop` is a lit Stop chip in the corner while `when` holds. */
  /** `gradient: warmth` paints the track warm to cool (colour temperature); `limits` narrow min and max to the device's own range. */
  | ({ type: 'slider'; value: V2Expression; min: number; max: number; step: number; axis?: V2Axis; presentation?: 'groove' | 'bar' | 'track' | 'slats'; icons?: { low: V2IconRef; high: V2IconRef }; tap?: { action: string; value: V2Expression }
    stop?: { action: string; when: V2Expression }; gradient?: 'warmth'; limits?: { min?: V2Expression; max?: V2Expression } } & Control & SurfaceContent)
  /** `limits` narrow min, max and step to the resource's own bounds (a thermostat's range) when they bind to numbers. */
  | ({ type: 'stepper'; value: V2Expression; axis?: V2Axis; unit?: string;
    limits?: { min?: V2Expression; max?: V2Expression; step?: V2Expression }
    /** `split` draws the caption over the value on a divider that breaks around it, with the controls at one edge (`trailing` by default). */
    presentation?: 'split'; caption?: V2Expression; controls?: 'leading' | 'trailing' }
    & ({ min: number; max: number; step: number; options?: undefined; labels?: undefined }
      /** `labels` shows an option by a name of its own ("medium" as "Mid"); others show with a capital first letter. */
      | { options: { bind: string }; labels?: Record<string, string>; min?: undefined; max?: undefined; step?: undefined })
    & Control & SurfaceContent)
  /**
   * One option from a list, sent as the action's one text argument (HAK-142); the option equal to `value` is lit.
   * `options` are items, as a repeat's are. A segment shows its label, its icon, or both (`show`); a label comes from
   * `labels`, else the fixed choice's, else the option capitalised, and an icon from the `iconSetting` the Owner picks
   * (HAK-151), else `icons`, else the fixed choice's.
   */
  | ({ type: 'segmented'; value: V2Expression; options: V2Expression; where?: V2Expression; limit: number; arrangement?: SegmentedArrangement
    labels?: Record<string, string>; icons?: Record<string, V2IconName>; iconSetting?: string; show?: SegmentedShowMode; showSetting?: string
    /** `original` shows an option without a label of its own as the device gives it, rather than capitalised. */
    case?: 'original' } & Control)
  | { type: 'slot'; slot: string }
  /** The More button (HAK-143): opens the widget's drawer. Placed by the widget; the system draws it. */
  | { type: 'more' }
)

/** One option from a list in the More drawer (HAK-143): the segmented control's options, drawn by the system. */
export type V2DrawerChoice = Control & {
  kind: 'choice'; label: string; value: V2Expression; options: V2Expression; where?: V2Expression
  labels?: Record<string, string>; icons?: Record<string, V2IconName>; iconSetting?: string; when?: V2Expression
}
/** A row of the More drawer. The widget says what each row is; the system owns layout, look and motion. */
export type V2DrawerRow = V2DrawerChoice
  /** Two choices side by side under one section (swing up/down and left/right). */
  | { kind: 'pair'; rows: [V2DrawerChoice, V2DrawerChoice]; when?: V2Expression }
  | (Control & { kind: 'stepper'; label: string; value: V2Expression; min: number; max: number; step: number; unit?: string
    limits?: { min?: V2Expression; max?: V2Expression; step?: V2Expression }; when?: V2Expression })
  /** A switch drawn as its glyph (`icon`, `power` unless given), filled and lit when on. */
  | (Control & { kind: 'toggle'; label: string; value: V2Expression; icon?: V2IconName; when?: V2Expression })
  /**
   * A level on a groove track (a light's brightness or warmth, ADR-039 amendment): drag or tap to set it, sent on release.
   * `limits` narrow min and max to the device's range; `gradient: warmth` paints the track warm to cool.
   */
  | (Control & { kind: 'level'; label: string; value: V2Expression; min: number; max: number; step: number; unit?: string
    limits?: { min?: V2Expression; max?: V2Expression }; gradient?: 'warmth'; when?: V2Expression })
  /**
   * A switch for each item of a list (a group's members, ADR-039 amendment): `itemLabel` names it and `value` says whether
   * it is on, both with the item in scope. A tap sends the action with `args` (evaluated for the item) and the opposite of
   * `value` as the action's boolean argument. Up to 8 show; past that, Show all opens them on a page of their own.
   */
  | (Control & { kind: 'toggles'; label: string; items: V2Expression; itemLabel: V2Expression; value: V2Expression
    args?: Record<string, V2Expression>; when?: V2Expression })
/** The More drawer: sections of rows, titled by the tile's label unless `title` says otherwise. */
export type V2Drawer = { title?: V2Expression; sections: { label?: string; when?: V2Expression; rows: V2DrawerRow[] }[] }

const iconRef = z.union([
  z.strictObject({ name: z.enum(v2IconNames, { error: 'Use a name from the Haku icon set (v2IconNames), or bundle the icon in assets.' }) }),
  z.strictObject({ asset: key }),
  // The icon named by a string setting, so the Owner can pick it (ADR-033). Its default must name a Haku icon.
  z.strictObject({ setting: key }),
  // The icon of the fixed choice a repeat over a list setting is drawing.
  // The icon of the fixed choice a repeat over a list setting is drawing; with `setting`, the Owner's pick for that item in an
  // optionIcons setting comes first, so a chip and a drawer row over the same options show one icon (ADR-039 amendment).
  z.strictObject({ item: z.literal('icon'), setting: key.optional() }),
])
const common = {
  id: key.optional(),
  when: expression.optional(),
  grow: z.boolean().optional(),
  accent: z.boolean().optional(),
  priority: z.enum(['required', 'preferred', 'optional']).optional(),
  transition: transition.optional(),
}
const control = { input: key, action: key }
const axis = z.enum(['horizontal', 'vertical'])
const content = { content: z.array(z.lazy(() => node)).min(1).max(8).optional(), contentLayout: z.literal('named').optional() }
const node: z.ZodType<V2WidgetNode> = z.lazy(() => (z.discriminatedUnion('type', [
  z.strictObject({
    ...common, type: z.literal('stack'), axis: z.enum(['vertical', 'horizontal']).optional(), gap: gap.optional(),
    align: z.enum(['start', 'center', 'end', 'stretch']).optional(), justify: z.enum(['start', 'center', 'end', 'between']).optional(),
    // Side padding in spacing units, so a row can sit in from the tile's inset while its siblings keep the full width.
    inset: z.number().min(0.5).max(8).multipleOf(0.5).optional(),
    children: z.array(node).min(1).max(32),
  }),
  z.strictObject({ ...common, type: z.literal('grid'), columns: z.int().min(1).max(12), gap: gap.optional(), children: z.array(node).min(1).max(48) }),
  z.strictObject({
    ...common, type: z.literal('well'), axis: z.enum(['vertical', 'horizontal']).optional(), gap: gap.optional(),
    align: z.enum(['start', 'center', 'end', 'stretch']).optional(), justify: z.enum(['start', 'center', 'end', 'between']).optional(),
    children: z.array(node).min(1).max(32),
  }),
  z.strictObject({ ...common, type: z.literal('overlay'), children: z.array(node).min(2).max(3) }),
  z.strictObject({ ...common, type: z.literal('spacer') }),
  z.strictObject({
    ...common, type: z.literal('text'), text: expression, role: typeRole, weight: z.enum(['regular', 'medium', 'bold']).optional(), tabular: z.boolean().optional(),
    lines: z.int().min(1).max(4).optional(), overflow: z.literal('marquee').optional(),
    /** `original` keeps the text's own case where its role would change it (a caption is upper case). */
    case: z.literal('original').optional(), color: color.optional(),
  }),
  z.strictObject({ ...common, type: z.literal('value'), value: expression, unit: expression.optional(), role: typeRole.optional(), weight: z.enum(['regular', 'medium', 'bold']).optional(), tabular: z.boolean().optional(), color: color.optional() }),
  z.strictObject({ ...common, type: z.literal('icon'), icon: iconRef, fill: expression.optional(), label: expression.optional(), size: z.enum(['small', 'medium']).optional(), chip: z.boolean().optional(), color: color.optional(), spin: expression.optional() }),
  z.strictObject({ ...common, type: z.literal('image'), source: imageSource, fit: z.enum(['fit', 'fill']).optional(), aspect: z.literal('square').optional() }),
  z.strictObject({ ...common, type: z.literal('time'), hourCycle: expression.optional() }),
  z.strictObject({ ...common, type: z.literal('date'), style: z.enum(['long', 'short', 'weekday', 'day', 'monthYear']), role: typeRole.optional() }),
  z.strictObject({
    ...common, type: z.literal('progress'), position: expression, duration: expression, at: expression.optional(), running: expression.optional(),
    placeholder: expression.optional(), showTimes: z.boolean().optional(), color: color.optional(),
    /** A vertical progress fills from the bottom, with the remaining time above it and the elapsed time below (HAK-160). */
    axis: axis.optional(),
    /**
     * A seekable progress (HAK-161): `seek` names an action of `input` that takes one number, the position in seconds.
     * The bar then scrubs while `seekable` is true (default true) and timing is known; otherwise it stays read-only.
     */
    input: key.optional(), seek: key.optional(), seekable: expression.optional(),
  }),
  z.strictObject({
    ...common, type: z.literal('repeat'), items: expression, where: expression.optional(), limit: z.int().min(1).max(v2WidgetBudgets.maxRepeatItems),
    axis: z.enum(['vertical', 'horizontal']).optional(), gap: gap.optional(), justify: z.enum(['start', 'center', 'end', 'between']).optional(), template: node,
    groupBy: z.strictObject({ value: expression, heading: node }).optional(),
  }),
  z.strictObject({
    ...common, type: z.literal('gridRepeat'), items: expression, where: expression.optional(), limit: z.int().min(1).max(v2WidgetBudgets.maxRepeatItems),
    flow: z.enum(['row', 'column']), lines: z.int().min(1).max(64), gap: gap.optional(), cell: node,
  }),
  z.strictObject({ ...common, type: z.literal('shape'), shape: z.enum(['rect', 'roundedSquare', 'circle', 'capsule', 'rule']), fill: color }),
  z.strictObject({ ...common, type: z.literal('ring'), value: expression, indeterminate: expression.optional(), color: color.optional() }),
  z.strictObject({
    ...common, type: z.literal('bar'), value: expression, from: expression.optional(), min: expression.optional(), max: expression.optional(),
    axis: z.enum(['horizontal', 'vertical']).optional(), color: color.optional(),
  }),
  z.strictObject({ ...common, type: z.literal('sparkline'), points: items, limit: z.int().min(2).max(v2WidgetBudgets.maxRepeatItems), color: color.optional() }),
  z.strictObject({
    ...common, type: z.literal('chart'), kind: z.enum(['line', 'bar', 'heatmap']), series: items,
    limit: z.int().min(1).max(v2WidgetBudgets.maxRepeatItems), color: color.optional(),
  }),
  z.strictObject({
    ...common, ...control, ...content, type: z.literal('toggle'), value: expression, presentation: z.enum(['lit', 'chip']).optional(),
    mixed: expression.optional(), icon: iconRef.optional(),
  }),
  z.strictObject({
    ...common, ...control, ...content, type: z.literal('button'), label: expression.optional(), icon: iconRef.optional(),
    /** The glyph's colour; a secondary glyph marks a lesser control beside the main ones, as Media's power. */
    color: color.optional(),
    disabled: expression.optional(),
    /**
     * Inside a tile: `flat` (default) is a glyph target region, as in Media transport; `pill` is a filled capsule with its
     * label; `chip` is a round glyph target whose `label` only names it for screen readers, on the selected disc when `accent`.
     */
    presentation: z.enum(['flat', 'pill', 'chip']).optional(),
    args: z.record(key, expression).refine(args => Object.keys(args).length <= 8, 'A button passes at most 8 arguments.').optional(),
    /**
     * The action for each value of an expression, with `action` for any other value: one target that opens a closed
     * garage door, closes an open one and stops one that is moving. Every case takes the same arguments.
     */
    actionCases: z.strictObject({
      value: expression,
      cases: z.record(boundedText(64), key).refine(cases => Object.keys(cases).length >= 1 && Object.keys(cases).length <= 8, 'Give 1 to 8 action cases.'),
    }).optional(),
  }),
  z.strictObject({
    ...common, ...control, ...content, type: z.literal('slider'), value: expression, min: z.number(), max: z.number(), step: z.number().positive(),
    /**
     * An inline slider's look (HAK-159): `groove` for values you set (volume), `bar` for values you mostly read. `track`
     * is the older name for `groove` and still validates, so saved packages keep working.
     */
    presentation: z.enum(['groove', 'bar', 'track', 'slats']).optional(),
    /**
     * Glyphs at the two ends of an inline slider's track (HAK-160): `low` at the start (left, or the bottom when vertical)
     * and `high` at the end. While a vertical slider is dragged, its value shows in place of the high glyph.
     */
    icons: z.strictObject({ low: iconRef, high: iconRef }).optional(),
    axis: axis.optional(), tap: z.strictObject({ action: key, value: expression }).optional(),
    /**
     * A Stop chip the surface slider draws in its top trailing corner while `when` holds (a blind that is moving). A tap
     * sends `action`, which takes no arguments, straight away.
     */
    stop: z.strictObject({ action: key, when: expression }).optional(),
    /** Paints the track (or the tile, on a surface slider) warm to cool, for a light's colour temperature in kelvin. */
    gradient: z.literal('warmth').optional(),
    /** The device's own range (a light's warmth), narrowing min and max when they bind to numbers. */
    limits: z.strictObject({ min: expression.optional(), max: expression.optional() }).optional(),
  }),
  // A stepper steps through a range (min, max, step) or through a list of options; the two never mix.
  z.strictObject({
    ...common, ...control, ...content, type: z.literal('stepper'), value: expression,
    min: z.number().optional(), max: z.number().optional(), step: z.number().positive().optional(), options: items.optional(),
    labels: z.record(boundedText(64), boundedText(16)).refine(labels => Object.keys(labels).length <= 16, 'A list stepper names at most 16 options.').optional(),
    axis: axis.optional(), unit: boundedText(8).optional(),
    limits: z.strictObject({ min: expression.optional(), max: expression.optional(), step: expression.optional() }).optional(),
    presentation: z.literal('split').optional(), caption: expression.optional(), controls: z.enum(['leading', 'trailing']).optional(),
  }),
  z.strictObject({
    ...common, ...control, type: z.literal('segmented'), value: expression, options: expression, where: expression.optional(),
    limit: z.int().min(1).max(10), arrangement: z.enum(segmentedArrangements).optional(),
    labels: z.record(boundedText(64), boundedText(16)).refine(labels => Object.keys(labels).length <= 16, 'A segmented control names at most 16 options.').optional(),
    icons: z.record(boundedText(64), z.enum(v2IconNames, { error: 'Use a name from the Haku icon set (v2IconNames).' }))
      .refine(icons => Object.keys(icons).length <= 16, 'A segmented control gives at most 16 options an icon.').optional(),
    iconSetting: key.optional(),
    show: z.enum(segmentedShowModes).optional(), showSetting: key.optional(), case: z.literal('original').optional(),
  }),
  z.strictObject({ ...common, type: z.literal('slot'), slot: key }),
  z.strictObject({ ...common, type: z.literal('more') }),
]) as unknown as z.ZodType<V2WidgetNode>))

const drawerLabel = boundedText(v2DrawerBudgets.maxLabel)
const drawerChoice = z.strictObject({
  kind: z.literal('choice'), label: drawerLabel, ...control, value: expression, options: expression, where: expression.optional(),
  labels: z.record(boundedText(64), boundedText(16)).refine(labels => Object.keys(labels).length <= 16, 'A drawer choice names at most 16 options.').optional(),
  icons: z.record(boundedText(64), z.enum(v2IconNames, { error: 'Use a name from the Haku icon set (v2IconNames).' }))
    .refine(icons => Object.keys(icons).length <= 16, 'A drawer choice gives at most 16 options an icon.').optional(),
  iconSetting: key.optional(), when: expression.optional(),
})
const drawerRow = z.discriminatedUnion('kind', [
  drawerChoice,
  z.strictObject({ kind: z.literal('pair'), rows: z.tuple([drawerChoice, drawerChoice]), when: expression.optional() }),
  z.strictObject({
    kind: z.literal('stepper'), label: drawerLabel, ...control, value: expression, min: z.number(), max: z.number(), step: z.number().positive(),
    unit: boundedText(8).optional(), limits: z.strictObject({ min: expression.optional(), max: expression.optional(), step: expression.optional() }).optional(),
    when: expression.optional(),
  }),
  z.strictObject({
    kind: z.literal('toggle'), label: drawerLabel, ...control, value: expression,
    icon: z.enum(v2IconNames, { error: 'Use a name from the Haku icon set (v2IconNames).' }).optional(), when: expression.optional(),
  }),
  z.strictObject({
    kind: z.literal('level'), label: drawerLabel, ...control, value: expression, min: z.number(), max: z.number(), step: z.number().positive(),
    unit: boundedText(8).optional(), limits: z.strictObject({ min: expression.optional(), max: expression.optional() }).optional(),
    gradient: z.literal('warmth').optional(), when: expression.optional(),
  }),
  z.strictObject({
    kind: z.literal('toggles'), label: drawerLabel, ...control, items: expression, itemLabel: expression, value: expression,
    args: z.record(key, expression).refine(args => Object.keys(args).length <= 7, 'A toggles row passes at most 7 arguments.').optional(),
    when: expression.optional(),
  }),
])
const drawer = z.strictObject({
  title: expression.optional(),
  sections: z.array(z.strictObject({ label: drawerLabel.optional(), when: expression.optional(), rows: z.array(drawerRow).min(1).max(v2DrawerBudgets.maxRows) }))
    .min(1).max(v2DrawerBudgets.maxSections),
}).refine(value => value.sections.flatMap(section => section.rows).reduce((sum, row) => sum + (row.kind === 'pair' ? 2 : 1), 0) <= v2DrawerBudgets.maxRows,
  `A drawer holds at most ${v2DrawerBudgets.maxRows} rows; a pair counts as 2.`) as z.ZodType<V2Drawer>

/** A background colour that names a palette entry, not an expression over the data. */
export const isPaletteRef = (value: unknown): value is { palette: string } =>
  typeof value === 'object' && value !== null && !('op' in value) && 'palette' in value

// `when` on a colour or image background: while it's false the tile shows the system surface (Media with nothing playing).
const background = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('system') }),
  // A palette colour, or an expression over the data (ADR-032): #rrggbb, such as a weather condition matched to a colour,
  // or an image whose average colour is taken (album artwork). The fallback palette colour paints the tile while there is
  // no usable colour (no artwork, or while it loads), so a widget that is always tinted never shows the system surface.
  z.strictObject({
    kind: z.literal('color'), color: z.union([z.strictObject({ palette: key }), expression]), fallback: z.strictObject({ palette: key }).optional(),
    when: expression.optional(),
  }),
  z.strictObject({ kind: z.literal('gradient'), from: z.strictObject({ palette: key }), to: z.strictObject({ palette: key }), angle: z.int().min(0).max(359).optional() }),
  // `scrim: low` darkens only the foot of the image, under the text, rather than the lower two thirds; `edges` darkens
  // the head as well, for a header over the artwork.
  z.strictObject({ kind: z.literal('image'), source: imageSource, scrim: z.enum(['low', 'edges']).optional(), when: expression.optional() }),
])

const shape = z.enum(['standard', 'capsule'])
const layout = z.strictObject({
  footprint: footprintKey,
  /** Overrides the shape for this footprint; see v2LayoutShape for the default. */
  shape: shape.optional(),
  /** Overrides the package's background for this footprint, such as full-bleed artwork on a large Media tile. */
  background: background.optional(),
  /** The tile's inset for this footprint, in spacing units (4 px on the reference display); 3.5 by default. */
  padding: z.number().min(1).max(8).multipleOf(0.5).optional(),
  root: node,
  ambient: node.optional(),
  interactive: node.optional(),
  slots: z.record(key, z.strictObject({ footprint: footprintKey })).refine(slots => Object.keys(slots).length <= 8, 'A Full Page layout declares at most 8 slots.').optional(),
})

/** Several resources on one input, merged by the server ('combine'). A per-resource mode ('each') is designed but not yet allowed. */
export const v2MultipleInputSchema = z.strictObject({ max: z.int().min(2).max(8), mode: z.literal('combine') })
export type V2MultipleInput = z.infer<typeof v2MultipleInputSchema>

const structure = z.strictObject({
  formatVersion: z.literal(2),
  key: z.string().max(128).regex(/^[a-z0-9]+(?:[.-][a-z0-9]+)+$/),
  release: boundedText(64),
  title: boundedText(120),
  /**
   * `multiple` lets the Owner bind several resources to one input, in order (multi-resource inputs). In `combine` mode the
   * server merges their reports into one, by the capability's combine rule, so the layouts read a single report; only
   * capabilities with such a rule (v2CombinableCapabilities) allow it.
   */
  inputs: z.record(key, z.strictObject({ capability: capabilityName, multiple: v2MultipleInputSchema.optional() })).refine(inputs => Object.keys(inputs).length <= 32, 'A widget declares at most 32 inputs.')
    .refine(inputs => !Object.hasOwn(inputs, 'status'), 'status is reserved for the widget\'s status; name the input something else.'),
  settings: z.record(key, v2SettingDeclaration).refine(settings => Object.keys(settings).length <= 32, 'A widget declares at most 32 settings.'),
  settingDefaults: z.never({ error: 'settingDefaults was replaced by settings (see ADR-035)' }).optional(),
  palette: z.record(key, z.strictObject({ light: hex, dark: hex })).refine(palette => Object.keys(palette).length <= 16, 'A palette holds at most 16 colours.').optional(),
  /**
   * `lit` lights the tile while true. `attention` turns it amber while true: a state worth noticing, such as a garage
   * door left open, a door unlocked or an alarm pending (ADR-032 amendment, attention tone).
   */
  container: z.strictObject({
    shape: shape.optional(), background: background.optional(), lit: expression.optional(), attention: expression.optional(),
    /**
     * A colour temperature in kelvin that tints the lit surface (a light's warmth, ADR-032 amendment): amber at 2700 K
     * through neutral to a cool tint at 6500 K. Anything but a number leaves the key's lit colour.
     */
    litTint: expression.optional(),
  }).optional(),
  assets: z.strictObject({
    icons: z.record(key, z.string().min(1).max(v2WidgetBudgets.maxIconBytes)).refine(icons => Object.keys(icons).length <= v2WidgetBudgets.maxIcons,
      `A package bundles at most ${v2WidgetBudgets.maxIcons} icons.`).optional(),
    images: z.record(key, z.strictObject({ path: z.string().max(256).regex(/^assets\/[A-Za-z0-9._/-]+\.(?:png|jpe?g|webp)$/) })).optional(),
  }).optional(),
  layouts: z.array(layout).min(1).max(16),
  /** The More drawer (HAK-143), shared by every layout. */
  drawer: drawer.optional(),
})

export type V2WidgetPackage = z.infer<typeof structure>
export type V2WidgetLayout = V2WidgetPackage['layouts'][number]

// Contrast (WCAG relative luminance).
function luminance(value: string) {
  const channel = (offset: number) => {
    const c = parseInt(value.slice(offset, offset + 2), 16) / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5)
}
export function contrastRatio(a: string, b: string) {
  const [x, y] = [luminance(a), luminance(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

/** Why a literal does not fit an argument schema, or undefined when it fits. */
function literalProblem(schema: V2ScalarSchema, value: string | number | boolean | null) {
  if (value === null) return schema.nullable ? undefined : 'may not be null.'
  if (schema.type === 'boolean') return typeof value === 'boolean' ? undefined : 'must be true or false.'
  if (schema.type === 'string') {
    if (typeof value !== 'string') return 'must be text.'
    if (schema.enum && !schema.enum.includes(value)) return `must be one of ${schema.enum.join(', ')}.`
    return value.length > schema.maxLength ? `is at most ${schema.maxLength} characters.` : undefined
  }
  if (typeof value !== 'number' || (schema.type === 'integer' && !Number.isInteger(value))) return schema.type === 'integer' ? 'must be a whole number.' : 'must be a number.'
  if (schema.minimum !== undefined && value < schema.minimum) return `must be at least ${schema.minimum}.`
  if (schema.maximum !== undefined && value > schema.maximum) return `must be at most ${schema.maximum}.`
  return undefined
}

function iconIsSafe(svg: string) {
  return /^\s*<svg[\s>]/i.test(svg) && !/<script|<foreignObject|\son[a-z]+\s*=|javascript:|(?:xlink:)?href\s*=\s*["'](?!#)/i.test(svg)
}

type Issue = (path: (string | number)[], message: string) => void

function checkPackage(manifest: V2WidgetPackage, capabilities: V2CapabilityRegistry, invalid: Issue, allowUnknownCapabilities: boolean) {
  const inputs = manifest.inputs
  for (const [name, input] of Object.entries(inputs)) {
    if (!allowUnknownCapabilities && !Object.hasOwn(capabilities, input.capability)) invalid(['inputs', name, 'capability'], `Unknown capability ${input.capability}.`)
    if (input.multiple && !v2CombinableCapabilities.has(input.capability)) {
      invalid(['inputs', name, 'multiple'], `${input.capability} reports can't be combined, so this input takes one resource.`)
    }
  }
  // A choice source or offeredBy names a declared input and a field its capability reports as an array of strings.
  const checkSource = (source: { input: string; field: string }, at: (string | number)[]) => {
    if (!Object.hasOwn(inputs, source.input)) return invalid([...at, 'input'], `Declare input ${source.input} in inputs.`)
    const capability = inputs[source.input]?.capability ?? ''
    const contract = Object.hasOwn(capabilities, capability) ? capabilities[capability] : undefined
    if (!contract) return
    const field = v2ResolveField(contract.report, source.field.split('.'))
    if (field?.type !== 'array' || field.items.type !== 'string') invalid([...at, 'field'], `${capability} field ${source.field} must be an array of strings.`)
  }
  for (const [name, setting] of Object.entries(manifest.settings)) {
    const sourced = setting.kind === 'list' || setting.kind === 'optionIcons' ? setting.of.choices : 'choices' in setting ? setting.choices : undefined
    const at = setting.kind === 'list' || setting.kind === 'optionIcons' ? ['settings', name, 'of', 'choices', 'from'] : ['settings', name, 'choices', 'from']
    if (sourced && !Array.isArray(sourced)) checkSource(sourced.from, at)
    if (setting.kind === 'list' && setting.offeredBy) checkSource(setting.offeredBy, ['settings', name, 'offeredBy'])
  }
  const palette = manifest.palette ?? {}
  const icons = manifest.assets?.icons ?? {}
  const images = manifest.assets?.images ?? {}
  for (const [name, svg] of Object.entries(icons)) {
    if (!iconIsSafe(svg)) invalid(['assets', 'icons', name], 'Icons must be plain SVG without scripts, event handlers or external links.')
  }
  const checkIcon = (icon: V2IconRef, at: (string | number)[], ctx: Ctx) => {
    if ('item' in icon) {
      const declared = ctx.itemSource && Object.hasOwn(manifest.settings, ctx.itemSource.setting) ? manifest.settings[ctx.itemSource.setting] : undefined
      if (declared?.kind !== 'list' || !Array.isArray(declared.of.choices)) invalid([...at, 'item'], 'The item icon is the icon of a fixed choice: repeat over a list setting of fixed choices.')
      if (icon.setting !== undefined) {
        const picks = Object.hasOwn(manifest.settings, icon.setting) ? manifest.settings[icon.setting] : undefined
        if (picks?.kind !== 'optionIcons') invalid([...at, 'setting'], `Declare setting ${icon.setting} in settings with kind optionIcons.`)
      }
    }
    if ('asset' in icon && !Object.hasOwn(icons, icon.asset)) invalid([...at, 'asset'], `Declare icon ${icon.asset} in assets.`)
    if ('setting' in icon && !('item' in icon)) {
      const declared = Object.hasOwn(manifest.settings, icon.setting) ? manifest.settings[icon.setting] : undefined
      if (declared?.kind !== 'icon') invalid([...at, 'setting'], `Declare setting ${icon.setting} in settings with kind icon.`)
    }
  }

  const seen = new Set<string>()
  const capsule = manifest.container?.shape === 'capsule'
  manifest.layouts.forEach((layout, index) => {
    const path = ['layouts', index]
    if (seen.has(layout.footprint)) invalid([...path, 'footprint'], `Declare footprint ${layout.footprint} once.`)
    seen.add(layout.footprint)
    if (layout.footprint !== 'full') {
      const { cols, rows } = parseFootprint(layout.footprint)
      if (cols > 12 || rows > 12) invalid([...path, 'footprint'], 'A widget footprint is at most 12 cells in each direction.')
      if ((layout.shape ?? (capsule ? 'capsule' : undefined)) === 'capsule' && cols !== 1 && rows !== 1) {
        invalid([...path, layout.shape ? 'shape' : 'footprint'], 'A capsule widget only supports one-row or one-column footprints.')
      }
      if (layout.slots) invalid([...path, 'slots'], 'Only Full Page layouts declare slots.')
    } else if (layout.shape) invalid([...path, 'shape'], 'A Full Page layout fills the screen and has no shape.')
    const slots = new Set(Object.keys(layout.slots ?? {}))
    for (const variant of ['root', 'ambient', 'interactive'] as const) {
      const tree = layout[variant]
      if (tree) checkTree(tree, [...path, variant], layout.footprint, slots)
    }
  })

  const checkBackground = (bg: z.infer<typeof background>, at: (string | number)[]) => {
    if (bg.kind === 'color' && !isPaletteRef(bg.color)) checkExpression(bg.color, [...at, 'color'], { inRepeat: false })
    if ((bg.kind === 'color' || bg.kind === 'image') && bg.when !== undefined) checkExpression(bg.when, [...at, 'when'], { inRepeat: false })
    const refs: [string, string][] = bg.kind === 'color'
      ? [...(isPaletteRef(bg.color) ? [['color', bg.color.palette] as [string, string]] : []), ...(bg.fallback ? [['fallback', bg.fallback.palette] as [string, string]] : [])]
      : bg.kind === 'gradient' ? [['from', bg.from.palette], ['to', bg.to.palette]] : []
    for (const [field, name] of refs) {
      if (!Object.hasOwn(palette, name)) invalid([...at, field], `Declare ${name} in the palette.`)
    }
    if (bg.kind === 'image' && 'asset' in bg.source && !Object.hasOwn(images, bg.source.asset)) {
      invalid([...at, 'source', 'asset'], `Declare image ${bg.source.asset} in assets.`)
    }
    if (bg.kind === 'image' && 'bind' in bg.source) checkExpression(bg.source, [...at, 'source'], { inRepeat: false })
  }
  if (manifest.container?.background) checkBackground(manifest.container.background, ['container', 'background'])
  if (manifest.container?.lit !== undefined) checkExpression(manifest.container.lit, ['container', 'lit'], { inRepeat: false })
  if (manifest.container?.attention !== undefined) checkExpression(manifest.container.attention, ['container', 'attention'], { inRepeat: false })
  if (manifest.container?.litTint !== undefined) checkExpression(manifest.container.litTint, ['container', 'litTint'], { inRepeat: false })
  manifest.layouts.forEach((item, index) => { if (item.background) checkBackground(item.background, ['layouts', index, 'background']) })
  // A removable background (ADR-032 amendment, bare tiles) is for read-only faces: lit, attention, a warmth tint, a
  // widget background, a surface control and the More drawer all lean on the surface to say something.
  const bareSettings = Object.entries(manifest.settings).filter(([, setting]) => setting.kind === 'background').map(([name]) => name)
  if (bareSettings.length > 1) bareSettings.slice(1).forEach(name => invalid(['settings', name], 'A widget declares at most one background setting.'))
  if (bareSettings.length) {
    const at = ['settings', bareSettings[0] ?? '']
    const leans = [
      manifest.container?.lit !== undefined && 'container.lit', manifest.container?.attention !== undefined && 'container.attention',
      manifest.container?.litTint !== undefined && 'container.litTint',
      manifest.container?.background && manifest.container.background.kind !== 'system' && 'container.background',
      manifest.layouts.some(item => item.background && item.background.kind !== 'system') && 'a layout background',
      manifest.layouts.some(item => v2IsSurfaceControl(item.root) || v2IsSurfaceControl(item.interactive)) && 'a surface control',
      manifest.drawer && 'a drawer',
    ].filter((item): item is string => typeof item === 'string')
    if (leans.length) invalid(at, `A removable background is for read-only faces; remove ${leans.join(', ')} or the background setting.`)
  }

  function textBackground(appearance: 'light' | 'dark') {
    const bg = manifest.container?.background
    const entry = bg?.kind === 'color' && isPaletteRef(bg.color) ? palette[bg.color.palette] : undefined
    return entry ? entry[appearance] : referenceSurface[appearance]
  }

  function checkColor(value: V2Color | undefined, path: (string | number)[], ctx: Ctx, minContrast: number | null) {
    if (value === undefined || typeof value === 'string') return
    if ('series' in value) {
      checkExpression(value.series, [...path, 'series'], ctx)
      if (minContrast !== null && minContrast > 3) invalid(path, 'Series colours are for dots, bars and glyphs, not body text.')
      return
    }
    const name = 'palette' in value ? value.palette : typeof value.ramp === 'object' ? value.ramp.palette : null
    if (name !== null && !Object.hasOwn(palette, name)) {
      invalid(path, `Declare ${name} in the palette.`)
      return
    }
    if ('ramp' in value) checkExpression(value.step, [...path, 'step'], ctx)
    const entry = name === null ? undefined : palette[name]
    if (entry && minContrast !== null && 'palette' in value) {
      for (const appearance of ['light', 'dark'] as const) {
        const ratio = contrastRatio(entry[appearance], textBackground(appearance))
        if (ratio < minContrast) {
          invalid(path, `Palette colour ${name} has ${ratio.toFixed(2)}:1 contrast in ${appearance} appearance; text needs at least ${minContrast}:1.`)
        }
      }
    }
  }

  // item is the element schema of the innermost repeat, when the repeat's items resolve to a typed list.
  // itemSource is the list setting the innermost repeat walks, which gives item.label and the item icon.
  type Ctx = { verticalRoot?: boolean; inRepeat: boolean; item?: V2ValueSchema; itemSource?: { setting: string }; inContent?: boolean; region?: boolean }
  function checkExpression(value: V2Expression, path: (string | number)[], ctx: Ctx) {
    let operations = 0
    function visit(expr: V2Expression, at: (string | number)[], precision = false): V2ValueSchema | undefined {
      function checkDigits(candidate: unknown, location: (string | number)[]) {
        if (candidate !== null && (typeof candidate !== 'number' || !Number.isInteger(candidate) || candidate < 0 || candidate > 6)) {
          invalid(location, 'Digits must be an integer from 0 to 6.')
        }
      }
      if (expr === null || typeof expr !== 'object') {
        if (precision) checkDigits(expr, at)
        return
      }
      operations += 1
      if ('bind' in expr) {
        const schema = checkBind(expr.bind, at, ctx)
        if (precision && schema && schema.type !== 'number' && schema.type !== 'integer') invalid(at, 'Digits must come from a numeric field.')
        return schema
      }
      if (precision && !['default', 'match', 'scale', 'clamp'].includes(expr.op)) invalid(at, 'Digits must be a numeric expression.')
      if (expr.op === 'min' || expr.op === 'max') {
        const schema = visit(expr.list, [...at, 'list'])
        if (expr.list === null || typeof expr.list !== 'object' || (schema !== undefined && schema.type !== 'array')) invalid([...at, 'list'], `${expr.op} needs a list.`)
        if (expr.where !== undefined) checkExpression(expr.where, [...at, 'where'], { ...ctx, inRepeat: true, item: schema?.type === 'array' ? schema.items : undefined, itemSource: undefined })
        return
      }
      if (expr.op === 'includes') {
        const list = expr.list
        const schema = visit(list, [...at, 'list'])
        visit(expr.value, [...at, 'value'])
        if (list === null || typeof list !== 'object' ? true : (schema !== undefined && schema.type !== 'array')) invalid([...at, 'list'], 'includes needs a list.')
        return
      }
      if (expr.op === 'match') {
        visit(expr.value, [...at, 'value'])
        if (precision) {
          for (const [key, result] of Object.entries(expr.cases)) checkDigits(result, [...at, 'cases', key])
          if (expr.otherwise !== undefined) checkDigits(expr.otherwise, [...at, 'otherwise'])
        }
        return
      }
      if (expr.op === 'not') visit(expr.arg, [...at, 'arg'])
      else if ('args' in expr) expr.args.forEach((arg, i) => visit(arg, [...at, 'args', i], precision && expr.op === 'default'))
      else if ('value' in expr) visit(expr.value, [...at, 'value'])
      if (expr.op === 'format' && expr.style === 'number' && expr.digits !== undefined) visit(expr.digits, [...at, 'digits'], true)
      if (expr.op === 'scale' && expr.domain[0] >= expr.domain[1]) invalid([...at, 'domain'], 'A scale domain runs from a lower to a higher number.')
      if (expr.op === 'clamp' && expr.min > expr.max) invalid([...at, 'min'], 'Clamp min must not exceed max.')
    }
    visit(value, path)
    if (operations > v2WidgetBudgets.maxExpressionOperations) {
      invalid(path, `An expression may use at most ${v2WidgetBudgets.maxExpressionOperations} operations; this one uses ${operations}.`)
    }
  }

  /** Checks a bind path and returns the schema it reaches, when known. */
  function checkBind(bind: string, path: (string | number)[], ctx: Ctx): V2ValueSchema | undefined {
    const [root = '', ...fields] = bind.split('.')
    if (root === 'item' || root === 'index') {
      if (!ctx.inRepeat) invalid(path, `${root} is only available inside a repeat.`)
      if (root === 'index') {
        if (fields.length) invalid(path, 'index has no fields.')
        return { type: 'integer', minimum: 0 }
      }
      if (fields.length === 1 && fields[0] === 'label' && ctx.itemSource) return { type: 'string', maxLength: 64 }
      if (!ctx.item) return undefined
      const field = v2ResolveField(ctx.item, fields)
      if (!field) invalid(path, `The repeated item has no field ${fields.join('.')}.`)
      return field
    }
    // The widget's own status while it has one (Sending, Rejected, Stale, No data, Setup), else null: a state line shows
    // it in place of the state, and the tile then carries no status tag.
    if (root === 'status') {
      if (fields.length) invalid(path, 'status has no fields.')
      return { type: 'string', maxLength: 24, nullable: true }
    }
    if (root === 'setting') {
      const [field] = fields
      if (!field || fields.length > 1 || !Object.hasOwn(manifest.settings, field)) invalid(path, `Declare setting ${field ?? ''} in settings.`)
      // A list setting reads as a list of the chosen values; the other kinds read as one scalar.
      const kind = field ? manifest.settings[field]?.kind : undefined
      if (kind === undefined) return undefined
      if (kind === 'optionIcons') {
        invalid(path, `Setting ${field} holds icons per option; read it with a segmented control's iconSetting.`)
        return undefined
      }
      if (kind === 'list') return { type: 'array', items: { type: 'string', maxLength: 64 }, maxItems: 16 }
      return kind === 'toggle' || kind === 'background' ? { type: 'boolean' } : kind === 'number' ? { type: 'number' } : { type: 'string', maxLength: 64, nullable: true }
    }
    if (!Object.hasOwn(inputs, root)) {
      invalid(path, `Bind to a declared input, setting.<name>, or item inside a repeat; ${root} is not declared.`)
      return undefined
    }
    const capability = inputs[root]?.capability ?? ''
    const contract = Object.hasOwn(capabilities, capability) ? capabilities[capability] : undefined
    if (!contract) return undefined
    const field = v2ResolveField(contract.report, fields)
    if (!field) invalid(path, `${capability} has no field ${fields.join('.')}.`)
    return field
  }

  /** Checks a bind that a repeat, sparkline or chart walks, and returns the element schema. */
  function checkList(bind: string, path: (string | number)[], ctx: Ctx): V2ValueSchema | undefined {
    const field = checkBind(bind, path, ctx)
    if (field && field.type !== 'array') invalid(path, `${bind} is not a list.`)
    return field?.type === 'array' ? field.items : undefined
  }

  /**
   * Checks what a repeat walks: a list bind, or a default whose branches are all lists of the same element type.
   * Returns the element schema, and the list setting that supplies item.label and the item icon.
   */
  function checkItems(expr: V2Expression, path: (string | number)[], ctx: Ctx): V2ValueSchema | undefined {
    if (expr !== null && typeof expr === 'object' && 'bind' in expr) return checkList(expr.bind, path, ctx)
    if (expr === null || typeof expr !== 'object' || expr.op !== 'default') {
      invalid(path, 'Repeat over a list: a bind, or a default of lists.')
      return undefined
    }
    const elements = expr.args.map((arg, i) => checkItems(arg, [...path, 'args', i], ctx))
    const [first, ...rest] = elements
    if (first === undefined || rest.some(other => other === undefined)) return undefined
    const same = (a: V2ValueSchema, b: V2ValueSchema) => a.type === b.type && ((a.type !== 'object' && a.type !== 'map') || JSON.stringify(a) === JSON.stringify(b))
    if (!rest.every(other => same(first, other!))) {
      invalid(path, 'Every branch of a default list must hold the same kind of item.')
      return undefined
    }
    return first
  }

  function itemSource(expr: V2Expression): { setting: string } | undefined {
    const setting = v2RepeatItemSetting(expr)
    return setting !== null && Object.hasOwn(manifest.settings, setting) && manifest.settings[setting]?.kind === 'list' ? { setting } : undefined
  }

  type ControlNode = Extract<V2WidgetNode, { type: 'toggle' | 'button' | 'slider' | 'stepper' | 'segmented' }>

  /** A bind's string elements, when the package pins them: a report field's enum, or a list setting's fixed choices. */
  function enumOf(source: { input: string; field: string }): string[] | undefined {
    const capability = inputs[source.input]?.capability ?? ''
    const contract = Object.hasOwn(capabilities, capability) ? capabilities[capability] : undefined
    const field = contract ? v2ResolveField(contract.report, source.field.split('.')) : undefined
    return field?.type === 'array' && field.items.type === 'string' ? field.items.enum : undefined
  }

  /** Where a segmented control's options can come from: each bind in the options, with the values it can offer if known. */
  function offerings(expr: V2Expression): { source: string; values?: string[] }[] {
    if (expr === null || typeof expr !== 'object') return []
    if ('bind' in expr) {
      const [root, field, ...rest] = expr.bind.split('.')
      if (root === 'setting' && field && rest.length === 0 && Object.hasOwn(manifest.settings, field)) {
        const setting = manifest.settings[field]
        if (setting?.kind !== 'list') return []
        const choices = setting.of.choices
        return [{ source: expr.bind, values: Array.isArray(choices) ? choices.map(choice => choice.value) : choices && enumOf(choices.from) }]
      }
      return root && field && Object.hasOwn(inputs, root) ? [{ source: expr.bind, values: enumOf({ input: root, field: [field, ...rest].join('.') }) }] : []
    }
    return 'op' in expr && expr.op === 'default' ? expr.args.flatMap(offerings) : []
  }

  /** `offered` is where a segmented control's options come from, each with the values it can offer when known. */
  function checkControl(item: ControlNode, path: (string | number)[], offered: { source: string; values?: string[] }[] = [], actionField = 'action') {
    const { input, action } = item
    if (!Object.hasOwn(inputs, input)) {
      invalid([...path, 'input'], 'Declare the resource input in inputs.')
      return
    }
    if (inputs[input]?.multiple) {
      invalid([...path, 'input'], 'Controls act on one resource; this input combines several.')
      return
    }
    const capability = inputs[input]?.capability ?? ''
    const contract = Object.hasOwn(capabilities, capability) ? capabilities[capability] : undefined
    if (!contract) return
    const declared = Object.hasOwn(contract.actions, action) ? contract.actions[action] : undefined
    if (!declared) {
      invalid([...path, actionField], `${capability} has no action ${action}.`)
      return
    }
    const args = Object.entries(declared.args.properties)
    const required = new Set(declared.args.required ?? [])
    if (item.type === 'button') {
      const given = item.args ?? {}
      for (const [name, value] of Object.entries(given)) {
        const schema = Object.hasOwn(declared.args.properties, name) ? declared.args.properties[name] : undefined
        if (!schema) invalid([...path, 'args', name], `${action} takes no argument ${name}.`)
        else if (value === null || typeof value !== 'object') {
          const problem = literalProblem(schema, value)
          if (problem) invalid([...path, 'args', name], `${action} argument ${name} ${problem}`)
        }
      }
      for (const name of required) if (!Object.hasOwn(given, name)) invalid([...path, 'args'], `${action} needs argument ${name}.`)
      return
    }
    // A toggle, slider or stepper sends one value: the action's one required argument (or its only argument)
    // must take that type. Other arguments must be optional.
    const sent = required.size ? args.filter(([name]) => required.has(name)) : args
    const [only] = sent
    const listed = item.type === 'segmented' || (item.type === 'stepper' && item.options !== undefined)
    const wanted = item.type === 'toggle' ? 'a true or false' : listed ? 'a text' : 'a number'
    const fits = only && (item.type === 'toggle' ? only[1].type === 'boolean' : listed ? only[1].type === 'string' : only[1].type === 'number' || only[1].type === 'integer')
    if (sent.length !== 1 || !fits) {
      const name = item.type === 'segmented' ? 'segmented control' : item.type
      invalid([...path, actionField], `A ${name} sends ${wanted} value, so ${action} must take one required argument of that type.`)
      return
    }
    const schema = only[1]
    if (item.type === 'segmented') {
      // Enum arguments: every source whose values are known (a report enum, a list setting's fixed choices, or choices
      // taken from a report enum) must offer only values the action takes; each branch of a default is checked alone.
      // Free-text sources against an enum are left to the device and the server, which rejects a value the action doesn't take.
      if (schema.type === 'string' && schema.enum) {
        for (const { source, values } of offered) {
          const missing = values?.find(value => !schema.enum!.includes(value))
          if (missing !== undefined) invalid([...path, 'options'], `${source} offers ${missing}, which ${action} doesn't take.`)
        }
      }
      return
    }
    if (item.type !== 'toggle' && item.min !== undefined && (schema.type === 'number' || schema.type === 'integer')) {
      if (schema.minimum !== undefined && item.min < schema.minimum) invalid([...path, 'min'], `${action} takes ${only[0]} from ${schema.minimum}.`)
      if (schema.maximum !== undefined && item.max > schema.maximum) invalid([...path, 'max'], `${action} takes ${only[0]} up to ${schema.maximum}.`)
      if (schema.type === 'integer' && (!Number.isInteger(item.min) || !Number.isInteger(item.step))) {
        invalid([...path, 'step'], `${action} takes a whole number, so min and step must be whole numbers.`)
      }
    }
  }

  /**
   * What a segmented control and a drawer choice share: options that are a list of text, `where` over them, the value,
   * and the Owner's icon setting. Returns the list setting the options walk, if any.
   */
  function checkChoiceOptions(item: { options: V2Expression; where?: V2Expression; value: V2Expression; iconSetting?: string },
    at: (string | number)[], ctx: Ctx, notText: string) {
    const element = checkItems(item.options, [...at, 'options'], ctx)
    if (element && element.type !== 'string') invalid([...at, 'options'], notText)
    const source = itemSource(item.options)
    const inner: Ctx = { ...ctx, inRepeat: true, region: false, item: element, itemSource: source }
    if (item.where !== undefined) checkExpression(item.where, [...at, 'where'], inner)
    checkExpression(item.value, [...at, 'value'], ctx)
    if (item.iconSetting !== undefined) {
      const declared = Object.hasOwn(manifest.settings, item.iconSetting) ? manifest.settings[item.iconSetting] : undefined
      if (declared?.kind !== 'optionIcons') invalid([...at, 'iconSetting'], `Declare setting ${item.iconSetting} in settings with kind optionIcons.`)
    }
    return source
  }

  /** The More drawer (HAK-143): each row follows the rules of the control it draws as. */
  function checkDrawer(value: V2Drawer) {
    const top: Ctx = { inRepeat: false }
    if (value.title !== undefined) checkExpression(value.title, ['drawer', 'title'], top)
    const checkRow = (row: V2DrawerRow, at: (string | number)[]) => {
      if (row.when !== undefined) checkExpression(row.when, [...at, 'when'], top)
      switch (row.kind) {
        case 'choice': {
          checkChoiceOptions(row, at, top, 'A drawer choice offers a list of text.')
          checkControl({ type: 'segmented', input: row.input, action: row.action, value: row.value, options: row.options, limit: 1 } as ControlNode, at, offerings(row.options))
          return
        }
        case 'pair':
          row.rows.forEach((half, i) => checkRow(half, [...at, 'rows', i]))
          return
        case 'stepper':
          for (const field of ['min', 'max', 'step'] as const) if (row.limits?.[field] !== undefined) checkExpression(row.limits[field], [...at, 'limits', field], top)
          checkExpression(row.value, [...at, 'value'], top)
          checkControl({ type: 'stepper', input: row.input, action: row.action, value: row.value, min: row.min, max: row.max, step: row.step } as ControlNode, at)
          return
        case 'toggle':
          checkExpression(row.value, [...at, 'value'], top)
          checkControl({ type: 'toggle', input: row.input, action: row.action, value: row.value } as ControlNode, at)
          return
        case 'level':
          for (const field of ['min', 'max'] as const) if (row.limits?.[field] !== undefined) checkExpression(row.limits[field], [...at, 'limits', field], top)
          checkExpression(row.value, [...at, 'value'], top)
          if (row.min >= row.max) invalid([...at, 'min'], 'A level runs from a lower min to a higher max.')
          checkControl({ type: 'slider', input: row.input, action: row.action, value: row.value, min: row.min, max: row.max, step: row.step } as ControlNode, at)
          return
        case 'toggles': {
          // The label, value and arguments read each item; the action's one boolean argument not given in args carries
          // the switch, as a toggle's does.
          const element = checkItems(row.items, [...at, 'items'], top)
          const inner: Ctx = { ...top, inRepeat: true, item: element }
          checkExpression(row.itemLabel, [...at, 'itemLabel'], inner)
          checkExpression(row.value, [...at, 'value'], inner)
          for (const [name, arg] of Object.entries(row.args ?? {})) checkExpression(arg, [...at, 'args', name], inner)
          if (!Object.hasOwn(inputs, row.input)) { invalid([...at, 'input'], 'Declare the resource input in inputs.'); return }
          const capability = inputs[row.input]?.capability ?? ''
          const contract = Object.hasOwn(capabilities, capability) ? capabilities[capability] : undefined
          if (!contract) return
          const declared = Object.hasOwn(contract.actions, row.action) ? contract.actions[row.action] : undefined
          if (!declared) { invalid([...at, 'action'], `${capability} has no action ${row.action}.`); return }
          const given = row.args ?? {}
          for (const name of Object.keys(given)) if (!Object.hasOwn(declared.args.properties, name)) invalid([...at, 'args', name], `${row.action} takes no argument ${name}.`)
          const rest = Object.entries(declared.args.properties).filter(([name]) => !Object.hasOwn(given, name))
          const required = new Set(declared.args.required ?? [])
          const switched = rest.filter(([name]) => required.has(name))
          if (switched.length !== 1 || switched[0]![1].type !== 'boolean') {
            invalid([...at, 'action'], `A toggles row sends a true or false value, so ${row.action} must take one required boolean argument besides args.`)
          }
          return
        }
      }
    }
    value.sections.forEach((section, s) => {
      if (section.when !== undefined) checkExpression(section.when, ['drawer', 'sections', s, 'when'], top)
      section.rows.forEach((row, r) => checkRow(row, ['drawer', 'sections', s, 'rows', r]))
    })
  }
  if (manifest.drawer) checkDrawer(manifest.drawer)

  function checkTree(tree: V2WidgetNode, path: (string | number)[], footprint: string, slots: Set<string>) {
    let nodes = 0
    let rendered = 0
    let mores = 0
    const ids = new Set<string>()
    function visit(item: V2WidgetNode, at: (string | number)[], depth: number, ctx: Ctx, multiplier: number) {
      nodes += 1
      rendered += multiplier
      if (depth === v2WidgetBudgets.maxDepth + 1) invalid(at, `A layout may nest at most ${v2WidgetBudgets.maxDepth} levels.`)
      if (item.id !== undefined) {
        if (ids.has(item.id)) invalid([...at, 'id'], `Node id ${item.id} is used twice in this layout.`)
        ids.add(item.id)
      }
      if (item.when !== undefined) checkExpression(item.when, [...at, 'when'], ctx)
      switch (item.type) {
        case 'stack': case 'grid': case 'overlay': case 'well': {
          // Regions that may be surface controls: the children of the root horizontal stack, or of a horizontal stack
          // directly inside a vertical root (a climate tile's rows of regions).
          const horizontal = item.type === 'stack' && item.axis === 'horizontal'
          const region = horizontal && (depth === 1 || (depth === 2 && !!ctx.verticalRoot))
          const verticalRoot = depth === 1 && item.type === 'stack' && item.axis !== 'horizontal'
          item.children.forEach((child, i) => visit(child, [...at, 'children', i], depth + 1, { ...ctx, region, verticalRoot }, multiplier))
          return
        }
        case 'repeat': {
          const element = checkItems(item.items, [...at, 'items'], ctx)
          const inner: Ctx = { ...ctx, inRepeat: true, region: false, item: element, itemSource: itemSource(item.items) }
          if (item.where !== undefined) checkExpression(item.where, [...at, 'where'], inner)
          if (item.groupBy) {
            checkExpression(item.groupBy.value, [...at, 'groupBy', 'value'], inner)
            visit(item.groupBy.heading, [...at, 'groupBy', 'heading'], depth + 1, inner, multiplier * item.limit)
          }
          visit(item.template, [...at, 'template'], depth + 1, inner, multiplier * item.limit)
          return
        }
        case 'gridRepeat': {
          const element = checkItems(item.items, [...at, 'items'], ctx)
          const inner: Ctx = { ...ctx, inRepeat: true, region: false, item: element, itemSource: itemSource(item.items) }
          if (item.where !== undefined) checkExpression(item.where, [...at, 'where'], inner)
          visit(item.cell, [...at, 'cell'], depth + 1, inner, multiplier * item.limit)
          return
        }
        case 'text':
          checkExpression(item.text, [...at, 'text'], ctx)
          checkColor(item.color, [...at, 'color'], ctx, item.role === 'display' || item.role === 'title' ? 3 : 4.5)
          return
        case 'value':
          checkExpression(item.value, [...at, 'value'], ctx)
          if (item.unit !== undefined) checkExpression(item.unit, [...at, 'unit'], ctx)
          checkColor(item.color, [...at, 'color'], ctx, 3)
          return
        case 'icon':
          checkIcon(item.icon, [...at, 'icon'], ctx)
          if (item.fill !== undefined) checkExpression(item.fill, [...at, 'fill'], ctx)
          if (item.label !== undefined) checkExpression(item.label, [...at, 'label'], ctx)
          if (item.spin !== undefined) checkExpression(item.spin, [...at, 'spin'], ctx)
          checkColor(item.color, [...at, 'color'], ctx, 3)
          return
        case 'image':
          if ('asset' in item.source && !Object.hasOwn(images, item.source.asset)) invalid([...at, 'source', 'asset'], `Declare image ${item.source.asset} in assets.`)
          if ('bind' in item.source) checkBind(item.source.bind, [...at, 'source'], ctx)
          return
        case 'time':
          if (item.hourCycle !== undefined) checkExpression(item.hourCycle, [...at, 'hourCycle'], ctx)
          return
        case 'shape':
          checkColor(item.fill, [...at, 'fill'], ctx, null)
          return
        case 'ring': case 'bar':
          checkExpression(item.value, [...at, 'value'], ctx)
          if (item.type === 'ring' && item.indeterminate !== undefined) checkExpression(item.indeterminate, [...at, 'indeterminate'], ctx)
          if (item.type === 'bar') for (const field of ['from', 'min', 'max'] as const) {
            if (item[field] !== undefined) checkExpression(item[field], [...at, field], ctx)
          }
          checkColor(item.color, [...at, 'color'], ctx, null)
          return
        case 'progress':
          for (const field of ['position', 'duration', 'at', 'running', 'placeholder', 'seekable'] as const) if (item[field] !== undefined) checkExpression(item[field], [...at, field], ctx)
          if ((item.input === undefined) !== (item.seek === undefined)) invalid([...at, item.input === undefined ? 'input' : 'seek'], 'A seekable progress names both its input and its seek action.')
          else if (item.input !== undefined && item.seek !== undefined) {
            if (ctx.inContent) invalid([...at, 'seek'], 'Content on a surface never takes touches, so a progress there cannot seek.')
            // The seek action sends the position as one number, as a slider sends its value.
            checkControl({ type: 'slider', input: item.input, action: item.seek, value: item.position, min: 0, max: 0, step: 1 } as ControlNode, at, [], 'seek')
          }
          checkColor(item.color, [...at, 'color'], ctx, null)
          return
        case 'sparkline':
          checkList(item.points.bind, [...at, 'points'], ctx)
          checkColor(item.color, [...at, 'color'], ctx, null)
          return
        case 'chart':
          checkList(item.series.bind, [...at, 'series'], ctx)
          checkColor(item.color, [...at, 'color'], ctx, null)
          return
        case 'segmented': {
          // A segmented control repeats its own segments, so it sits neither in a repeat nor in surface content.
          if (ctx.inContent) invalid(at, 'A surface control draws its content on the surface; content may not hold controls.')
          if (ctx.inRepeat) invalid(at, 'A segmented control repeats its own options; it may not sit in a repeat.')
          rendered += multiplier * (item.limit - 1)
          const source = checkChoiceOptions(item, at, ctx, 'A segmented control offers a list of text.')
          const staticIcons = item.show !== undefined && item.show !== 'label'
          let settingIcons = false
          if (item.showSetting !== undefined) {
            const declared = Object.hasOwn(manifest.settings, item.showSetting) ? manifest.settings[item.showSetting] : undefined
            if (declared?.kind !== 'choice' || declared.nullable || !Array.isArray(declared.choices) ||
              !declared.choices.every(choice => isSegmentedShowMode(choice.value))) {
              invalid([...at, 'showSetting'], `Declare setting ${item.showSetting} as a fixed, non-nullable choice of label, icon, or both.`)
            } else {
              settingIcons = declared.choices.some(choice => choice.value !== 'label')
            }
          }
          if ((staticIcons || settingIcons) && item.icons === undefined && item.iconSetting === undefined) {
            const declared = source ? manifest.settings[source.setting] : undefined
            const withIcons = declared?.kind === 'list' && Array.isArray(declared.of.choices) && declared.of.choices.some(choice => choice.icon !== undefined)
            if (!withIcons) invalid([...at, staticIcons ? 'show' : 'showSetting'], 'show icon needs icons, an iconSetting, or options from a list setting whose choices have icons.')
          }
          checkControl(item, at, offerings(item.options))
          return
        }
        case 'more': {
          // The More button opens the drawer (HAK-143): a control, so never in surface content, and one per layout.
          if (ctx.inContent) invalid(at, 'A surface control draws its content on the surface; content may not hold controls.')
          if (!manifest.drawer) invalid(at, 'Declare a drawer for the More button to open.')
          mores += 1
          if (mores === 2) invalid(at, 'A layout has at most one More button.')
          return
        }
        case 'toggle': case 'button': case 'slider': case 'stepper':
          // Content on the surface never takes touches (ADR-032), and only the layout's root is a surface control.
          if (ctx.inContent) invalid(at, 'A surface control draws its content on the surface; content may not hold controls.')
          if (item.contentLayout && !item.content) invalid([...at, 'contentLayout'], 'A content layout needs surface content.')
          // A control with content is a region, and so is a split stepper, which draws its own caption and needs none.
          const regional = item.content !== undefined || (item.type === 'stepper' && item.presentation === 'split')
          if (regional && depth !== 1 && !ctx.region) {
            invalid([...at, 'content'], 'Only children of the root horizontal stack, or of a horizontal stack directly inside a vertical root, can be regions.')
          }
          if (item.type === 'toggle' && item.icon) {
            if (item.presentation !== 'chip' || item.content || depth === 1) invalid([...at, 'icon'], 'Only a chip toggle inside a tile takes an icon; a surface toggle draws its content.')
            checkIcon(item.icon, [...at, 'icon'], ctx)
          }
          if (item.type === 'stepper') for (const field of ['min', 'max', 'step'] as const) {
            if (item.limits?.[field] !== undefined) checkExpression(item.limits[field], [...at, 'limits', field], ctx)
          }
          if (item.type === 'stepper') {
            const given = [item.min, item.max, item.step].filter(field => field !== undefined).length
            if (item.options !== undefined) {
              if (given) invalid([...at, 'options'], 'A stepper steps through options or through a min, max and step, not both.')
              if (item.limits || item.unit !== undefined) invalid([...at, 'options'], 'A list stepper takes no limits or unit.')
            } else if (given !== 3) invalid([...at, 'min'], 'A stepper needs min, max and step, or options.')
            if (item.labels !== undefined && item.options === undefined) invalid([...at, 'labels'], 'labels goes with options.')
            if (item.caption !== undefined) {
              if (item.presentation !== 'split') invalid([...at, 'caption'], 'A caption goes with presentation split.')
              else checkExpression(item.caption, [...at, 'caption'], ctx)
            }
            if (item.controls !== undefined && item.presentation !== 'split') invalid([...at, 'controls'], 'controls goes with presentation split.')
          }
          if (item.type === 'stepper' && item.options) {
            const element = checkList(item.options.bind, [...at, 'options'], ctx)
            if (element && element.type !== 'string') invalid([...at, 'options'], `${item.options.bind} is not a list of text.`)
          }
          if (regional && ctx.inRepeat) invalid([...at, 'content'], 'A surface control may not sit in a repeat.')
          checkControl(item, at)
          if (item.type === 'button') {
            if (item.disabled !== undefined) checkExpression(item.disabled, [...at, 'disabled'], ctx)
            if (item.label !== undefined) checkExpression(item.label, [...at, 'label'], ctx)
            if (item.icon) checkIcon(item.icon, [...at, 'icon'], ctx)
            for (const [name, arg] of Object.entries(item.args ?? {})) checkExpression(arg, [...at, 'args', name], ctx)
            if (item.actionCases) {
              checkExpression(item.actionCases.value, [...at, 'actionCases', 'value'], ctx)
              for (const [value, action] of Object.entries(item.actionCases.cases)) checkControl({ ...item, action }, [...at, 'actionCases', 'cases', value], [], 'action')
            }
          } else {
            checkExpression(item.value, [...at, 'value'], ctx)
            if (item.type === 'toggle' && item.mixed !== undefined) checkExpression(item.mixed, [...at, 'mixed'], ctx)
            if (item.type !== 'toggle' && item.min !== undefined && item.max !== undefined && item.min >= item.max) invalid([...at, 'min'], `A ${item.type} runs from a lower min to a higher max.`)
          }
          if (item.type === 'slider' && item.icons) {
            // A surface slider draws its content instead; only an inline slider has ends to mark.
            if (item.content || depth === 1) invalid([...at, 'icons'], 'Only an inline slider inside a tile takes icons; a surface slider draws its content.')
            checkIcon(item.icons.low, [...at, 'icons', 'low'], ctx)
            checkIcon(item.icons.high, [...at, 'icons', 'high'], ctx)
          }
          if (item.type === 'slider' && item.presentation === 'slats' && (depth !== 1 || item.axis !== 'vertical')) {
            invalid([...at, 'presentation'], 'Slats draw a blind across a whole tile: use them on a vertical surface slider at the layout root.')
          }
          if (item.type === 'slider') for (const field of ['min', 'max'] as const) {
            if (item.limits?.[field] !== undefined) checkExpression(item.limits[field], [...at, 'limits', field], ctx)
          }
          if (item.type === 'slider' && item.stop) {
            if (depth !== 1) invalid([...at, 'stop'], 'Only a surface slider at the layout root draws a Stop chip.')
            // Stop sends no value: its action must take no required arguments, as a button with none does.
            checkControl({ type: 'button', input: item.input, action: item.stop.action }, [...at, 'stop'])
            checkExpression(item.stop.when, [...at, 'stop', 'when'], ctx)
          }
          if (item.type === 'slider' && item.tap) {
            // A tap on a slider toggles power: the tap action sends the opposite of its value, as a toggle does.
            checkControl({ type: 'toggle', input: item.input, action: item.tap.action, value: item.tap.value }, [...at, 'tap'])
            checkExpression(item.tap.value, [...at, 'tap', 'value'], ctx)
          }
          item.content?.forEach((child, i) => visit(child, [...at, 'content', i], depth + 1, { ...ctx, inContent: true, region: false }, multiplier))
          return
        case 'slot':
          if (!slots.has(item.slot)) invalid([...at, 'slot'], `Declare slot ${item.slot} in this layout's slots.`)
          return
        case 'spacer': case 'date':
          return
      }
    }
    visit(tree, path, 1, { inRepeat: false }, 1)
    const budget = v2NodeBudget(footprint)
    if (nodes > budget) invalid(path, `The ${footprint} layout has ${nodes} nodes; its budget is ${budget}.`)
    if (rendered > v2WidgetBudgets.maxRenderedNodesPerLayout) {
      invalid(path, `The ${footprint} layout renders up to ${rendered} nodes with repeats; the budget is ${v2WidgetBudgets.maxRenderedNodesPerLayout}.`)
    }
  }
}

// The validator for a given capability registry: standard capabilities plus those an extension defines.
// Reject deeply nested input before the recursive schema walks it.
const maxRawDepth = 64
function withinRawDepth(value: unknown) {
  const stack: [unknown, number][] = [[value, 1]]
  while (stack.length) {
    const [item, depth] = stack.pop()!
    if (depth > maxRawDepth) return false
    if (item && typeof item === 'object') for (const child of Object.values(item)) stack.push([child, depth + 1])
  }
  return true
}

/**
 * With allowUnknownCapabilities, inputs may name capabilities outside the registry, and binds and controls on those
 * inputs go unchecked. The server checks those against the installed extensions when it stores a widget version.
 */
export function v2WidgetPackageSchemaFor(capabilities: V2CapabilityRegistry = v2StandardCapabilities, options: { allowUnknownCapabilities?: boolean } = {}) {
  const allowUnknown = options.allowUnknownCapabilities ?? false
  return z.unknown().refine(withinRawDepth, `A widget package may nest at most ${maxRawDepth} levels of JSON.`).pipe(structure).superRefine((manifest, ctx) => {
    checkPackage(manifest, capabilities, (path, message) => ctx.addIssue({ code: 'custom', path, message }), allowUnknown)
  })
}

export const v2WidgetPackageSchema = v2WidgetPackageSchemaFor()

/** A widget version the server already accepted, which may use extension capabilities this client doesn't know. */
export const v2StoredWidgetPackageSchema = v2WidgetPackageSchemaFor(v2StandardCapabilities, { allowUnknownCapabilities: true })

// The footprints a package supports, for Studio and publish checks.
export function v2Footprints(manifest: V2WidgetPackage) {
  return manifest.layouts.map(layout => layout.footprint === 'full' ? 'full' as const : parseFootprint(layout.footprint))
}

/** The grid footprints a package supports, without Full Page. */
export function v2GridFootprints(manifest: V2WidgetPackage): { cols: number; rows: number }[] {
  return manifest.layouts.flatMap(layout => layout.footprint === 'full' ? [] : [parseFootprint(layout.footprint)])
}

export type V2Shape = 'standard' | 'capsule'

/**
 * Whether the tile draws its surface (ADR-032 amendment, bare tiles): false only when the widget declares a background
 * setting and the instance turns it off. A Full Page layout never draws one either way.
 */
export function v2ShowsBackground(manifest: Pick<V2WidgetPackage, 'settings'>, settings: Record<string, unknown>): boolean {
  const entry = Object.entries(manifest.settings).find(([, setting]) => setting.kind === 'background')
  if (!entry) return true
  const [name, declaration] = entry
  const value = Object.hasOwn(settings, name) ? settings[name] : declaration.default
  return typeof value === 'boolean' ? value : declaration.default !== false
}
const controlTypes = new Set(['toggle', 'button', 'slider', 'stepper'])

/** Whether a layout's root is a surface control: a control that owns the whole tile (ADR-032). */
export function v2IsSurfaceControl(node: V2WidgetNode | undefined): node is Extract<V2WidgetNode, { type: 'toggle' | 'button' | 'slider' | 'stepper' }> {
  return !!node && controlTypes.has(node.type)
}

/**
 * The shape a widget draws at a footprint (ADR-032). Switches, buttons, steppers and sliders that are one row or one
 * column are capsules (a circle at 1×1); information and mode tiles are rounded rectangles at every size. A layout's
 * own `shape` wins, then the package's container shape on one-row and one-column footprints.
 */
export function v2LayoutShape(manifest: Pick<V2WidgetPackage, 'container' | 'layouts'>, footprint: string): V2Shape {
  if (footprint === 'full') return 'standard'
  const layout = manifest.layouts.find(item => item.footprint === footprint)
  if (layout?.shape) return layout.shape
  const { cols, rows } = parseFootprint(footprint)
  const thin = cols === 1 || rows === 1
  if (!thin) return 'standard'
  if (manifest.container?.shape) return manifest.container.shape
  return v2IsSurfaceControl(layout?.root) ? 'capsule' : 'standard'
}
