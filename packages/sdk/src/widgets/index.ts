// The author surface emits data. The Node CLI and the shared renderer stay outside this graph.
import type {
  WidgetAction, WidgetAspect, WidgetColorSetting, WidgetDrawer, WidgetDrawerChoice, WidgetDrawerRow, WidgetExpr, WidgetLayout, WidgetManifest, WidgetMultipleInput, WidgetNode, WidgetPolicy, WidgetPredicate, WidgetPreset, WidgetPresetSuggestion, WidgetPreviewDeclaration, WidgetRef, WidgetScalar, WidgetSetting,
  WidgetSettingOption, WidgetShaderBackground, WidgetShaderColors,
} from '@haku/contracts/widgets'
import { record } from './sources.ts'
import { stack } from './layout.ts'
export type { WidgetAction, WidgetAspect, WidgetColorSetting, WidgetDrawer, WidgetDrawerChoice, WidgetDrawerRow, WidgetExpr, WidgetLayout, WidgetManifest, WidgetNode, WidgetPolicy, WidgetPredicate, WidgetPreset, WidgetPresetSuggestion, WidgetPreviewDeclaration, WidgetRef, WidgetSetting, WidgetSettingOption, WidgetShaderBackground, WidgetShaderColors }

// Known field names catch author typos. Validate extension names against the installed registry at build time.
type Standard = {
  'media.playback.v1': { fields:'state'|'isOn'|'title'|'artist'|'album'|'source'|'sources'|'app'|'shuffle'|'repeat'|'repeatModes'|'artwork'|'duration'|'position'|'positionAt'|'volume'|`supports.${'play'|'pause'|'next'|'previous'|'setVolume'|'setPower'|'seek'|'shuffle'|'repeat'|'source'}`; actions:'play'|'pause'|'previous'|'next'|'setVolume'|'setPower'|'seek'|'setShuffle'|'setRepeat'|'setSource' }
  'climate.control.v1': { fields: 'isOn'|'unit'|'current'|'target'|'min'|'max'|'step'|'mode'|'modes'|'action'|'fanMode'|'fanModes'|'swing'|'swingModes'|'swingHorizontal'|'swingHorizontalModes'; actions: 'setTarget'|'setMode'|'setPower'|'setFanMode'|'setSwing'|'setSwingHorizontal' }
  'sensor.number.v1': { fields: 'value' | 'digits' | 'unit' | 'deviceClass'; actions: never }
  'light.power.v1': { fields: 'isOn' | 'level'; actions: 'setPower' | 'setLevel' }
  'control.mode.v1': { fields: 'mode' | 'modes' | 'icons' | 'labels'; actions: 'setMode' }
  'tasks.list.v1': { fields: 'items' | 'open'; actions: 'setDone' }
  'calendar.events.v1': { fields: 'events' | 'calendars'; actions: never }
  'calendar.range.v1': { fields: 'events' | 'calendars' | 'range' | 'coverage' | 'truncated' | 'zone'; actions: never }
}
type Names<C extends string, K extends 'fields' | 'actions'> = C extends keyof Standard ? Standard[C][K] : string
const reference = <T extends string>(ref: T) => record({ ref })
/**
 * Something the Owner picks for the widget: a resource with this capability. `optional` lets them leave it out.
 * `multiple` lets them pick several, read as the list `entries`: each has the capability's fields and `entry` (`key`,
 * `name`, `icon`, `color`, `index`, `availability`). `combine` also reads them as one, under `all`.
 * `settings` names the widget's settings its module needs, such as a filter. The module then makes this widget's report
 * in its `report` handler.
 */
export function input<const Alias extends string, const C extends string>(alias: Alias, capability: C,
  options: boolean | { optional?: boolean; multiple?: WidgetMultipleInput; settings?: readonly string[] } = false) {
  const { optional = false, multiple, settings } = typeof options === 'boolean' ? { optional: options } : options
  return {
    alias, capability, optional, ...(multiple ? { multiple: record({ ...multiple }) } : {}), ...(settings ? { settings: [...settings] } : {}),
    /** With `multiple`: what the Owner picked, in order. */
    entries: reference(`${alias}.entries` as const),
    /** With `combine`: a field of everything picked. An item of a joined list also has `entry`. */
    all: (name: string): WidgetRef => reference(`${alias}.all.${name}`),
    /** With `combine`: how many the Owner picked. */
    picked: reference(`${alias}.picked` as const),
    /** With `combine`: how many of them don't answer. */
    missing: reference(`${alias}.missing` as const),
    field: <K extends Names<C, 'fields'>>(name: K) => reference(`${alias}.${name}` as const),
    action: (name: Names<C, 'actions'>) => record({ input: alias, name }),
  }
}

/** The display's `zoom` (75 to 150), or whether it is `dark`. */
export const environment = (key:'zoom'|'dark'):WidgetRef => reference(`$env.${key}`)

/**
 * Whether the data is `stale`, `unavailable` or `loading`, and `asOf`, when it was read. For one input, or without
 * one for all the widget needs. `message` and `tone` are about the last failed command, such as "No reply".
 */
