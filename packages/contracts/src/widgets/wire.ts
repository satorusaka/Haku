import { iconNameSchema } from '../icons.ts'
import { extensionImageNameSchema } from '../extension-images.ts'
import { widgetFootprintEntries, widgetFootprintPattern, widgetFootprintSpan, widgetFootprintsOverlap } from './footprints.ts'
import { z } from 'zod'
import { v2CapabilityNameSchema, v2ActionNameSchema } from '../v2-capabilities.ts'
import { sceneSchema } from './scene-wire.ts'
import { chartSchema } from './chart-wire.ts'
import { fontFamilySchema, fontWeightSchema, fontWidthSchema, numeralsSchema, roundnessSchema } from './fonts.ts'
import { widgetAspectRatio } from './aspect.ts'
import type { ComplicationIcon, ComplicationManifest, WidgetTextPart, WidgetDiagnostic, WidgetManifest, WidgetNode } from './types.ts'

// Defensive parser envelopes inherited from the existing local import path. These
// are not performance measurements or production admission profiles (HAK-106).
export const developmentEnvelope = { bytes: 256 * 1024, depth: 12, expanded: 1600, items: 400 } as const
const name = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,63}$/).refine(key => !Object.hasOwn(Object.prototype, key))
// A single-digit segment indexes a fixed host list, such as `$clock.week.3.day` (HAK-302).
const ref = z.strictObject({ ref: z.string().max(512).regex(/^\$?[A-Za-z]\w*(?:\.(?:[A-Za-z]\w*|\d{1,2}))+$/) })
const expr = z.union([z.string(), z.boolean(), z.number(), ref])
const action = z.strictObject({ input: name, name: v2ActionNameSchema })
const title = z.string().max(120).refine(value => value.trim().length > 0)
/** An image's width-to-height ratio, a number or "16:9", between 1:10 and 10:1 (HAK-356). */
const aspect = z.union([z.number(), z.custom<`${number}:${number}`>(value => typeof value === 'string' && value.length <= 24)])
  .refine(value => widgetAspectRatio(value) !== undefined,
  { message: 'aspect must be a width-to-height ratio between 1:10 and 10:1, such as 1, 16 / 9 or "16:9"' })
