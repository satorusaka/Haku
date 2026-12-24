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
  'calendar.events.v1': { fields: 'events' | 'calendars'; actions: never }
  'calendar.range.v1': { fields: 'events' | 'calendars' | 'range' | 'coverage' | 'truncated' | 'zone'; actions: never }
}
type Names<C extends string, K extends 'fields' | 'actions'> = C extends keyof Standard ? Standard[C][K] : string
const reference = <T extends string>(ref: T) => record({ ref })
/**
 * An input of `capability`. `optional`: the widget works unbound, so Studio doesn't ask for a resource. Pass
 * `{ optional, multiple: { max } }` to let the Owner bind several resources (HAK-481). Calendar ranges combine them into
 * one report; any other capability reads them as a list, `entries`, one entry per resource in the Owner's order: the
 * capability's fields plus `entry` (`key`, `name`, `icon`, `color`, `index`, `availability`). Repeat over `entries`
 * (`repeatList(lights.entries, { item: light => toggle(light.isOn, lights.action('setPower'), ...) })`); a control in
 * the repeated cell acts on that cell's resource (HAK-482).
 */
export function input<const Alias extends string, const C extends string>(alias: Alias, capability: C,
  options: boolean | { optional?: boolean; multiple?: WidgetMultipleInput } = false) {
  const { optional = false, multiple } = typeof options === 'boolean' ? { optional: options } : options
  return {
    alias, capability, optional, ...(multiple ? { multiple: record({ ...multiple }) } : {}),
    /** A list input's entries, one per bound resource (HAK-481). */
    entries: reference(`${alias}.entries` as const),
    field: <K extends Names<C, 'fields'>>(name: K) => reference(`${alias}.${name}` as const),
    action: (name: Names<C, 'actions'>) => record({ input: alias, name }),
  }
}

/**
 * A display environment binding: `zoom` (a number, 75–150) or `dark` (true while the display shows its dark theme).
 * `dark` works in `when` conditions and in scene `select()`, so a mark can change strength between themes.
 */
export const environment = (key:'zoom'|'dark'):WidgetRef => reference(`$env.${key}`)

/**
 * Read-only freshness from the host (doc 27): `stale`, `unavailable` (booleans) and `asOf` (an instant, absent when
 * unknown). Without an input it covers the widget's required inputs; with one, just that input. Use it in `when` or text
 * if the widget wants to say more than the host's fade, for example `status('asOf')` formatted as a time.
 */
/** `message` and `tone` are the tile's last failed command in the host's words ("No reply"), never an input's. */
export const status = (key:'stale'|'unavailable'|'loading'|'asOf'|'message'|'tone', input?:string):WidgetRef =>
  reference(input === undefined ? `$status.${key}` : `$status.inputs.${input}.${key}`)

/**
 * Text the Owner types. `multiline` gives a text box that takes line breaks, for a note's body; `maxLength` caps it in
 * characters, 1–4096 (default 512, as v2).
 */
export const textSetting = (label: string, initial: string, options: { multiline?: true; maxLength?: number } = {}) => record({ kind: 'text' as const, label, default: initial, ...options })
/**
 * The widget's own clock (ADR-040): `auto` follows the household's Time format, `h23` and `h12` set a 24-hour or 12-hour
 * clock for this widget. The host applies it to `$clock`, `$sun` and time values, so a face needs no other change. Studio
 * shows Household, 24-hour and 12-hour. At most one per package.
 */
export const hourCycleSetting = (label = 'Clock', initial: 'auto' | 'h23' | 'h12' = 'auto') => record({ kind: 'hourCycle' as const, label, default: initial })
export const numberSetting = (label: string, initial: number, min: number, max: number, step = 1) =>
  record({ kind: 'number' as const, label, default: initial, min, max, step })
export const toggleSetting = (label: string, initial: boolean) => record({ kind: 'toggle' as const, label, default: initial })
/** Any Material Symbols Rounded name the Owner picks (HAK-305). Draw it with `icon(setting(settings, key))`. */
export const iconSetting = (label: string, initial: Extract<NodeOf<'icon'>['name'], string>) => record({ kind: 'icon' as const, label, default: initial })
/**
 * The widget's colour (P-HAK-18): `key` follows the household's key colour, or a categorical colour such as `teal`. The
 * host paints the widget's accent with it, so every `accent` paint, chart, pill and accent text follows; no layout reads
 * it. Studio offers Household and the eight colours. At most one per package.
 */