export const status = (key:'stale'|'unavailable'|'loading'|'asOf'|'message'|'tone', input?:string):WidgetRef =>
  reference(input === undefined ? `$status.${key}` : `$status.inputs.${input}.${key}`)

/** Text the Owner types. `multiline` takes line breaks, and `maxLength` is 512 unless you say, up to 4,096. */
export const textSetting = (label: string, initial: string, options: { multiline?: true; maxLength?: number } = {}) => record({ kind: 'text' as const, label, default: initial, ...options })
/**
 * A 12 or 24-hour clock for this widget: `auto` follows the household. Haku applies it to every time the widget
 * shows. One for each widget.
 */
export const hourCycleSetting = (label = 'Clock', initial: 'auto' | 'h23' | 'h12' = 'auto') => record({ kind: 'hourCycle' as const, label, default: initial })
/** A number from `min` to `max`, in steps. */
export const numberSetting = (label: string, initial: number, min: number, max: number, step = 1) =>
  record({ kind: 'number' as const, label, default: initial, min, max, step })
/** On or off. */
export const toggleSetting = (label: string, initial: boolean) => record({ kind: 'toggle' as const, label, default: initial })
/** Any Material Symbol. Draw it with `icon(setting(settings, 'icon'))`. */
export const iconSetting = (label: string, initial: Extract<NodeOf<'icon'>['name'], string>) => record({ kind: 'icon' as const, label, default: initial })
/**
 * The widget's colour: `key` follows the household. Haku paints everything `accent` with it, so no layout reads it.
 * One for each widget.
 */
export const colorSetting = (label = 'Colour', initial: WidgetColorSetting = 'key') => record({ kind: 'color' as const, label, default: initial })
/**
 * Which options show, and in which order. `options` is an input's list, such as `control.field('modes')`, or a list
 * of your own, which `offeredBy` can narrow to what the device has. An `initial` of null follows the device until the
 * Owner changes it. `cards` names the two lists in Studio.
 */
export function listSetting(label: string, options: WidgetRef | readonly WidgetSettingOption[], { max, initial = null, offeredBy, cards }:
  { max: number; initial?: readonly string[] | null; offeredBy?: WidgetRef; cards?: readonly [shown: string, hidden: string] }) {
  return record({ kind: 'list' as const, label, default: initial === null ? null : [...initial], max,
    options: Array.isArray(options) ? options.map(option => ({ ...option })) : options as WidgetRef, ...(offeredBy ? { offeredBy } : {}),
    ...(cards ? { names: { shown: cards[0], hidden: cards[1] } } : {}) })
}
/** An icon for each option of an input's list, for a choice's `owner.icons`. */
export const optionIconsSetting = (label: string, options: WidgetRef, initial: Record<string, Extract<NodeOf<'icon'>['name'], string>> = {}) =>
  record({ kind: 'optionIcons' as const, label, default: { ...initial }, options })
/** Photos from a connected library. Haku plays them, and `photo()` reads the one to show. One for each widget. */
export const photosSetting = (label = 'Photos') => record({ kind: 'photos' as const, label, default: null })
/** The photo the widget's `photosSetting` shows now, or its date, place or album. Missing until there is one. */
export const photo = (field: 'image' | 'date' | 'place' | 'album'): WidgetRef => reference(`$photo.${field}`)
/** The photo behind the page, for a caption over it: one field, or the whole photo to ask whether there is one. */
export const backgroundPhoto = (field?: 'date' | 'place' | 'album'): WidgetRef => reference(field ? `$background.photo.${field}` : '$background.photo')
/** Whether the tile has a background. Without one, the content sits on the page. One for each widget. */
export const backgroundSetting = (label = 'Background', initial = true) => record({ kind: 'background' as const, label, default: initial })
/** `bare` is true while the Owner has the tile's background off. */
export const surface = (key: 'bare'): WidgetRef => reference(`$surface.${key}`)
/** `light` or `dark`: what the widget is drawn on. Text follows it by itself, so this is for paints of your own. */
export const backgroundTone = (): WidgetRef => reference('$background.tone')
/** The value of one of the widget's settings. */
export function setting<S extends WidgetManifest['settings']>(_settings: S, key: keyof S & string) {
  return reference(`$settings.${key}`)
}

type Variant = Omit<WidgetLayout, 'footprint' | 'orientation' | 'size'>
/** A tile with round ends, for one row or one column. A 1×1 becomes a circle. */
export const capsule = (root: WidgetNode, options: Omit<Variant, 'root' | 'shape'> = {}): Variant =>
  record({ ...options, shape: 'capsule' as const, root })
/**
 * Lights the tile in the key colour while `when` holds, or in the warmth of `tint`, in kelvin. While `mixed` holds it
 * is half lit, for a group that is partly on.
 */
export const lit = (layout: WidgetNode | Variant, options: NonNullable<WidgetLayout['lit']>): Variant =>
  record({ ...('root' in layout ? layout : { root: layout }), lit: options })