// Curated resources resolve by stable ID only. No URL or CSS input.
const typography = z.strictObject({
  family: fontFamilySchema.optional(),
  weight: fontWeightSchema.optional(),
  width: fontWidthSchema.optional(),
  roundness: roundnessSchema.optional(),
  italic: z.boolean().optional(),
  caseForms: z.boolean().optional(),
  numerals: numeralsSchema.optional(),
  size: z.number().min(8).max(200).optional(),
  transform:z.literal('uppercase').optional(),
  tracking: z.enum(['tight','normal','wide','wider']).optional(),
  leading: z.enum(['tight','normal','relaxed']).optional(),
  trim: z.literal('cap').optional(),
})
const length = z.number().min(0).max(65535)
const track = z.discriminatedUnion('kind', [
  z.strictObject({kind:z.literal('fixed'),size:length}),
  z.strictObject({kind:z.literal('intrinsic')}),
  z.strictObject({kind:z.literal('flex'),weight:z.int().positive().max(65535)}),
])
const tracks = z.array(track).min(1).max(40)
const coordinate = z.int().positive().max(40)
const modifiers = z.array(z.discriminatedUnion('op',[
  z.strictObject({op:z.literal('padding'),all:length.optional(),horizontal:length.optional(),vertical:length.optional()})
    .refine(x => x.all !== undefined ? x.horizontal === undefined && x.vertical === undefined : x.horizontal !== undefined && x.vertical !== undefined),
  z.strictObject({op:z.literal('frame'),width:z.union([length,z.literal('fill')]).optional(),height:z.union([length,z.literal('fill')]).optional(),
    maxWidth:z.custom<`${number}%`>(value => typeof value === 'string' && /^([1-9]\d?|100)%$/.test(value),{message:'maxWidth must be a whole share of the stack from "1%" to "100%"'}).optional()})
    .refine(x => x.width !== undefined || x.height !== undefined || x.maxWidth !== undefined),
  z.strictObject({op:z.literal('clip'),radius:z.union([length,z.literal('concentric')])}),
  z.strictObject({op:z.literal('background'),paint:z.enum(['primary','surface','accent','accentWash'])}),
  z.strictObject({op:z.literal('tone'),index:expr,tinted:z.literal('keep').optional()}),
  z.strictObject({op:z.literal('overlay'),content:z.lazy((): z.ZodType<WidgetNode> => node),
    anchor:z.enum(['topStart','topEnd','bottomStart','bottomEnd','trailingTop','trailingBottom']),inset:length}),
  z.strictObject({op:z.literal('over'),content:z.lazy((): z.ZodType<WidgetNode> => node),inset:z.number().min(-40).max(40),each:z.literal('line').optional(),behind:z.literal(true).optional()}),
  z.strictObject({op:z.literal('bleed'),sides:z.enum(['all','horizontal','vertical','top','bottom','leading','trailing'])}),
  z.strictObject({op:z.literal('opensCover'),event:z.string().min(1).max(64),input:z.string().min(1).max(64)}),
  z.strictObject({op:z.literal('scaleToFill'),min:z.number().min(0.25).max(8).optional(),max:z.number().min(0.25).max(8).optional(),
    align:z.enum(['start','center','end']).optional(),vertical:z.enum(['start','center','end']).optional()}).refine(x => (x.min ?? 1) <= (x.max ?? 4), 'min must not exceed max'),
  z.strictObject({op:z.literal('layoutPriority'),value:z.int().min(-3).max(3)}),
  z.strictObject({op:z.literal('fixedSize')}),
])).max(developmentEnvelope.depth)
const scalar = z.union([z.string().max(256),z.boolean(),z.number()])
const equals = z.strictObject({field:ref,equals:scalar,not:z.boolean().optional()})
const fieldCondition = z.union([
  equals,
  z.strictObject({field:ref,includes:scalar}),
  z.strictObject({field:ref,present:z.boolean()}),
  z.strictObject({field:ref,above:z.union([z.number(),ref]),not:z.boolean().optional()}),
  z.strictObject({field:ref,below:z.union([z.number(),ref]),not:z.boolean().optional()}),
  z.strictObject({field:ref,among:ref,not:z.boolean().optional()}),
  z.strictObject({field:ref,after:ref,not:z.boolean().optional()}),
  z.strictObject({field:ref,before:ref,not:z.boolean().optional()}),
  z.strictObject({field:ref,days:z.union([z.int().min(1).max(31),ref]),not:z.boolean().optional()}),
])
const conditions = z.array(z.union([fieldCondition, z.strictObject({any:z.array(fieldCondition).min(2).max(8)})])).max(8)
const common = { when:conditions.optional(), modifiers:modifiers.optional(), priority: z.enum(['required', 'preferred', 'optional']).optional(), accent: z.boolean().optional(), redact: z.literal(false).optional() }
const range = { min: z.number(), max: z.number(), step: z.number().positive() }
const buttonFace = {plain:z.boolean().optional(), emphasis:z.enum(['accent','muted','subdued']).optional(), outset:z.boolean().optional()}
/** A choice's limits (HAK-294): options shown at once, and named options. Labels fit a segment or a drawer track. */
export const widgetChoiceBudgets = { maxOptions: 16, maxOptionLabel: 16 } as const
const choiceOptions = {
  options: ref,
  labels: z.record(z.string().max(64), z.string().max(widgetChoiceBudgets.maxOptionLabel))
    .refine(labels => Object.keys(labels).length <= widgetChoiceBudgets.maxOptions, 'A choice names at most 16 options.').optional(),
  icons: z.record(z.string().max(64), iconNameSchema)
    .refine(icons => Object.keys(icons).length <= widgetChoiceBudgets.maxOptions, 'A choice gives at most 16 options an icon.').optional(),
  reported: z.strictObject({ labels: ref.optional(), icons: ref.optional() }).optional(),
  owner: z.strictObject({ order: ref.optional(), icons: ref.optional() }).optional(),
  exclude: z.array(z.string().min(1).max(64)).min(1).max(widgetChoiceBudgets.maxOptions).optional(),
}
const control = {
  ...common, value: ref, action, arg: name, label: title,
  policy: z.strictObject({ send: z.enum(['continuous', 'release']), feedback: z.enum(['confirmed', 'optimistic']) }).optional(),
  get style() { return node.optional() },
}
/** How a changed value, icon or text arrives: `auto` uses the host's motion for that role, `none` snaps. */
const transition = z.enum(['auto','none']).optional()
const node: z.ZodType<WidgetNode> = z.lazy(() => z.discriminatedUnion('type', [
  sceneSchema.extend(common),
  chartSchema.extend(common),
  z.strictObject({ ...common, type: z.enum(['row','column']), children: z.array(node).min(1), align:z.literal('baseline').optional(),
    arrange:z.strictObject({align:z.enum(['start','center','end','stretch','baseline']).optional(),
      justify:z.enum(['start','center','end','between']).optional(),gap:length.optional(),fill:z.boolean().optional()}).optional() }),
  z.strictObject({ ...common, type:z.literal('alternatives'), children:z.array(node).min(2).max(developmentEnvelope.depth) }),
  z.strictObject({ ...common, type:z.literal('more'), outset:z.boolean().optional() }),
  z.strictObject({ ...common, type:z.literal('pager'), count:z.literal(false).optional() }),
  z.strictObject({ ...common, type:z.literal('disc'), content:node, lit:expr.optional(), ring:ref.optional() }),
  z.strictObject({ ...common, type:z.literal('rule'), axis:z.enum(['horizontal','vertical']) }),
  z.strictObject({ ...common, type:z.literal('progress'), value:ref, total:ref, at:ref.optional(), running:equals.optional(), times:z.boolean().optional(),
    seek:z.strictObject({ action, arg:name, when:conditions.optional() }).optional() }),
  z.strictObject({ ...common, type:z.literal('grid'), columns:tracks, rows:tracks, gap:length,
    cells:z.array(z.strictObject({row:coordinate,column:coordinate,rowSpan:coordinate,columnSpan:coordinate,child:node})).min(1) }),
  z.strictObject({ ...common, type: z.literal('icon'), name: z.union([iconNameSchema, ref, z.strictObject({ ref: z.literal('$complication.icon') }), z.strictObject({ ref: ref.shape.ref, map: z.literal('weather') })]), label: title.optional(), size:z.number().min(8).max(96).optional(), filled:expr.optional(), spin:expr.optional(), transition, level: z.enum(['primary','secondary','tertiary']).optional(), paint: name.optional() }),
  z.strictObject({ ...common, typography: typography.extend({lines:z.number().int().min(1).max(8).optional()}).optional(), type: z.literal('text'), text: z.union([expr, z.strictObject({ join:z.string().max(8), parts:z.array(expr).min(2).max(4) })]), overflow:z.literal('marquee').optional(), role: z.enum(['body','title','label','caption','name']).optional(), level: z.enum(['primary','secondary','tertiary']).optional(), transition, paint: name.optional() }),
  z.strictObject({ ...common, type: z.literal('strip'), index: expr, tinted: z.literal('keep').optional() }),
  z.strictObject({
    ...common, transition, paint: name.optional(), typography:typography.optional(), type: z.literal('value'), level: z.enum(['primary','secondary','tertiary']).optional(), scale: z.enum(['s','m','l']).optional(), value: expr, fallback: z.string().optional(), digits: expr.optional(),
    unitStyle:z.literal('compact').optional(),unitTypography:typography.optional(), fallbackDigits:expr.optional(), magnitude:z.boolean().optional(),
    words:z.strictObject({on:z.string().optional(),off:z.string().optional(),zero:z.string().optional()}).optional(),
    format: z.enum(['number','day','time','relativeDay','relativeTime','hour','hourOfDay','weekday','duration']).optional(), direction: z.enum(['until','since']).optional(), style: z.enum(['words','largest','minutes']).optional(), allDay: expr.optional(), unit: expr.optional(),
    pad: z.literal(2).optional(),
  }),
  z.strictObject({ ...control, type: z.literal('button'), value:ref.optional(), arg:name.optional(), sendValue:z.boolean().optional(),
    args:z.record(name,z.union([ref,scalar])).optional(), ...buttonFace,
    shape:z.enum(['round','pill','wide']).optional(), look:z.enum(['accent','regular','quiet','danger']).optional(), size:z.literal('small').optional(),
    color:name.optional(), confirm:z.union([z.literal(true), z.string().min(1).max(64)]).optional(), busy:conditions.optional(), disabled:conditions.optional(),
  }).refine(n => n.sendValue === undefined ? n.arg === undefined : n.args === undefined && !!n.arg && !!n.value),
  z.strictObject({ ...common, type:z.literal('image'), source:z.union([ref, extensionImageNameSchema]), label:title.optional(), fallback:node, aspect:aspect.optional() }),
  z.strictObject({ ...control, type: z.literal('stepper'), plain:z.boolean().optional(), controls:z.enum(['leading','trailing']).optional(), axis:z.enum(['horizontal','vertical']).optional(), decrement:node.optional(), increment:node.optional(),
    domain:z.union([z.strictObject({choices:ref}),z.strictObject({
      min:z.union([z.number(),ref]),max:z.union([z.number(),ref]),step:z.union([z.number().positive(),ref]),
    })]) }),
  z.strictObject({ ...control, ...buttonFace, type: z.literal('toggle'), args:z.record(name,z.union([ref,scalar])).optional() }),
  z.strictObject({ ...common, value: ref, action, arg: name, label: title, policy: control.policy, ...choiceOptions, type: z.literal('choice'),
    limit: z.int().min(1).max(widgetChoiceBudgets.maxOptions), arrangement: z.enum(['row','stack','balanced']).optional(),
    show: z.union([z.enum(['label','icon','both']), ref]).optional(), appearance: z.enum(['segments','chips']).optional(), selected: conditions.optional() }),
  z.strictObject({ ...control, ...range, type: z.literal('range'), track:z.enum(['bar','none','groove']).optional(), ends:z.strictObject({low:iconNameSchema,high:iconNameSchema}).optional(), gradient:z.literal('warmth').optional(), meter:expr.optional(), axis:z.enum(['horizontal','vertical']).optional(),drag:z.enum(['absolute','relative']).optional(),tapStyle:node.optional(), chip:node.optional(), travel:conditions.optional(), limits:z.strictObject({min:ref.optional(),max:ref.optional(),step:ref.optional()}).optional(), tap: z.strictObject({ action, arg: name, value: ref }).optional() }),
  z.strictObject({
    ...common, type: z.literal('dateGrid'), source: ref, month: z.union([z.int().min(-12).max(12), ref]).optional(),
    rows: z.enum(['fit','six']).optional(), header: z.boolean().optional(), outside: z.enum(['muted','hidden']).optional(),
    marks: z.enum(['underline','none']).optional(), chip: node.optional(), slots: z.int().min(1).max(6).optional(),
  }),
  z.strictObject({
    ...common, type: z.literal('dayColumns'), source: ref, days: z.union([z.literal(3), z.literal(7)]), header: z.boolean().optional(),
    chip: node.optional(), slots: z.int().min(1).max(6).optional(), item: node.optional(), empty: node.optional(),
  }).refine(n => !!n.chip || !!n.item, 'Draw events with a chip, an item or both.'),
  z.strictObject({
    ...common, type: z.literal('timeline'), source: ref, start: ref, end: ref, filter: conditions.optional(), item: node, brief: node.optional(),
    tall: z.number().min(14).max(200).optional(), least: z.number().min(4).max(200).optional(),
    hours: z.tuple([z.int().min(0).max(23), z.int().min(1).max(24)]).refine(([from, to]) => from < to, 'End after the first hour.').optional(),
    around: z.strictObject({ before: z.int().min(0).max(1440), after: z.int().min(1).max(1440) }).optional(),
    every: z.int().min(5).max(720).optional(), mark: node.optional(), now: node.optional(),
  }).refine(n => !n.hours || !n.around, 'Give a timeline hours or a stretch around now, not both.'),
  z.strictObject({ ...common, type: z.literal('slot'), slot: name, style: node.optional() }),
  z.strictObject({ ...common, type: z.literal('countdown'), typography: typography.optional() }),
  z.strictObject({ ...common, type: z.literal('coverAction'), command: z.literal('dismiss'), label: title, style: node.optional() }),
  z.strictObject({
    ...common, type: z.literal('columns'), source: ref, limit: z.int().min(1).max(24),
    minWidth: z.number().min(16).max(400), gap: z.number().min(0).max(40).optional(), ahead: z.boolean().optional(), item: node,
  }),
  z.strictObject({
    ...common, type: z.literal('repeat'), source: ref, limit: z.int().min(1).max(24), axis: z.enum(['vertical','horizontal']).optional(),
    gap: z.number().min(0).max(40).optional(), justify: z.enum(['start','end','between']).optional(), fill: z.boolean().optional(),
    fit: z.boolean().optional(), separator: node.optional(), ahead: z.boolean().optional(), scale: z.strictObject({ low: name, high: name }).optional(), item: node,
    leading: node.optional(), empty: node.optional(),
    sort: z.strictObject({ by: name, order: z.union([z.enum(['ascending','descending']), ref]) }).optional(), distinct: name.optional(), filter: conditions.optional(), remainder: node.optional(), count: conditions.optional(), sum: name.optional(), columns: z.int().min(2).max(4).optional(),
  }),
  z.strictObject({ ...common, type: z.literal('span'), from: ref, to: ref, min: ref, max: ref }),
  z.strictObject({
    ...common, type: z.literal('fitList'), source: ref, key: ref.optional(), limit: z.int().min(1).max(developmentEnvelope.items),
    row: node, groupBy: ref.optional(), where: ref.optional(), end: ref.optional(), heading: node.optional(), empty: node.optional(),
    sortBy:ref.optional(), leading:node.optional(), emptyDay:node.optional(), remainder:z.union([z.literal(false),node]).optional(), mark:conditions.optional(), pin:conditions.optional(), filter:conditions.optional(), overflow:z.enum(['scroll','page']).optional(),
    linger:z.number().min(0).max(10).optional(), flow:z.literal('wrap').optional(), gap:z.number().min(0).max(40).optional(),
    days:z.union([z.int().min(1).max(31),ref]).optional(),
  }),
]))
/** The drawer's limits (ADR-039): its own budget, apart from any layout's. A pair counts as two rows. */
export const widgetDrawerBudgets = { maxSections: 4, maxRows: 8, maxLabel: 24 } as const
const drawerLabel = z.string().max(widgetDrawerBudgets.maxLabel).refine(value => value.trim().length > 0)
const policy = control.policy
const drawerControl = { label: drawerLabel, value: ref, action, arg: name, policy, when: conditions.optional() }
const drawerChoice = z.strictObject({ ...drawerControl, ...choiceOptions, kind: z.literal('choice') })
const bound = z.union([z.number(), ref])
const drawerRow = z.discriminatedUnion('kind', [
  drawerChoice,
  z.strictObject({ kind: z.literal('pair'), rows: z.tuple([drawerChoice, drawerChoice]), when: conditions.optional() }),
  z.strictObject({ ...drawerControl, kind: z.literal('stepper'), domain: z.strictObject({ min: bound, max: bound, step: z.union([z.number().positive(), ref]) }),
    unit: z.string().max(8).optional() }),
  z.strictObject({ ...drawerControl, kind: z.literal('toggle'), icon: iconNameSchema.optional() }),
  z.strictObject({ ...drawerControl, ...range, kind: z.literal('level'), unit: z.string().max(8).optional(), gradient: z.literal('warmth').optional(),
    limits: z.strictObject({ min: ref.optional(), max: ref.optional(), step: ref.optional() }).optional() }),
  z.strictObject({ kind: z.literal('toggles'), label: drawerLabel, items: ref, itemLabel: ref, value: ref, action, arg: name, policy,
    args: z.record(name, z.union([ref, scalar])).refine(args => Object.keys(args).length <= 7, 'A toggles row passes at most 7 arguments.').optional(),
    when: conditions.optional() }),
])
const drawer = z.strictObject({
  title: expr.optional(),
  sections: z.array(z.strictObject({ label: drawerLabel.optional(), when: conditions.optional(), rows: z.array(drawerRow).min(1).max(widgetDrawerBudgets.maxRows) }))
    .min(1).max(widgetDrawerBudgets.maxSections),
}).refine(value => value.sections.flatMap(section => section.rows).reduce((sum, row) => sum + (row.kind === 'pair' ? 2 : 1), 0) <= widgetDrawerBudgets.maxRows,
  `A drawer holds at most ${widgetDrawerBudgets.maxRows} rows; a pair counts as 2.`)