export const colorSetting = (label = 'Colour', initial: WidgetColorSetting = 'key') => record({ kind: 'color' as const, label, default: initial })
/**
 * The options the Owner shows, in their order (HAK-352), for a choice's `owner.order`: Studio draws Shown and Hidden lists
 * to drag between. `options` is an input's list of strings, such as `control.field('modes')`, or fixed options, which
 * `offeredBy` (an input's list) narrows to what the device offers. `initial` defaults to null for a list from an input:
 * follow the device's options and order until the Owner changes them; `initial: []` starts with none, for favourites
 * the Owner picks (HAK-388). Fixed options need an `initial` list. `cards` names Studio's two cards, such as
 * `['Favourites', 'Other services']`. Read the list with `among` to pick out or pin its items, in its order.
 */
export function listSetting(label: string, options: WidgetRef | readonly WidgetSettingOption[], { max, initial = null, offeredBy, cards }:
  { max: number; initial?: readonly string[] | null; offeredBy?: WidgetRef; cards?: readonly [shown: string, hidden: string] }) {
  return record({ kind: 'list' as const, label, default: initial === null ? null : [...initial], max,
    options: Array.isArray(options) ? options.map(option => ({ ...option })) : options as WidgetRef, ...(offeredBy ? { offeredBy } : {}),
    ...(cards ? { names: { shown: cards[0], hidden: cards[1] } } : {}) })
}
/**
 * An icon the Owner picks for each option of an input's list of strings (HAK-352), for a choice's `owner.icons`: Studio
 * draws an icon picker per option the device reports, showing the icon the widget draws by default.
 */
export const optionIconsSetting = (label: string, options: WidgetRef, initial: Record<string, Extract<NodeOf<'icon'>['name'], string>> = {}) =>
  record({ kind: 'optionIcons' as const, label, default: { ...initial }, options })
/**
 * Photos the Owner chooses from a connection, such as Immich (HAK-548). Studio shows the choices of a Photos background:
 * the source, collections or single photos, how often they change and in which order. The host plays them; draw the one to
 * show with `artwork(root, { image: photo('image'), fill: 'image' })`. At most one per package.
 */
export const photosSetting = (label = 'Photos') => record({ kind: 'photos' as const, label, default: null })
/**
 * The photo the widget's photos setting shows now: its picture, and its date in the household's words, place and album
 * where the source knows them. All of them are absent until there is a photo.
 */
export const photo = (field: 'image' | 'date' | 'place' | 'album'): WidgetRef => reference(`$photo.${field}`)
/**
 * The photo a page's Photos background shows now, for a caption over it: a field, or the whole photo to ask
 * whether there is one. Absent with any other background.
 */
export const backgroundPhoto = (field?: 'date' | 'place' | 'album'): WidgetRef => reference(field ? `$background.photo.${field}` : '$background.photo')
/**
 * Lets an Owner turn the tile surface off (doc 31 §3). Off: no fill, rim, blur, shadow or capsule clip; the content keeps
 * its inset and its text follows the page behind it. Read `surface('bare')` to adjust the face. At most one per package.
 */
export const backgroundSetting = (label = 'Background', initial = true) => record({ kind: 'background' as const, label, default: initial })
/** Read-only tile surface state (doc 31 §3): `bare` is true while the Owner has the background off. */
export const surface = (key: 'bare'): WidgetRef => reference(`$surface.${key}`)
/**
 * The tone of what the widget is drawn on (doc 35): `light` or `dark`. On a page that shows the wallpaper it is the
 * wallpaper's tone; text already takes the matching theme, so read it only to pick your own paints.
 */
export const backgroundTone = (): WidgetRef => reference('$background.tone')
export function setting<S extends WidgetManifest['settings']>(_settings: S, key: keyof S & string) {
  return reference(`$settings.${key}`)
}

type Variant = Omit<WidgetLayout, 'footprint' | 'orientation' | 'size'>
/**
 * Declares a capsule tile for one layout: `'4x1': capsule(root)`. Only one-row or one-column footprints can be capsules,
 * and 1x1 is a circle. The renderer never infers the shape from the root, so a layout without this is a standard tile.
 */
export const capsule = (root: WidgetNode, options: Omit<Variant, 'root' | 'shape'> = {}): Variant =>
  record({ ...options, shape: 'capsule' as const, root })
/**
 * v2's lit tile for one layout (HAK-291): `lit(root, { when })`, or `lit(capsule(root), { when, mixed, tint })`. While
 * `when` holds the host lights the tile in the key colour (or the warmth of `tint`, in kelvin); while `mixed` holds, half lit.
 */