/** Turns the tile amber while the conditions hold, such as a garage door left open. */
export const attention = (layout: WidgetNode | Variant, when: WidgetPredicate[]): Variant =>
  record({ ...('root' in layout ? layout : { root: layout }), attention: when })
/**
 * Paints the tile in a picture's colour, or with `fill: 'image'` draws the picture itself. `scrim` shades only the
 * bottom, behind a caption, while its conditions hold. `tap: 'next'` shows the next photo of a `photosSetting`.
 */
export const artwork = (layout: WidgetNode | Variant, options: NonNullable<WidgetLayout['artwork']>): Variant =>
  record({ ...('root' in layout ? layout : { root: layout }), artwork: options })
type PageSize = 'compact' | 'regular' | 'expanded'
type Orientation = 'landscape' | 'portrait'
/**
 * A tile footprint such as `4x2`, a range of sizes such as `4x2..6x3`, a list such as `4x2, 6x3`, or a Full Page layout: `page`, optionally split by size class and orientation, such as
 * `page/compact`, `page/landscape` or `page/compact/landscape`. Every page needs a compact layout or one without
 * a size; a class without its own layout takes the one without a size, then the next smaller class.
 */
type Tile = `${number}x${number}` | `${number}x${number}..${number}x${number}`
type Footprint = Tile | `${Tile}, ${string}` | 'page' | `page/${Orientation}` | `page/${PageSize}` | `page/${PageSize}/${Orientation}`
/**
 * A widget: a key that starts with your extension's id, a version, a title, its inputs, and a layout for each size. A
 * size is `4x2`, a range such as `4x2..6x3`, a list such as `4x2, 6x3, 8x3`, or `page`, which can name a size class and
 * an orientation: `page/compact/portrait`.
 */
export function widget(
  key: string, release: string, title: string,
  inputs: readonly (Pick<ReturnType<typeof input>, 'alias' | 'capability' | 'optional'> & { multiple?: WidgetMultipleInput; history?: WidgetManifest['inputs'][string]['history']
    historyByFootprint?: WidgetManifest['inputs'][string]['historyByFootprint']; range?: WidgetManifest['inputs'][string]['range']; settings?: string[] })[],
  layouts: Partial<Record<Footprint, WidgetNode | Variant>>,
  settings: WidgetManifest['settings'] = {}, palette?: WidgetManifest['palette'],
  /** What the More button opens. See `drawer()`. */
  drawer?: WidgetDrawer,
  /** Places for complications on its pages. Draw each with `slot()`. */
  slots?: WidgetManifest['slots'],
  /** The events it shows for as a cover. See `presents()`. */
  presents?: WidgetManifest['presents'],
): WidgetManifest {
  const declarations = Object.fromEntries(inputs.map(({ alias, capability, optional, multiple, history, historyByFootprint, range, settings }) =>
    [alias, { capability, ...(optional ? { optional } : {}), ...(settings ? { settings } : {}), ...(multiple ? { multiple } : {}), ...(history ? { history } : {}),
      ...(historyByFootprint ? { historyByFootprint } : {}), ...(range ? { range } : {}) }]))
  if (Object.keys(declarations).length !== inputs.length) throw new Error('Duplicate input alias')
  return record({
    formatVersion: 1 as const, kind: 'widget' as const, key, release, title, inputs: declarations, settings,
    layouts: Object.entries(layouts).map(([key, entry]) => {
      const [footprint = key, ...parts] = key.split('/')
      const orientation = parts.find(part => part === 'landscape' || part === 'portrait')
      const size = parts.find(part => part !== orientation)
      const place = { footprint, ...(size ? { size: size as PageSize } : {}), ...(orientation ? { orientation } : {}) }
      return 'type' in entry! ? { ...place, root: entry } : { ...entry!, ...place }
    }),
    ...(slots ? { slots } : {}),
    ...(presents?.length ? { presents } : {}),
    ...(palette ? { palette } : {}),
    ...(drawer ? { drawer } : {}),
  })
}

/**
 * Made-up data for the catalog, `haku preview` and the loading skeleton. `at` is the moment it shows, in `zone`, and
 * `footprints` gives one size its own.
 */
export const preview = (manifest: WidgetManifest, sample: WidgetPreviewDeclaration): WidgetManifest => record({ ...manifest, preview: sample })

/**
 * Lists the widget again in Studio for one use, such as Batteries for a bar chart. Each preset has settings, and
 * `suggest` puts matching resources first.
 */
export const presets = (manifest: WidgetManifest, list: readonly WidgetPreset[]): WidgetManifest =>
  record({ ...manifest, presets: [...(manifest.presets ?? []), ...list] })

type NodeOf<T extends WidgetNode['type']> = Extract<WidgetNode, { type: T }>
/** The More button, which opens the widget's drawer. Holding the tile opens it too. */
export const more = (options:{outset?:boolean} = {}):WidgetNode => record({type:'more',...options})
/** A thin line between things. */
export const rule = (axis:'horizontal'|'vertical'='horizontal'):WidgetNode => record({type:'rule',axis})
/**
 * A round chip behind its content. `lit` lights it. `ring` draws progress around it from 0 to 100, or a turning arc
 * while the value is null.
 */