const color = z.string().regex(/^#[a-fA-F0-9]{6}$/)
const optionValue = z.string().min(1).max(64).refine(value => !/[\p{Cc}\p{Cs}]/u.test(value))
const token = z.strictObject({ light: color, dark: color, tinted: z.literal('key').optional() })
/** Text setting caps in characters: the default (v2's 512) and the most `maxLength` may declare. */
export const widgetTextSetting = { defaultMax: 512, max: 4096 } as const
const setting = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('text'), label: title, default: z.string(), multiline: z.boolean().optional(),
    maxLength: z.int().min(1).max(widgetTextSetting.max).optional() }),
  z.strictObject({ kind: z.literal('hourCycle'), label: title, default: z.enum(['auto','h23','h12']) }),
  z.strictObject({ kind: z.literal('toggle'), label: title, default: z.boolean() }),
  z.strictObject({ kind: z.literal('background'), label: title, default: z.boolean() }),
  z.strictObject({ kind: z.literal('number'), label: title, default: z.number(), ...range }),
  z.strictObject({ kind: z.literal('choice'), label: title, default: z.union([z.string().max(64), z.number()]),
    options: z.array(z.strictObject({ value: z.union([z.string().max(64), z.number()]), label: title })).min(2).max(64) })
    .refine(s => new Set(s.options.map(o => typeof o.value)).size === 1 && new Set(s.options.map(o => o.value)).size === s.options.length,
      'Use distinct option values of one type.'),
  z.strictObject({ kind: z.literal('icon'), label: title, default: iconNameSchema }),
  // P-HAK-18: the widget's colour, the household key or a categorical colour.
  z.strictObject({ kind: z.literal('color'), label: title, default: z.enum(['key','amber','blue','red','green','purple','teal','pink','grey']) }),
  // HAK-352: the Owner's options and their order, from an input's list or fixed options the device may offer.
  z.strictObject({ kind: z.literal('list'), label: title, default: z.array(optionValue).max(widgetChoiceBudgets.maxOptions).nullable(),
    max: z.int().min(1).max(widgetChoiceBudgets.maxOptions),
    options: z.union([ref, z.array(z.strictObject({ value: optionValue, label: title, icon: iconNameSchema.optional() })).min(1).max(widgetChoiceBudgets.maxOptions)]),
    offeredBy: ref.optional(),
    // HAK-388: what Studio calls the two cards, such as Favourites and Other services, in place of Shown and Hidden.
    names: z.strictObject({ shown: title, hidden: title }).optional() })
    .refine(s => Array.isArray(s.options) || s.offeredBy === undefined, 'offeredBy narrows fixed options; options from an input are already what it offers.')
    .refine(s => !Array.isArray(s.options) || new Set(s.options.map(o => o.value)).size === s.options.length, 'Use distinct option values.'),
  z.strictObject({ kind: z.literal('optionIcons'), label: title, default: z.record(optionValue, iconNameSchema), options: ref }),
  // HAK-548: photos from a connection. The Owner's choice is the only value it can hold.
  z.strictObject({ kind: z.literal('photos'), label: title, default: z.null() }),
])
const packageKey = z.string().max(128).regex(/^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/)
const release = z.string().max(64).regex(/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[a-z0-9]+(?:[.-][a-z0-9]+)*)?$/)
const historyRequest = z.strictObject({ window: z.union([z.enum(['6h','24h','7d','localDay','local7d','local14d','localMonth']),
  // P-HAK-18: a choice setting of windows, so the Owner picks the period.
  z.strictObject({ ref: z.string().regex(/^\$settings\.[A-Za-z]\w{0,63}$/) })]), resolution: z.enum(['raw','minute','hour','day']),
  maxItems: z.int().min(1).max(developmentEnvelope.items), compare: z.literal('previous').optional() })