export const lit = (layout: WidgetNode | Variant, options: NonNullable<WidgetLayout['lit']>): Variant =>
  record({ ...('root' in layout ? layout : { root: layout }), lit: options })
/** v2's attention tone for one layout (HAK-310): `attention(root, [{ field, equals: 'open' }])` washes the tile amber while it holds. */
export const attention = (layout: WidgetNode | Variant, when: WidgetPredicate[]): Variant =>
  record({ ...('root' in layout ? layout : { root: layout }), attention: when })
/**
 * v2's artwork surface for one layout (HAK-312): `artwork(root, { image, when })` paints the tile from the image's colour
 * (a slate until it is known); `fill: 'image'` draws the image itself under an edge scrim, or with `scrim`, conditions for
 * a shade along the bottom only, behind a caption. `tap: 'next'`, for `photo('image')`, shows the next photo on a tap.
 */
export const artwork = (layout: WidgetNode | Variant, options: NonNullable<WidgetLayout['artwork']>): Variant =>
  record({ ...('root' in layout ? layout : { root: layout }), artwork: options })
type PageSize = 'compact' | 'regular' | 'expanded'
type Orientation = 'landscape' | 'portrait'
/**
 * A tile footprint such as `4x2`, a range of sizes such as `4x2..6x3` (doc 36), or a Full Page layout: `page`, optionally split by size class and orientation, such as
 * `page/compact`, `page/landscape` or `page/compact/landscape` (doc 32). Every page needs a compact layout or one without
 * a size; a class without its own layout takes the one without a size, then the next smaller class.
 */