export const disc = (content:WidgetNode, lit?:WidgetExpr, ring?:WidgetRef):WidgetNode =>
  record({type:'disc',content,...(lit === undefined ? {} : {lit}),...(ring === undefined ? {} : {ring})})
/**
 * How far along a track is. `at` is when `value` was read and `running` when it moves, so the bar keeps going between
 * reports. `times` shows the time played and left, and `seek` lets a finger move it.
 */
export const progress = (value:WidgetRef,total:WidgetRef,options:Pick<NodeOf<'progress'>,'at'|'running'|'times'|'seek'> = {}):WidgetNode =>
  record({type:'progress',value,total,...options})
/** A row with Haku's own spacing. `stack` has options. */
export const row = (...children: WidgetNode[]): WidgetNode => record({ type: 'row', children })
/** A column with Haku's own spacing. `stack` has options. */
export const column = (...children: WidgetNode[]): WidgetNode => record({ type: 'column', children })
/**
 * A Material Symbol, or a reference to an `iconSetting`. `filled` can follow a reference. Give a `label` when the
 * icon says something the text doesn't.
 */
export const icon = (name: NodeOf<'icon'>['name'], label?: string, size?: number, filled?: WidgetExpr): WidgetNode =>
  record({ type: 'icon', name, ...(label ? { label } : {}), ...(size !== undefined ? { size } : {}), ...(filled !== undefined ? { filled } : {}) })
/** The icon for a forecast's `condition`: `icon(weatherCondition(weather.field('condition')))`. */
export const weatherCondition = (condition: WidgetRef): NodeOf<'icon'>['name'] => ({ ref: condition.ref, map: 'weather' })
/** Text in a role, which sets its size and weight. `typography` changes them. */
export const text = (text: NodeOf<'text'>['text'], role: NodeOf<'text'>['role'] = 'body', typography?: NodeOf<'text'>['typography']): WidgetNode =>
  record({ type: 'text', text, role, ...(typography ? { typography } : {}) })
/** Text in the `label` role: small and quiet. */
export const label = (expr: WidgetExpr) => text(expr, 'label')
/** How strong a text or icon is: `primary`, `secondary` or `tertiary`. */
export const level = (node: WidgetNode, level: NonNullable<NodeOf<'text'>['level']>): WidgetNode => {
  if (node.type !== 'text' && node.type !== 'icon') throw new TypeError('level() applies to text and icon nodes')
  return record({ ...node, level })
}
/**
 * Paints a text, value or icon: `accent` is the key colour, `accentSecondary` a quieter one, and any other name is a
 * colour from the widget's palette.
 */
export const paint = (node: WidgetNode, name: 'accent' | 'accentSecondary' | (string & {})): WidgetNode => {
  if (node.type !== 'text' && node.type !== 'value' && node.type !== 'icon') throw new TypeError('paint() applies to text, value and icon nodes')
  return record({ ...node, paint: name })
}
/** Text in the `caption` role: a small heading in capitals. */
export const caption = (expr: WidgetExpr) => text(expr, 'caption')
/** A number, a time or a date, which rolls when it changes. */
export const value = (value: WidgetExpr, options: Omit<NodeOf<'value'>, 'type' | 'value'> = {}): WidgetNode =>
  record({ type: 'value', value, ...options })
/**
 * A thin coloured bar beside an item, such as `strip(item.color)` for an event. `tinted: 'keep'` keeps the colour on
 * tinted displays.
 */
export const strip = (index: WidgetExpr, options: { tinted?: 'keep' } = {}): WidgetNode =>
  record({ type: 'strip', index, ...(options.tinted === 'keep' ? { tinted: 'keep' as const } : {}) })
/** Changes a value, icon or text at once, without motion, for something that changes every second. */
export function snap(node: WidgetNode): WidgetNode {
  if (node.type !== 'value' && node.type !== 'icon' && node.type !== 'text') throw new TypeError('snap() applies to value, icon or text nodes.')
  return record({ ...node, transition: 'none' }) as WidgetNode
}
/** What a slot's `style` can draw. */
export type ComplicationScope = Readonly<Record<'icon' | 'text' | 'label' | 'shape' | 'unavailable', WidgetRef>>
const complicationScope: ComplicationScope = Object.freeze({
  icon: reference('$complication.icon'), text: reference('$complication.text'), label: reference('$complication.label'),
  shape: reference('$complication.shape'), unavailable: reference('$complication.unavailable'),
})
/**
 * What a page's slot takes: complications with these shapes, on one or two lines. Without `required` it may stay
 * empty.
 */
export const slotDeclaration = (accepts: ('inline' | 'text')[], options: { lines?: 1 | 2; required?: boolean } = {}) =>
  record({ accepts, ...options })