/** How many settings an input may pass to its extension, and the most characters they take as JSON (HAK-723). */
export const widgetReportSettings = { most: 16, characters: 4096 } as const
const inputs = z.record(name, z.strictObject({ capability: v2CapabilityNameSchema, optional: z.boolean().optional(),
  multiple: z.strictObject({ max: z.int().min(2).optional(), combine: z.record(name, z.union([z.enum(['sum', 'max', 'first']),
    z.strictObject({ by: z.array(name).min(1).max(4), descending: z.literal(true).optional() })])).optional() }).optional(),
  history: historyRequest.optional(),
  historyByFootprint: z.record(z.string().max(16).regex(/^\d{1,2}x\d{1,2}$/), historyRequest).refine(sizes => Object.keys(sizes).length <= 16, 'Give at most 16 sizes.').optional(),
  range: z.strictObject({ span: z.enum(['upcoming','days3','week','month','twoMonths']),
    maxItems: z.int().min(1).max(developmentEnvelope.items) }).optional(),
  settings: z.array(name).min(1).max(widgetReportSettings.most).optional() }))
// Preview samples (doc 30): reports are checked against their capability semantically, so authors get the report codes.
const settingValue = z.union([scalar, z.null(), z.array(z.string().max(64)).max(widgetChoiceBudgets.maxOptions), z.record(z.string().max(64), z.string().max(64))])
const previewSample = { reports: z.record(name, z.record(z.string(), z.unknown())).optional(), settings: z.record(name, settingValue).optional() }
const preview = z.strictObject({
  ...previewSample, at: z.string().max(19).optional(), zone: z.string().max(64).optional(),
  footprints: z.record(z.string().max(200), z.strictObject(previewSample)).optional(),
})
/** Presets (HAK-491): how many a package may offer, and how many hints of each kind one may give. */
export const widgetPresetBudgets = { maxPresets: 16, maxHints: 12 } as const
const hints = (item: z.ZodString) => z.array(item).min(1).max(widgetPresetBudgets.maxHints).optional()
/** A preset's key, kept on a placed widget: letters, digits, `-` and `_`. */
export const widgetPresetKeyPattern = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/
const preset = z.strictObject({
  key: z.string().regex(widgetPresetKeyPattern), title, settings: z.record(name, settingValue).optional(),
  suggest: z.strictObject({
    input: name.optional(),
    deviceClass: hints(z.string().regex(/^[a-z0-9_]{1,32}$/)),
    unit: hints(z.string().min(1).max(32)),
    words: hints(z.string().min(1).max(32)),
  }).optional(),
  preview: z.strictObject(previewSample).optional(),
})
const presets = z.array(preset).min(1).max(widgetPresetBudgets.maxPresets)
  .refine(list => new Set(list.map(item => item.key)).size === list.length, 'Give each preset its own key.')