type Footprint = `${number}x${number}` | `${number}x${number}..${number}x${number}` | 'page' | `page/${Orientation}` | `page/${PageSize}` | `page/${PageSize}/${Orientation}`
export function widget(
  key: string, release: string, title: string,
  inputs: readonly (Pick<ReturnType<typeof input>, 'alias' | 'capability' | 'optional'> & { multiple?: WidgetMultipleInput; history?: WidgetManifest['inputs'][string]['history']
    historyByFootprint?: WidgetManifest['inputs'][string]['historyByFootprint']; range?: WidgetManifest['inputs'][string]['range'] })[],
  layouts: Partial<Record<Footprint, WidgetNode | Variant>>,
  settings: WidgetManifest['settings'] = {}, palette?: WidgetManifest['palette'],
  /** The More drawer, shared by every layout (see `drawer()`). */
  drawer?: WidgetDrawer,
  /** Complication slots for the page layouts (doc 29). Place each with `slot()`. */
  slots?: WidgetManifest['slots'],
  /** Event kinds this Full Page widget presents as a cover, with the input each fills (doc 29). See `presents()`. */
  presents?: WidgetManifest['presents'],
): WidgetManifest {
  const declarations = Object.fromEntries(inputs.map(({ alias, capability, optional, multiple, history, historyByFootprint, range }) =>
    [alias, { capability, ...(optional ? { optional } : {}), ...(multiple ? { multiple } : {}), ...(history ? { history } : {}),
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
 * Give a widget its preview (doc 30): made-up sample reports for its inputs, setting values, and optionally the moment it
 * shows (`at` local time in `zone`, default 2026-12-12T10:09:30 in UTC) and per-footprint samples. The catalog, gallery
 * and `cli.ts preview` draw the widget from it, and the host redacts it into the loading skeleton. Never put the
 * household's real data here. Without a preview the host generates one from the report schema, with a warning.
 */
export const preview = (manifest: WidgetManifest, sample: WidgetPreviewDeclaration): WidgetManifest => record({ ...manifest, preview: sample })

/**
 * Give a widget presets (HAK-491): ready-made uses that Studio's Add widget panel lists as entries of their own, such as
 * Batteries for a bar chart. Each sets setting values over the declared defaults, may hint at the resources that suit it
 * (`suggest`: device classes, units or name words; the resource picker lists matches first) and may give its card its own
 * sample (`preview`). Any resource with the input's capability can still be bound. Call it on the finished widget,
 * after `preview()`: `presets(preview(base, sample), [{ key: 'batteries', title: 'Batteries', settings: { icon: 'battery_full' } }])`.
 */
export const presets = (manifest: WidgetManifest, list: readonly WidgetPreset[]): WidgetManifest =>
  record({ ...manifest, presets: [...(manifest.presets ?? []), ...list] })

type NodeOf<T extends WidgetNode['type']> = Extract<WidgetNode, { type: T }>
/** The More button: the host draws its glyph and opens the widget's drawer with it. Holding the tile opens it too. */
export const more = (options:{outset?:boolean} = {}):WidgetNode => record({type:'more',...options})
export const rule = (axis:'horizontal'|'vertical'='horizontal'):WidgetNode => record({type:'rule',axis})
/** A round chip behind its content. With `lit`, v2's icon switch chip: faint while false, lit in the key while true. */
/** A round chip. `lit` lights it; `ring` (a 0–100 ref, or null for a turning arc) draws v2's progress ring around it. */
export const disc = (content:WidgetNode, lit?:WidgetExpr, ring?:WidgetRef):WidgetNode =>
  record({type:'disc',content,...(lit === undefined ? {} : {lit}),...(ring === undefined ? {} : {ring})})
/** A track position; `times` shows elapsed and −remaining, `seek` scrubs it (HAK-312). */
export const progress = (value:WidgetRef,total:WidgetRef,options:Pick<NodeOf<'progress'>,'at'|'running'|'times'|'seek'> = {}):WidgetNode =>
  record({type:'progress',value,total,...options})
export const row = (...children: WidgetNode[]): WidgetNode => record({ type: 'row', children })
export const column = (...children: WidgetNode[]): WidgetNode => record({ type: 'column', children })
export const icon = (name: NodeOf<'icon'>['name'], label?: string, size?: number, filled?: WidgetExpr): WidgetNode =>
  record({ type: 'icon', name, ...(label ? { label } : {}), ...(size !== undefined ? { size } : {}), ...(filled !== undefined ? { filled } : {}) })
/** The host's glyph for a weather.forecast.v1 condition field, for `icon(weatherCondition(...))` (HAK-296). */
export const weatherCondition = (condition: WidgetRef): NodeOf<'icon'>['name'] => ({ ref: condition.ref, map: 'weather' })
export const text = (text: NodeOf<'text'>['text'], role: NodeOf<'text'>['role'] = 'body', typography?: NodeOf<'text'>['typography']): WidgetNode =>
  record({ type: 'text', text, role, ...(typography ? { typography } : {}) })
export const label = (expr: WidgetExpr) => text(expr, 'label')
/** Sets a text's emphasis level. Tertiary sits below secondary, for quiet notes such as "No more events". */
export const level = (node: WidgetNode, level: NonNullable<NodeOf<'text'>['level']>): WidgetNode => {
  if (node.type !== 'text' && node.type !== 'icon') throw new TypeError('level() applies to text and icon nodes')
  return record({ ...node, level })
}
/**
 * Paints a text or value in a colour instead of its level's ink: `'accent'` is the key colour at full strength,
 * `'accentSecondary'` the key in a secondary tone (a month beside its weekday), any other name a palette colour of the
 * package.
 */
export const paint = (node: WidgetNode, name: 'accent' | 'accentSecondary' | (string & {})): WidgetNode => {
  if (node.type !== 'text' && node.type !== 'value' && node.type !== 'icon') throw new TypeError('paint() applies to text, value and icon nodes')
  return record({ ...node, paint: name })
}
/** Mono 11 uppercase, secondary: a tile heading such as "INDOOR · 24 H". */
export const caption = (expr: WidgetExpr) => text(expr, 'caption')
export const value = (value: WidgetExpr, options: Omit<NodeOf<'value'>, 'type' | 'value'> = {}): WidgetNode =>
  record({ type: 'value', value, ...options })
/** A categorical bar: a slot 0–7, or a calendar's colour, `strip(item.color)` (HAK-371). `{tinted: 'keep'}` as `tone`'s (HAK-439). */
export const strip = (index: WidgetExpr, options: { tinted?: 'keep' } = {}): WidgetNode =>
  record({ type: 'strip', index, ...(options.tinted === 'keep' ? { tinted: 'keep' as const } : {}) })
/**
 * Make a value, icon or text change instantly instead of using the host's motion. Use it for content that changes every
 * second, such as a running timer, where a roll or crossfade would never settle.
 */
export function snap(node: WidgetNode): WidgetNode {
  if (node.type !== 'value' && node.type !== 'icon' && node.type !== 'text') throw new TypeError('snap() applies to value, icon or text nodes.')
  return record({ ...node, transition: 'none' }) as WidgetNode
}
/** Read-only resolved complication inside a slot style (doc 29). `text` is already the short form while unavailable. */
export type ComplicationScope = Readonly<Record<'icon' | 'text' | 'label' | 'shape' | 'unavailable', WidgetRef>>
const complicationScope: ComplicationScope = Object.freeze({
  icon: reference('$complication.icon'), text: reference('$complication.text'), label: reference('$complication.label'),
  shape: reference('$complication.shape'), unavailable: reference('$complication.unavailable'),
})
/** Declare a slot's shapes: `slotDeclaration(['inline'], { lines: 1 })`. Slots filter by shape only. */
export const slotDeclaration = (accepts: ('inline' | 'text')[], options: { lines?: 1 | 2; required?: boolean } = {}) =>
  record({ accepts, ...options })
/**
 * Place a complication slot on a page layout. `style` draws the resolved complication in the face's own type and colour;
 * without it the host draws icon and text. An empty optional slot is absent, so the layout collapses it.
 */
/** Present a host event kind as a cover, filling `input` with the event's resource (doc 29, HAK-263). */
export const presents = (event: string, input: { alias: string }) => ({ event, input: input.alias })
/** The event a cover shows for: its kind, title, start instant and the resource's name. Covers only. */
export const event = Object.freeze({ kind: reference('$event.kind'), title: reference('$event.title'), at: reference('$event.at'), source: reference('$event.source') })
/** Host-owned: "Back to Home in 0:42" on a cover. Draws nothing on a page. */
export const countdown = (typography?: NodeOf<'countdown'>['typography']): WidgetNode => record({ type: 'countdown', ...(typography ? { typography } : {}) })
/** Host-owned: a labelled Dismiss the cover places and styles. Draws nothing on a page. */
export const dismissCover = (label: string, style?: WidgetNode): WidgetNode => record({ type: 'coverAction', command: 'dismiss', label, ...(style ? { style } : {}) })
export const slot = (name: string, style?: (complication: ComplicationScope) => WidgetNode): WidgetNode =>
  record({ type: 'slot', slot: name, ...(style ? { style: style(complicationScope) } : {}) })
export const when = (node:WidgetNode,...conditions:NonNullable<WidgetNode['when']>):WidgetNode =>
  record({...node,when:[...(node.when ?? []),...conditions]})
/**
 * Doc 35 (HAK-382): a shader as the `background` of a page layout, drawn by the host in place of the wallpaper.
 * `colors` are up to four hex colours, `imageColors(ref)` or `colorFrom(ref, { map })`; without them the key colour's ramp. The page's content
 * draws in the dark theme on it.
 */
export const shader = (preset: 'meshGradient' | 'grainGradient' | 'warp' | 'dotOrbit', options: { colors?: string[] | WidgetShaderColors; speed?: number } = {}): WidgetShaderBackground =>
  ({ type: 'shader', preset, ...(options.colors ? { colors: options.colors } : {}), ...(options.speed !== undefined ? { speed: options.speed } : {}) })
/** A shader's colours sampled from an image, tuned for white text, cross-fading when it changes (HAK-382). */
/** A shader's colours sampled from an image, such as a song's cover art (HAK-461). */
export const imageColors = (image: WidgetRef): WidgetShaderColors => ({ image })
/**
 * A shader's colours from one value (HAK-461): the colour it holds, or with `map` the host's colour for it, such as a
 * weather condition's. The host ramps it into shades, tuned so white text reads.
 */
export const colorFrom = (value: WidgetRef, options: { map?: 'weather' } = {}): WidgetShaderColors => ({ color: value, ...(options.map ? { map: options.map } : {}) })
/** An image; `aspect` (a number such as `1` or `16 / 9`, or `"16:9"`) keeps it at that ratio, as large as its box allows. */
export const image = (source:WidgetRef,fallback:WidgetNode,label?:string,aspect?:WidgetAspect):WidgetNode =>
  record({type:'image',source,fallback,...(label ? {label} : {}),...(aspect ? {aspect} : {})})
/** Parts of one text joined by a separator; missing and empty parts drop out (HAK-312). */
export const joined = (separator: string, ...parts: WidgetExpr[]) => ({ join: separator, parts })
/** One line that slides while it is too long for its box, as v2's media titles (HAK-312). */
export const marquee = (node: WidgetNode): WidgetNode => record({ ...node, overflow: 'marquee' } as WidgetNode)
export const optional = (node: WidgetNode): WidgetNode => record({ ...node, priority: 'optional' })
/** Keep a node as drawn in the host's loading skeleton (doc 30), such as a brand mark that reads an input. */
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
/** The default content of a filled button (HAK-602): the host's sizes and spacing, and a turning glyph while it is busy. */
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
/** With a `shape`, one of Haku's default buttons: give it a `look`, an `icon` and a label, or a `style` to draw its content yourself. */
export function button(value: WidgetRef | undefined, action: WidgetAction, { style: own, icon: glyph, filled, show, ...options }: ButtonOptions): WidgetNode {
  const style = own ?? (options.shape ? () => buttonFace({ ...options, icon: glyph, filled, show }) : undefined)
  return record({ type:'button', ...(value ? {value} : {}), action, ...options, ...(style ? { style:style(scope) } : {}) })
}
export function stepper(value: WidgetRef, action: WidgetAction, { style, ...options }: ControlOptions<'stepper'>): WidgetNode {
  return record({ type:'stepper', value, action, ...options, ...(style ? { style:style(scope) } : {}) })
}
export function toggle(value: WidgetRef, action: WidgetAction, { style, ...options }: ControlOptions<'toggle'>): WidgetNode {
  return record({ type: 'toggle', value, action, ...options, ...(style ? { style: style(scope) } : {}) })
}

/**
 * One option from a list of strings (HAK-294): flush segments with the current one lit, the first `limit` options in
 * list order. Labels and icons come from `reported` (the device's names, maps keyed by option), then `labels`/`icons`.
 * `show` is 'label' (default), 'icon', 'both', or a choice setting holding one of them. `owner` reads what the Owner
 * picked in Studio (HAK-352): `order`, a `listSetting` (shown options, in order), and `icons`, an `optionIconsSetting`,
 * which comes first. `exclude` leaves options out. `appearance: 'chips'` draws v2's round mode chips instead of segments.
 */
export function choice(value: WidgetRef, action: WidgetAction, options: Omit<NodeOf<'choice'>, 'type' | 'value' | 'action'>): WidgetNode {
  return record({ type: 'choice', value, action, ...options })
}

type Fields = Readonly<Record<string, WidgetRef>>
type Select = (item: Fields) => WidgetRef
/**
 * The arrows and "1–4 of 6" of the layout's paged list, placed where you want them, such as in a header, in place of the
 * line under its rows (HAK-616). It takes no room while every row fits on one page.
 */
export const pager = (options: { count?: false } = {}): WidgetNode => record({ type: 'pager', ...options })
export function fitList(source: WidgetRef, options: {
  limit: number
  /** The field that tells rows apart, such as an id. A row with buttons needs one, so their state follows the row (HAK-616). */
  key?: Select
  row: (item: Fields) => WidgetNode
  where?: Select
  /** Rows matching these conditions come first, each part in its order, such as favourite services (HAK-346). */
  pin?: (item: Fields) => WidgetPredicate[]
  /** Only rows matching these conditions, such as only favourite services (HAK-346). */
  filter?: (item: Fields) => WidgetPredicate[]
  end?: Select
  groupBy?: Select
  sortBy?: Select
  remainderBy?: Select
  /** `keep`: the "N more" marks keep their `remainderBy` paints in tinted appearance, as `tone(…, {tinted: 'keep'})` (HAK-439). */
  remainderTinted?: 'keep'
  remainderNoun?: NodeOf<'fitList'>['remainderNoun']
  /** `false` leaves out the "N more" line, for a face too small to spare it. */
  remainder?: false
  /**
   * `scroll` loops rows that don't fit, as the marquee does, in place of the "N more" line (HAK-347). `page` shows whole
   * rows a page at a time, with arrows when they don't all fit (HAK-616).
   */
  overflow?: 'scroll' | 'page'
  /**
   * Only rows whose day (of `sortBy`, else `groupBy`) falls in the next `days` days, today first; a row under way counts
   * as today's. 1–31, or a setting such as a Days choice, where 0 keeps every day (HAK-354).
   */
  days?: number | WidgetRef
  leading?: (today:WidgetRef) => WidgetNode
  emptyDay?: WidgetNode
  heading?: (key: WidgetRef) => WidgetNode
  empty?: WidgetNode
}): WidgetNode {
  const item = new Proxy<Fields>({}, { get: (_, name) => reference(`$item.${String(name)}`) })
  return record({
    type: 'fitList', source, limit: options.limit, row: options.row(item),
    ...(options.key ? { key: options.key(item) } : {}),
    ...(options.end ? { end: options.end(item) } : {}),
    ...(options.where ? { where: options.where(item) } : {}),
    ...(options.pin ? { pin: options.pin(item) } : {}),
    ...(options.filter ? { filter: options.filter(item) } : {}),
    ...(options.sortBy ? { sortBy: options.sortBy(item) } : {}),
    ...(options.remainderNoun ? { remainderNoun:options.remainderNoun } : {}),
    ...(options.remainder === false ? { remainder:false as const } : {}),
    ...(options.overflow ? { overflow:options.overflow } : {}),
    ...(options.days !== undefined ? { days:options.days } : {}),
    ...(options.remainderBy ? { remainderBy: options.remainderBy(item) } : {}),
    ...(options.remainderTinted === 'keep' ? { remainderTinted: 'keep' as const } : {}),
    ...(options.leading ? { leading: options.leading(reference('$list.today')) } : {}),
    ...(options.emptyDay ? { emptyDay:options.emptyDay } : {}),
    ...(options.groupBy ? { groupBy: options.groupBy(item) } : {}),
    ...(options.heading ? { heading: options.heading(reference('$group.key')) } : {}),
    ...(options.empty ? { empty: options.empty } : {}),
  })
}
/** Items side by side in equal columns, as many as fit at minWidth up to limit (HAK-296). */
export function columns(source: WidgetRef, options: { limit: number; minWidth: number; gap?: number; ahead?: boolean; item: (item: Fields) => WidgetNode }): WidgetNode {
  const item = new Proxy<Fields>({}, { get: (_, name) => reference(`$item.${String(name)}`) })
  return record({ type: 'columns', source, limit: options.limit, minWidth: options.minWidth,
    ...(options.gap !== undefined ? { gap: options.gap } : {}), ...(options.ahead ? { ahead: true } : {}), item: options.item(item) })
}
/**
 * The first `limit` items of a list, as v2's Repeat (HAK-313): down a column, or across a row with `justify: 'between'`
 * spreading them edge to edge. `ahead` keeps only the days after today; `scale` names the items' low and high fields, and
 * `list.low` and `list.high` are the lowest low and highest high of the items shown, for a `span` bar.
 */
type ListSummary = { count: WidgetRef; total: WidgetRef; mean: WidgetRef }
/**
 * The first `limit` items of a list down a column, or across a row (HAK-313). `fill` takes the parent's room and gives
 * each item an equal share of it; `separator` (such as `rule()`) sits between items only, never before the first or after
 * the last; `fit` shows as many whole items as fit the room, up to `limit`, like SwiftUI's ViewThatFits (HAK-454).
 * `sort` orders the items by a numeric field before the limit, in a fixed order or the order a choice setting names
 * (`'ascending'`, `'descending'`, any other value keeps the list's order); `count` makes `$list.count` (the `count` the
 * item and `leading` callbacks get) the number of items that match its conditions, such as "1 low"; `sum` names a
 * numeric field whose `total` and `mean` over the list they read, such as "avg 24.4°" (HAK-490). Counts and sums cover the
 * whole list, not only the first `limit`. `columns` lays a vertical list out in equal columns, row by row.
 */
export function repeatList(source: WidgetRef, options: { limit: number; axis?: 'vertical' | 'horizontal'; gap?: number; justify?: 'start' | 'end' | 'between'
  fill?: boolean; fit?: boolean; separator?: WidgetNode; ahead?: boolean; scale?: { low: string; high: string }; empty?: WidgetNode
  sort?: { by: string; order: 'ascending' | 'descending' | WidgetRef }; count?: (item: Fields) => WidgetPredicate[]; sum?: string; columns?: number
  leading?: WidgetNode | ((list: ListSummary) => WidgetNode)
  item: (item: Fields, list: { low: WidgetRef; high: WidgetRef; today: WidgetRef } & ListSummary) => WidgetNode }): WidgetNode {
  const item = new Proxy<Fields>({}, { get: (_, name) => reference(`$item.${String(name)}`) })
  const { item: draw, count, leading, ...rest } = options
  const list = { low: reference('$list.low'), high: reference('$list.high'), today: reference('$list.today'),
    count: reference('$list.count'), total: reference('$list.total'), mean: reference('$list.mean') }
  return record({ type: 'repeat', source, ...rest, ...(count ? { count: count(item) } : {}),
    ...(leading ? { leading: typeof leading === 'function' ? leading(list) : leading } : {}), item: draw(item, list) })
}
/** A bar from `from` to `to` on a track from `min` to `max`, as v2's forecast bars (HAK-313). */
export const span = (from: WidgetRef, to: WidgetRef, min: WidgetRef, max: WidgetRef): WidgetNode => record({ type: 'span', from, to, min, max })
/** v2's condition tint for one layout (HAK-313): the tile takes the host's colour for the weather condition, a slate without one. */
export const weatherTint = (layout: WidgetNode | Variant, condition: WidgetRef): Variant =>
  record({ ...('root' in layout ? layout : { root: layout }), tint: { map: 'weather' as const, value: condition } })
export * from './layout.ts'
export * from './scene.ts'
export * from './chart.ts'
export * from './gauge.ts'
export * from './calendar.ts'
export * from './complication.ts'

// The More drawer (ADR-039). The widget says what each row is; the host draws, lays out and animates it.
type RowOptions = { policy?: WidgetPolicy; when?: WidgetPredicate[] }
/** The drawer: sections of rows. `title` defaults to the bound device's name, else the widget's title. */
export const drawer = (sections: WidgetDrawer['sections'], title?: WidgetExpr): WidgetDrawer =>
  record({ ...(title !== undefined ? { title } : {}), sections })
/** A section: an optional label (`undefined` for none) over its rows. */
export const section = (label: string | undefined, ...rows: WidgetDrawerRow[]): WidgetDrawer['sections'][number] =>
  record({ ...(label !== undefined ? { label } : {}), rows })
/** One option from a list of strings: a track of up to five options, else a select row with a list page. */
export const choiceRow = (label: string, value: WidgetRef, action: WidgetAction, options: RowOptions & {
  arg: string; options: WidgetRef; labels?: WidgetDrawerChoice['labels']; icons?: WidgetDrawerChoice['icons']; reported?: WidgetDrawerChoice['reported']
  owner?: WidgetDrawerChoice['owner']; exclude?: WidgetDrawerChoice['exclude']
}): WidgetDrawerChoice => record({ kind: 'choice' as const, label, value, action, ...options })
/** Two choices side by side; with one hidden, the other takes the full width. */
export const pairRow = (first: WidgetDrawerChoice, second: WidgetDrawerChoice, when?: WidgetPredicate[]): WidgetDrawerRow =>
  record({ kind: 'pair' as const, rows: [first, second] as [WidgetDrawerChoice, WidgetDrawerChoice], ...(when ? { when } : {}) })
/** A switch carrying its glyph (`power` unless `icon` names another). */
export const toggleRow = (label: string, value: WidgetRef, action: WidgetAction, options: RowOptions & { arg: string; icon?: Extract<WidgetDrawerRow,{kind:'toggle'}>['icon'] }): WidgetDrawerRow =>
  record({ kind: 'toggle' as const, label, value, action, ...options })
/** − and + around the value, in `domain` steps. */
export const stepperRow = (label: string, value: WidgetRef, action: WidgetAction, options: RowOptions & {
  arg: string; domain: Extract<WidgetDrawerRow,{kind:'stepper'}>['domain']; unit?: string
}): WidgetDrawerRow => record({ kind: 'stepper' as const, label, value, action, ...options })
/** A level on a groove; `gradient: 'warmth'` paints it warm to cool for a colour temperature in kelvin. */
export const levelRow = (label: string, value: WidgetRef, action: WidgetAction, options: RowOptions & {
  arg: string; min: number; max: number; step?: number; limits?: { min?: WidgetRef; max?: WidgetRef; step?: WidgetRef }; unit?: string; gradient?: 'warmth'
}): WidgetDrawerRow => record({ kind: 'level' as const, label, value, action, ...options, step: options.step ?? 1 })
/**
 * A switch for each item of a list, such as a group's members. The functions read the item; a tap sends `args` and the
 * opposite of `value` as `arg`.
 */
export function togglesRow(label: string, items: WidgetRef, action: WidgetAction, options: RowOptions & {
  arg: string; itemLabel: (item: Fields) => WidgetRef; value: (item: Fields) => WidgetRef; args?: (item: Fields) => Record<string, WidgetRef | WidgetScalar>
}): WidgetDrawerRow {
  const item = new Proxy<Fields>({}, { get: (_, name) => reference(`$item.${String(name)}`) })
  const { itemLabel, value, args, ...rest } = options
  return record({ kind: 'toggles' as const, label, items, action, ...rest, itemLabel: itemLabel(item), value: value(item), ...(args ? { args: args(item) } : {}) })
}

/**
 * A condition that holds while `field` is one of the words in `words`, usually a text setting the Owner types, such as
 * favourite services "858, 85": words split on commas, semicolons and spaces, compared without case (HAK-346).
 */
export const among = (field: WidgetRef, words: WidgetRef, options: { not?: true } = {}): WidgetPredicate => ({ field, among: words, ...(options.not ? { not: true } : {}) })