/** Shows the widget as a cover when this event happens, and fills the input with the thing it is about. */
export const presents = (event: string, input: { alias: string }) => ({ event, input: input.alias })
/** The event a cover shows for: its title, when it started, and the name of its source. */
export const event = Object.freeze({ kind: reference('$event.kind'), title: reference('$event.title'), at: reference('$event.at'), source: reference('$event.source') })
/** When the cover closes: "Back to Home in 0:42". Draws nothing on a page. */
export const countdown = (typography?: NodeOf<'countdown'>['typography']): WidgetNode => record({ type: 'countdown', ...(typography ? { typography } : {}) })
/** A button that closes the cover. Draws nothing on a page. */
export const dismissCover = (label: string, style?: WidgetNode): WidgetNode => record({ type: 'coverAction', command: 'dismiss', label, ...(style ? { style } : {}) })
/** Where a page draws a complication. `style` draws it your way. */
export const slot = (name: string, style?: (complication: ComplicationScope) => WidgetNode): WidgetNode =>
  record({ type: 'slot', slot: name, ...(style ? { style: style(complicationScope) } : {}) })
/** Shows a node only while every condition holds. The layout closes the space without it. */
export const when = (node:WidgetNode,...conditions:NonNullable<WidgetNode['when']>):WidgetNode =>
  record({...node,when:[...(node.when ?? []),...conditions]})
/**
 * A moving background for a page. `colors` are up to four hex colours, `imageColors(field)` or `colorFrom(field)`.
 * Without them it uses the key colour. Content on it draws in the dark theme.
 */
export const shader = (preset: 'meshGradient' | 'grainGradient' | 'warp' | 'dotOrbit', options: { colors?: string[] | WidgetShaderColors; speed?: number } = {}): WidgetShaderBackground =>
  ({ type: 'shader', preset, ...(options.colors ? { colors: options.colors } : {}), ...(options.speed !== undefined ? { speed: options.speed } : {}) })
/** A shader's colours, taken from a picture such as a cover. */
export const imageColors = (image: WidgetRef): WidgetShaderColors => ({ image })
/** A shader's colours, made from one colour a field holds. `map: 'weather'` makes them from a weather condition. */
export const colorFrom = (value: WidgetRef, options: { map?: 'weather' } = {}): WidgetShaderColors => ({ color: value, ...(options.map ? { map: options.map } : {}) })
/**
 * A picture, what to show without one, a description, and a ratio such as `1` or `'16:9'`. `source` is a report's
 * picture field, or one of the extension's own images: `image('<extension id>:<name>', fallback)`.
 */
export const image = (source:NodeOf<'image'>['source'],fallback:WidgetNode,label?:string,aspect?:WidgetAspect):WidgetNode =>
  record({type:'image',source,fallback,...(label ? {label} : {}),...(aspect ? {aspect} : {})})
/** Joins texts with a separator, leaving out the ones that are missing. */
export const joined = (separator: string, ...parts: WidgetExpr[]) => ({ join: separator, parts })
/** Keeps a text on one line, and slides it while it is too long. */
export const marquee = (node: WidgetNode): WidgetNode => record({ ...node, overflow: 'marquee' } as WidgetNode)
/** Drops the node whole when it doesn't fit. */
export const optional = (node: WidgetNode): WidgetNode => record({ ...node, priority: 'optional' })
/** Keeps a node as it is in the loading skeleton, such as a logo. */
export const unredacted = (node: WidgetNode): WidgetNode => record({ ...node, redact: false })

type ControlScope = Readonly<Record<'value' | 'actual' | 'target' | 'draft' | 'pending' | 'disabled' | 'error', WidgetRef>>
const scope: ControlScope = Object.freeze({
  value: reference('$control.value'), actual: reference('$control.actual'),
  target: reference('$control.target'), draft: reference('$control.draft'),
  pending: reference('$control.pending'), disabled: reference('$control.disabled'), error: reference('$control.error'),
})
type ControlOptions<T extends 'range' | 'toggle' | 'button' | 'stepper'> = Omit<NodeOf<T>, 'type' | 'value' | 'action' | 'style'> &
  { style?: (state: ControlScope) => WidgetNode }
type RangeOptions = Omit<ControlOptions<'range'>,'tapStyle'|'chip'> & {
  tapStyle?: (state: ControlScope) => WidgetNode
  /** A button placed top-trailing over the control, such as Stop. It is not part of the drag surface. */
  chip?: WidgetNode
}
/**
 * A slider. `style` draws it your way, `limits` narrows it to what the device reports, and `tap` sends another action
 * when it is tapped.
 */