export const manifestSchema: z.ZodType<WidgetManifest> = z.strictObject({
  formatVersion: z.literal(1), kind: z.literal('widget'), key: packageKey, release,
  title, inputs, settings: z.record(name, setting), palette: z.record(name, token).optional(), drawer: drawer.optional(),
  slots: z.record(name, z.strictObject({
    accepts: z.array(z.enum(['inline','text'])).min(1).max(2).refine(list => new Set(list).size === list.length, 'List each shape once.'),
    lines: z.union([z.literal(1), z.literal(2)]).optional(), required: z.boolean().optional(),
  })).optional(),
  presents: z.array(z.strictObject({ event: z.string().min(1).max(64), input: name })).min(1).max(8).optional(),
  preview: preview.optional(),
  presets: presets.optional(),
  layouts: z.array(z.strictObject({
    footprint: z.string().regex(widgetFootprintPattern).max(200).refine(key => widgetFootprintEntries(key).every(entry => {
      // A range runs from its smaller corner to a larger one (doc 36).
      const span = entry.includes('..') ? widgetFootprintSpan(entry) : undefined
      return !span || span.cols[0] <= span.cols[1] && span.rows[0] <= span.rows[1] && (span.cols[0] < span.cols[1] || span.rows[0] < span.rows[1])
    }), 'A range runs from its smaller corner to a larger one, such as 4x4..6x8.')
      .refine(key => widgetFootprintEntries(key).every((entry, at, all) => !all.slice(0, at).some(other => widgetFootprintsOverlap(other, entry))),
        'List each size once, such as 4x2, 6x3.'),
    orientation: z.enum(['landscape','portrait']).optional(),
    size: z.enum(['compact','regular','expanded']).optional(),
    shape:z.enum(['standard','capsule']).optional(), surface:z.literal('brand').optional(), padding:z.union([length, z.enum(['tight','regular','loose']), z.strictObject({vertical:length,start:length,end:length})]).optional(),
    lit: z.strictObject({ when: conditions.min(1), mixed: conditions.optional(), tint: ref.optional() }).optional(),
    attention: conditions.min(1).optional(),
    artwork: z.strictObject({ image:ref, when:conditions.min(1).optional(), fill:z.enum(['tint','image']).optional(), scrim:conditions.min(1).optional(), tap:z.literal('next').optional() }).optional(),
    tint: z.strictObject({ map: z.literal('weather'), value: ref }).optional(),
    // Doc 35: where a page layout's background comes from. Pages never draw the tile surface.
    background: z.union([z.enum(['page','theme']), z.strictObject({ type:z.literal('shader'), preset:z.enum(['meshGradient','grainGradient','warp','dotOrbit']),
      colors:z.union([z.array(z.string().regex(/^#[0-9a-fA-F]{6}$/)).min(2).max(4), z.strictObject({ image:ref }), z.strictObject({ color:ref, map:z.literal('weather').optional() })]).optional(), speed:z.number().min(0).max(2).optional() })]).optional(),
    backdrop: node.optional(), root: node, ambient: node.optional(), interactive: node.optional(),
  })).min(1),
})

// Complication text parts (doc 29). Lengths and scopes are semantic checks, so authors get a named code.
const zone = z.union([z.string().min(1).max(64), ref])
const plainParts = [
  z.string().max(64), ref,
  z.strictObject({ format: z.enum(['time','weekday','day','month']), value: ref, zone: zone.optional() }),
  z.strictObject({ format: z.literal('number'), value: ref, digits: z.union([z.literal(0),z.literal(1),z.literal(2),ref]).optional() }),
  z.strictObject({ format: z.literal('until'), value: ref, style: z.enum(['words','largest']).optional(), zero: z.string().min(1).max(16).optional() }),
  z.strictObject({ format: z.literal('option'), value: ref }),
] as const
/** How deep conditions may nest in a complication's text and icon: enough for a value with a few states. */
export const complicationDepth = 6
const partAt = (depth: number): z.ZodType<WidgetTextPart> => {
  if (depth === 0) return z.union(plainParts)
  const parts = z.array(partAt(depth - 1)).min(1).max(8)
  return z.union([...plainParts, z.strictObject({ when: conditions.min(1), then: parts, else: parts.optional() })])
}
const complicationText = z.array(partAt(complicationDepth)).min(1).max(8)
const plainIcons = [iconNameSchema, z.strictObject({ ref: ref.shape.ref, map: z.literal('weather').optional() })] as const
const iconAt = (depth: number): z.ZodType<ComplicationIcon> => {
  if (depth === 0) return z.union(plainIcons)
  const icon = iconAt(depth - 1)
  return z.union([...plainIcons, z.strictObject({ when: conditions.min(1), then: icon, else: icon.optional() })])
}
export const complicationSchema: z.ZodType<ComplicationManifest> = z.strictObject({
  formatVersion: z.literal(1), kind: z.literal('complication'), key: packageKey, release,
  title, inputs, settings: z.record(name, setting),
  shape: z.enum(['inline','text','value']),
  picks: z.record(name, z.strictObject({ from: ref, where: conditions.min(1).optional() })).refine(picks => Object.keys(picks).length <= 4, 'A complication has at most 4 picks.').optional(),
  content: z.strictObject({
    icon: iconAt(complicationDepth).optional(), text: complicationText, label: complicationText.optional(),
    // Required, but checked semantically so a missing form reports COMPLICATION_TEXT_REQUIRED.
    spoken: complicationText.optional(), short: complicationText.optional(),
  }) as z.ZodType<ComplicationManifest['content']>,
  tap: z.strictObject({ action, args: z.record(name, scalar).optional() }).optional(),
  preview: preview.omit({ footprints: true }).optional(),
})

export const pointerPart = (key: PropertyKey) => String(key).replaceAll('~','~0').replaceAll('/','~1')
export function error(code: string, path: string, expected: string, actual: string, hint: string): WidgetDiagnostic {
  return { phase: 'structural', severity: 'error', code, path, expected, actual, hint }
}

export const byteLimit = () => error('COST_LIMIT', '', `≤ ${developmentEnvelope.bytes} bytes`, 'oversize', 'Reduce package size.')
export const bytes = (text: string) => new TextEncoder().encode(text).byteLength

// JSON.parse loses duplicate keys. After syntax validation, inspect the original
// quoted key tokens (including escaped spellings) once, before schema validation.
export function duplicateKey(json: string): WidgetDiagnostic | undefined {
  const keys: Set<string>[] = []
  for (const match of json.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}]/g)) {
    const token = match[0]
    if (token === '{') keys.push(new Set())
    else if (token === '}') keys.pop()
    else if (token.endsWith(':')) {
      const key = JSON.parse(token.slice(0,-1)) as string
      const seen = keys[keys.length - 1]!
      if (seen.has(key)) return error('DUPLICATE_KEY', '', 'unique object keys', key, `Remove repeated key at offset ${match.index}.`)
      seen.add(key)
    }
  }
}

// Validate plain data before traversing a recursive schema. Count shared author
// objects at every use so a small DAG cannot expand into an unbounded wire tree.
export function guardData(value: unknown): WidgetDiagnostic | undefined {
  const stack = new Set<object>()
  let remaining = developmentEnvelope.bytes as number
  function visit(item: unknown, path: string): WidgetDiagnostic | undefined {
    if (--remaining < 0) return byteLimit()
    if (item === null || typeof item === 'boolean') return
    if (typeof item === 'string') {
      remaining -= item.length
      return remaining < 0 ? byteLimit() : undefined
    }
    if (typeof item === 'number' && Number.isFinite(item)) return
    if (typeof item !== 'object' || stack.has(item) ||
        (!Array.isArray(item) && ![Object.prototype,null].includes(Object.getPrototypeOf(item)))) {
      return error('INVALID_JSON', path, 'finite JSON data', typeof item, 'Use literals and acyclic plain records.')
    }
    if (stack.size >= developmentEnvelope.depth * 2 + 10) {
      return error('COST_LIMIT', path, 'bounded JSON depth', String(stack.size), 'Flatten nested structures.')
    }
    stack.add(item)
    if (Array.isArray(item) && item.length > remaining) return byteLimit()
    for (const key of Object.keys(item)) {
      remaining -= key.length
      const issue = visit((item as Record<string, unknown>)[key], path + '/' + pointerPart(key))
      if (issue) return issue
    }
    stack.delete(item)
  }
  return visit(value, '')
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_, item) =>
    item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.keys(item).sort().map(k => [k, item[k]]))
      : item)
}