export function range(value: WidgetRef, action: WidgetAction, { style, tapStyle, ...options }: RangeOptions): WidgetNode {
  return record({ type: 'range', value, action, ...options,
    ...(style ? { style: style(scope) } : {}), ...(tapStyle ? { tapStyle:tapStyle(scope) } : {}) })
}
type ButtonOptions = ControlOptions<'button'> & {
  /** The glyph of a button with a `shape`, or a reference to an icon setting. A turning glyph takes its place while the button is busy. */
  icon?: NodeOf<'icon'>['name']
  /** Draws the glyph filled, as Stop and Play are. */
  filled?: boolean
  /** What a button with a `shape` draws: a round one its icon, the others both, unless this says otherwise. */
  show?: 'icon' | 'label' | 'both'
}
/** The default content of a filled button: the host's sizes and spacing, and a turning glyph while it is busy. */
function buttonFace({ label, icon: glyph, filled, show, shape, size }: Omit<ButtonOptions, 'style'>): WidgetNode {
  const small = size === 'small', shown = show ?? (shape === 'round' ? 'icon' : 'both')
  const words = text(label, 'body', { size: small ? 12 : 13, weight: 'medium', lines: 1 })
  if (glyph === undefined || shown === 'label') return words
  const units = shown === 'icon' ? small ? 16 : 20 : small ? 14 : 16
  const pending = (equals: boolean) => ({ when: [{ field: scope.pending, equals }] })
  const glyphs = [
    record({ type: 'icon', name: glyph, size: units, transition: 'none', ...(filled ? { filled: true } : {}), ...pending(false) }),
    record({ type: 'icon', name: 'progress_activity', size: units, transition: 'none', spin: true, ...pending(true) }),
  ] as WidgetNode[]
  return stack({ axis: 'horizontal', align: 'center', gap: small ? 4 : 6 }, ...glyphs, ...(shown === 'both' ? [words] : []))
}
/**
 * Sends an action. With a `shape` it is one of Haku's buttons, with an `icon` and a label. Without one, draw it with
 * `style`.
 */
export function button(value: WidgetRef | undefined, action: WidgetAction, { style: own, icon: glyph, filled, show, ...options }: ButtonOptions): WidgetNode {
  const style = own ?? (options.shape ? () => buttonFace({ ...options, icon: glyph, filled, show }) : undefined)
  return record({ type:'button', ...(value ? {value} : {}), action, ...options, ...(style ? { style:style(scope) } : {}) })
}
/** − and + around a value. */
export function stepper(value: WidgetRef, action: WidgetAction, { style, ...options }: ControlOptions<'stepper'>): WidgetNode {
  return record({ type:'stepper', value, action, ...options, ...(style ? { style:style(scope) } : {}) })
}
/** Switches something on and off. It sends the opposite of `value` as `arg`. `plain` leaves out Haku's own look. */
export function toggle(value: WidgetRef, action: WidgetAction, { style, ...options }: ControlOptions<'toggle'>): WidgetNode {
  return record({ type: 'toggle', value, action, ...options, ...(style ? { style: style(scope) } : {}) })
}

/**
 * One of a list of strings, as segments or, with `appearance: 'chips'`, round chips. Names and icons come from
 * `reported` (the device's own), then `labels` and `icons`. `owner` reads a `listSetting` and an
 * `optionIconsSetting`.
 */
export function choice(value: WidgetRef, action: WidgetAction, options: Omit<NodeOf<'choice'>, 'type' | 'value' | 'action'>): WidgetNode {
  return record({ type: 'choice', value, action, ...options })
}

type Fields = Readonly<Record<string, WidgetRef>>
type Select = (item: Fields) => WidgetRef
/** Where a paged list draws its arrows, such as in a header. Takes no room while every row fits. */
export const pager = (options: { count?: false } = {}): WidgetNode => record({ type: 'pager', ...options })
/** What Haku knows about a row besides its fields. With `mark`, `marked` is true for the first row that matches it. */
type Row = { marked: WidgetRef }
/** The rows that don't fit: `text` is "2 more" in the household's language, `count` how many, absent when Haku can't tell, and `items` the rows. */
type Rest = { text: WidgetRef; count: WidgetRef; items: WidgetRef }
const left: Rest = { text: reference('$list.text'), count: reference('$list.remaining'), items: reference('$list.rest') }
/** Shows as many rows as fit, and "2 more" for the rest. */
export function fitList(source: WidgetRef, options: {
  limit: number
  /** What tells rows apart, such as an id. A row with buttons needs it. */
  key?: Select
  row: (item: Fields, row: Row) => WidgetNode
  /** Only rows where this is true. */
  where?: Select
  /** Marks the first row that matches, such as what starts next, and any at the same time. Read it as `row.marked`. */
  mark?: (item: Fields) => WidgetPredicate[]
  /** Rows that match come first, such as favourites. */
  pin?: (item: Fields, row: Row) => WidgetPredicate[]
  /** Only rows that match. */
  filter?: (item: Fields, row: Row) => WidgetPredicate[]
  /** When a row ends, so one that is over drops out. */
  end?: Select
  /** Puts a `heading` over each run of rows with the same value. */
  groupBy?: Select
  sortBy?: Select
  /** Draws the line for the rows that don't fit, in place of "2 more". `false` leaves it out. */
  remainder?: false | ((rest: Rest) => WidgetNode)
  /** For rows that don't fit, in place of "2 more": `scroll` moves them past, and `page` adds arrows. */
  overflow?: 'scroll' | 'page'
  /** Only rows in this many days, with today, by `sortBy` or else `groupBy`. 1 to 31, or a setting, where 0 keeps all. */
  days?: number | WidgetRef
  /** Drawn before the rows, with today's date. */
  leading?: (today:WidgetRef) => WidgetNode
  /** Drawn for today when it has no rows. */
  emptyDay?: WidgetNode
  heading?: (key: WidgetRef) => WidgetNode
  /** Drawn when there are no rows at all. */
  empty?: WidgetNode
  /** Keeps a row that stops matching `filter` this many seconds before it leaves. Needs `key`. */
  linger?: number
  /** Rows one after the other, on to a new line when they don't fit, `gap` apart. */
  flow?: 'wrap'
  gap?: number
}): WidgetNode {
  const item = new Proxy<Fields>({}, { get: (_, name) => reference(`$item.${String(name)}`) })
  const about: Row = { marked: reference('$list.marked') }
  return record({
    type: 'fitList', source, limit: options.limit, row: options.row(item, about),
    ...(options.key ? { key: options.key(item) } : {}),
    ...(options.end ? { end: options.end(item) } : {}),
    ...(options.where ? { where: options.where(item) } : {}),
    ...(options.mark ? { mark: options.mark(item) } : {}),
    ...(options.pin ? { pin: options.pin(item, about) } : {}),
    ...(options.filter ? { filter: options.filter(item, about) } : {}),
    ...(options.sortBy ? { sortBy: options.sortBy(item) } : {}),
    ...(options.remainder === false ? { remainder:false as const } : options.remainder ? { remainder:options.remainder(left) } : {}),
    ...(options.overflow ? { overflow:options.overflow } : {}),
    ...(options.days !== undefined ? { days:options.days } : {}),
    ...(options.leading ? { leading: options.leading(reference('$list.today')) } : {}),
    ...(options.emptyDay ? { emptyDay:options.emptyDay } : {}),
    ...(options.groupBy ? { groupBy: options.groupBy(item) } : {}),
    ...(options.heading ? { heading: options.heading(reference('$group.key')) } : {}),
    ...(options.empty ? { empty: options.empty } : {}),
    ...(options.linger ? { linger: options.linger } : {}), ...(options.flow ? { flow: options.flow, gap: options.gap ?? 0 } : {}),
  })
}
/** Items side by side in equal columns, as many as fit at `minWidth`. The rest are left off. */
export function columns(source: WidgetRef, options: { limit: number; minWidth: number; gap?: number; ahead?: boolean; item: (item: Fields) => WidgetNode }): WidgetNode {
  const item = new Proxy<Fields>({}, { get: (_, name) => reference(`$item.${String(name)}`) })
  return record({ type: 'columns', source, limit: options.limit, minWidth: options.minWidth,
    ...(options.gap !== undefined ? { gap: options.gap } : {}), ...(options.ahead ? { ahead: true } : {}), item: options.item(item) })
}
type TimelineNode = NodeOf<'timeline'>
/**
 * Any list whose items have a start and an end, against the hours. Haku places each item by its time and length, side by
 * side where they overlap, and draws a line at every mark and at now. The widget draws the items and the labels.
 */
export function timeline(source: WidgetRef, options: {
  start: (item: Fields) => WidgetRef
  end: (item: Fields) => WidgetRef
  /** Only items that match. */
  filter?: (item: Fields) => WidgetPredicate[]
  item: (item: Fields) => WidgetNode
  /** Draws an item whose block is lower than `tall`. */
  brief?: (item: Fields) => WidgetNode
  /** Draws the label of a mark, from its time. */
  mark?: (time: WidgetRef) => WidgetNode
  /** The label beside the line for now. */
  now?: WidgetNode
} & Pick<TimelineNode, 'tall' | 'least' | 'hours' | 'around' | 'every'>): WidgetNode {
  const item = new Proxy<Fields>({}, { get: (_, name) => reference(`$item.${String(name)}`) })
  const { start, end, filter, item: draw, brief, mark, ...rest } = options
  return record({ type: 'timeline', source, ...rest, start: start(item), end: end(item), item: draw(item), ...(filter ? { filter: filter(item) } : {}),
    ...(brief ? { brief: brief(item) } : {}), ...(mark ? { mark: mark(reference('$list.time')) } : {}) })
}
type ListSummary = { count: WidgetRef; total: WidgetRef; mean: WidgetRef }
/**
 * The first `limit` items of a list, down a column or across a row. `item` draws one, and also gets the lowest and
 * highest of `scale`, the `count` that match, and the `total` and `mean` of `sum`.
 */
export function repeatList(source: WidgetRef, options: { limit: number; axis?: 'vertical' | 'horizontal'; gap?: number; justify?: 'start' | 'end' | 'between'
  fill?: boolean; fit?: boolean; separator?: WidgetNode; ahead?: boolean; scale?: { low: string; high: string }; empty?: WidgetNode
  sort?: { by: string; order: 'ascending' | 'descending' | WidgetRef }; distinct?: string; filter?: (item: Fields) => WidgetPredicate[]; remainder?: (rest: Rest) => WidgetNode; count?: (item: Fields) => WidgetPredicate[]; sum?: string; columns?: number
  leading?: WidgetNode | ((list: ListSummary) => WidgetNode)
  item: (item: Fields, list: { low: WidgetRef; high: WidgetRef; today: WidgetRef } & ListSummary) => WidgetNode }): WidgetNode {
  const item = new Proxy<Fields>({}, { get: (_, name) => reference(`$item.${String(name)}`) })
  const { item: draw, count, leading, filter, remainder, ...rest } = options
  const list = { low: reference('$list.low'), high: reference('$list.high'), today: reference('$list.today'),
    count: reference('$list.count'), total: reference('$list.total'), mean: reference('$list.mean') }
  return record({ type: 'repeat', source, ...rest, ...(count ? { count: count(item) } : {}),
    ...(filter ? { filter: filter(item) } : {}), ...(remainder ? { remainder: remainder(left) } : {}),
    ...(leading ? { leading: typeof leading === 'function' ? leading(list) : leading } : {}), item: draw(item, list) })
}
/** A bar from one value to another on a track, such as a day's low to its high. */
export const span = (from: WidgetRef, to: WidgetRef, min: WidgetRef, max: WidgetRef): WidgetNode => record({ type: 'span', from, to, min, max })
/** Paints the tile in the colour of a weather condition. */
export const weatherTint = (layout: WidgetNode | Variant, condition: WidgetRef): Variant =>
  record({ ...('root' in layout ? layout : { root: layout }), tint: { map: 'weather' as const, value: condition } })
export * from './layout.ts'
export * from './scene.ts'
export * from './chart.ts'
export * from './gauge.ts'
export * from './calendar.ts'
export * from './complication.ts'

// The More drawer. The widget says what each row is; the host draws, lays out and animates it.
type RowOptions = { policy?: WidgetPolicy; when?: WidgetPredicate[] }
/** What the More button opens. The title is the device's name unless you give one. */
export const drawer = (sections: WidgetDrawer['sections'], title?: WidgetExpr): WidgetDrawer =>
  record({ ...(title !== undefined ? { title } : {}), sections })
/** Rows of the drawer, with or without a heading. */
export const section = (label: string | undefined, ...rows: WidgetDrawerRow[]): WidgetDrawer['sections'][number] =>
  record({ ...(label !== undefined ? { label } : {}), rows })
/** One of a list of strings. More than five open as a list. */
export const choiceRow = (label: string, value: WidgetRef, action: WidgetAction, options: RowOptions & {
  arg: string; options: WidgetRef; labels?: WidgetDrawerChoice['labels']; icons?: WidgetDrawerChoice['icons']; reported?: WidgetDrawerChoice['reported']
  owner?: WidgetDrawerChoice['owner']; exclude?: WidgetDrawerChoice['exclude']
}): WidgetDrawerChoice => record({ kind: 'choice' as const, label, value, action, ...options })
/** Two choices side by side. */
export const pairRow = (first: WidgetDrawerChoice, second: WidgetDrawerChoice, when?: WidgetPredicate[]): WidgetDrawerRow =>
  record({ kind: 'pair' as const, rows: [first, second] as [WidgetDrawerChoice, WidgetDrawerChoice], ...(when ? { when } : {}) })
/** A switch with an icon. */
export const toggleRow = (label: string, value: WidgetRef, action: WidgetAction, options: RowOptions & { arg: string; icon?: Extract<WidgetDrawerRow,{kind:'toggle'}>['icon'] }): WidgetDrawerRow =>
  record({ kind: 'toggle' as const, label, value, action, ...options })
/** − and + around a value. */
export const stepperRow = (label: string, value: WidgetRef, action: WidgetAction, options: RowOptions & {
  arg: string; domain: Extract<WidgetDrawerRow,{kind:'stepper'}>['domain']; unit?: string
}): WidgetDrawerRow => record({ kind: 'stepper' as const, label, value, action, ...options })
/** A slider. `gradient: 'warmth'` paints it warm to cool, for a colour temperature in kelvin. */
export const levelRow = (label: string, value: WidgetRef, action: WidgetAction, options: RowOptions & {
  arg: string; min: number; max: number; step?: number; limits?: { min?: WidgetRef; max?: WidgetRef; step?: WidgetRef }; unit?: string; gradient?: 'warmth'
}): WidgetDrawerRow => record({ kind: 'level' as const, label, value, action, ...options, step: options.step ?? 1 })
/** A switch for each item of a list, such as the lamps in a group. */
export function togglesRow(label: string, items: WidgetRef, action: WidgetAction, options: RowOptions & {
  arg: string; itemLabel: (item: Fields) => WidgetRef; value: (item: Fields) => WidgetRef; args?: (item: Fields) => Record<string, WidgetRef | WidgetScalar>
}): WidgetDrawerRow {
  const item = new Proxy<Fields>({}, { get: (_, name) => reference(`$item.${String(name)}`) })
  const { itemLabel, value, args, ...rest } = options
  return record({ kind: 'toggles' as const, label, items, action, ...rest, itemLabel: itemLabel(item), value: value(item), ...(args ? { args: args(item) } : {}) })
}

/** A condition: `field` is one of the words in a text, usually one the Owner typed, such as bus services "858, 85". */
export const among = (field: WidgetRef, words: WidgetRef, options: { not?: true } = {}): WidgetPredicate => ({ field, among: words, ...(options.not ? { not: true } : {}) })
