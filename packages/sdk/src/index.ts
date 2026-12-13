// @haku/sdk: TypeScript builders for Haku widget packages (format version 2, ADR-031).
// Builders only produce data; validation is the same v2 validator the server runs at import.
import { v2StandardCapabilities, v2WidgetPackageSchemaFor } from '@haku/contracts'
import type { V2CapabilityDefinition, V2CapabilityRegistry, V2Choices, V2Color, V2Drawer, V2DrawerChoice, V2DrawerRow, V2Expression, V2IconName, V2MultipleInput, V2SettingDeclaration, V2SettingValue, V2WidgetNode, V2WidgetPackage } from '@haku/contracts'
import type { DefinedCapability } from './capability.ts'

export type { V2CapabilityDefinition, V2CapabilityRegistry, V2Choices, V2Color, V2Drawer, V2DrawerChoice, V2DrawerRow, V2Expression, V2FixedChoice, V2IconName, V2SettingDeclaration, V2SettingValue, V2WidgetNode, V2WidgetPackage } from '@haku/contracts'
export { defineCapability, isDefinedCapability } from './capability.ts'
export type { ActionArgs, CapabilityInput, CapabilitySpec, DefinedCapability, ReportField } from './capability.ts'

type Expr = V2Expression
type Common = Pick<V2WidgetNode, 'id' | 'when' | 'accent' | 'priority' | 'transition'>
type Of<T extends V2WidgetNode['type']> = Extract<V2WidgetNode, { type: T }>
type Options<T extends V2WidgetNode['type'], Omit_ extends string = never> = Omit<Of<T>, 'type' | Omit_>

// Setting declarations (ADR-035): what an Owner may configure on a widget, and the values that fit.
export const text = (label: string, fallback: string | null, options: { maxLength?: number; multiline?: boolean; nullable?: boolean } = {}): V2SettingDeclaration =>
  ({ kind: 'text', label, default: fallback, ...options })
export const number = (label: string, fallback: number | null, options: { min?: number; max?: number; step?: number; nullable?: boolean } = {}): V2SettingDeclaration =>
  ({ kind: 'number', label, default: fallback, ...options })
export const toggle = (label: string, fallback: boolean): V2SettingDeclaration => ({ kind: 'toggle', label, default: fallback })
export const choice = (label: string, choices: V2Choices, fallback: string | null, options: { nullable?: boolean } = {}): V2SettingDeclaration =>
  ({ kind: 'choice', label, choices, default: fallback, ...options })
export const icon = (label: string, fallback: V2IconName): V2SettingDeclaration => ({ kind: 'icon', label, default: fallback })
export const hourCycle = (label: string, fallback: 'auto' | 'h23' | 'h12'): V2SettingDeclaration => ({ kind: 'hourCycle', label, default: fallback })
/**
 * Lets an Owner remove the tile's background (ADR-032 amendment, bare tiles): off draws the content on the page with no
 * fill, rim, blur or shadow. For read-only faces only, such as a clock; at most one per widget.
 */
export const background = (label: string, fallback: boolean): V2SettingDeclaration => ({ kind: 'background', label, default: fallback })
export const list = (label: string, of: V2Choices, options: { max: number; min?: number; default: string[] | null; offeredBy?: { input: string; field: string } }): V2SettingDeclaration => {
  const { default: fallback, ...rest } = options
  return { kind: 'list', label, of: { choices: of }, ...rest, default: fallback }
}
/** The icon the Owner picks for each option an input reports (HAK-151), read by `Segmented`'s `iconSetting`. */
export const optionIcons = (label: string, of: { from: { input: string; field: string } }): V2SettingDeclaration =>
  ({ kind: 'optionIcons', label, of: { choices: of }, default: {} })
/** Choices taken from the strings an input's array field reports, such as a device's modes. */
export const fromInput = (input: string, field: string): { from: { input: string; field: string } } => ({ from: { input, field } })

// Expressions.
export const bind = (path: string): { bind: string } => ({ bind: path })
export const setting = (name: string): { bind: string } => ({ bind: `setting.${name}` })
export const item = (field?: string): { bind: string } => ({ bind: field ? `item.${field}` : 'item' })
export const index: Expr = { bind: 'index' }
const compare = (cmp: 'eq' | 'ne' | 'gt' | 'gte' | 'lt' | 'lte') => (a: Expr, b: Expr): Expr => ({ op: 'compare', cmp, args: [a, b] })
export const eq = compare('eq'), ne = compare('ne'), gt = compare('gt'), gte = compare('gte'), lt = compare('lt'), lte = compare('lte')
export const and = (...args: Expr[]): Expr => ({ op: 'and', args })
export const or = (...args: Expr[]): Expr => ({ op: 'or', args })
export const not = (arg: Expr): Expr => ({ op: 'not', arg })
/** The first value, or `fallback` when it is missing. */
export const fallback = (value: Expr, otherwise: Expr): Expr => ({ op: 'default', args: [value, otherwise] })
/** Join scalar values, skipping missing and empty values. */
export const join = (separator: string, ...args: Expr[]): Expr => ({ op: 'join', args, separator })
/** True when the list holds the value: `includes(bind('climate.modes'), 'dry')`. */
export const includes = (list: Expr, value: Expr): Expr => ({ op: 'includes', list, value })
/** The smallest or largest number in a list, or in one field of its items. */
/** The smallest number in a list, or in one field of its items; `where` and `limit` keep part of the list first, as a repeat does. */
export const min = (list: Expr, field?: string, options: { where?: Expr; limit?: number } = {}): Expr => ({ op: 'min', list, ...(field ? { field } : {}), ...options })
/** The largest number in a list, or in one field of its items; `where` and `limit` keep part of the list first, as a repeat does. */
export const max = (list: Expr, field?: string, options: { where?: Expr; limit?: number } = {}): Expr => ({ op: 'max', list, ...(field ? { field } : {}), ...options })
export const clamp = (value: Expr, min: number, max: number): Expr => ({ op: 'clamp', value, min, max })
/** Which of `steps` equal bands of `domain` a value falls in, from 0. For ramps and heatmaps. */
/** The case whose key equals the value, else `otherwise`: `match(bind('weather.condition'), { sunny: '#3f78b0' }, '#59647a')`. */
export const match = (value: Expr, cases: Record<string, string | number | boolean | null>, otherwise?: string | number | boolean | null): Expr =>
  ({ op: 'match', value, cases, ...(otherwise === undefined ? {} : { otherwise }) })
export const scale = (value: Expr, domain: [number, number], steps: number): Expr => ({ op: 'scale', value, domain, steps })
export const format = {
  /** pad: 2 pads a one-digit result to the width of two digits, so a column lines up on the last digit. */
  number: (value: Expr, options: { digits?: Expr; unit?: string; pad?: 2 } = {}): Expr => ({ op: 'format', value, style: 'number', ...options }),
  percent: (value: Expr, options: { digits?: number } = {}): Expr => ({ op: 'format', value, style: 'percent', ...options }),
  date: (value: Expr): Expr => ({ op: 'format', value, style: 'date' }),
  time: (value: Expr): Expr => ({ op: 'format', value, style: 'time' }),
  /** The hour alone as two digits, without AM or PM: 20 on a 24-hour clock, 08 on a 12-hour one. */
  hour: (value: Expr): Expr => ({ op: 'format', value, style: 'hour' }),
  /** The hour on the locale's clock: 8 AM on a 12-hour clock, 08:00 on a 24-hour one. pad: 2 pads 8 AM to the width of 10 AM. */
  hourOfDay: (value: Expr, options: { pad?: 2 } = {}): Expr => ({ op: 'format', value, style: 'hourOfDay', ...options }),
  duration: (value: Expr): Expr => ({ op: 'format', value, style: 'duration' }),
  relative: (value: Expr): Expr => ({ op: 'format', value, style: 'relative' }),
  /** Whole minutes from now until a time, rounded up; round: 'down' counts whole minutes left, as transit boards do. */
  minutes: (value: Expr, options: { round?: 'down'; pad?: 2 } = {}): Expr => ({ op: 'format', value, style: 'minutes', ...options }),
  /** How long ago a time was, short: 12 min, 3 hr, 2 days. Under a minute reads as 0 min. */
  elapsed: (value: Expr): Expr => ({ op: 'format', value, style: 'elapsed' }),
  /** Upper-cases the first letter: quiet becomes Quiet. */
  capitalize: (value: Expr): Expr => ({ op: 'format', value, style: 'capitalize' }),
  /** A time's day as an agenda heads it: Today, Tomorrow, else Wed 9 Dec. */
  day: (value: Expr): Expr => ({ op: 'format', value, style: 'day' }),
  /** Days from today to a time's day, as a number: 0 today, 1 tomorrow. */
  dayOffset: (value: Expr): Expr => ({ op: 'format', value, style: 'dayOffset' }),
  /** The short weekday alone: Wed. */
  weekday: (value: Expr): Expr => ({ op: 'format', value, style: 'weekday' }),
}

// Colours.
export const palette = (name: string): V2Color => ({ palette: name })
export const ramp = (base: 'accent' | string, step: Expr, steps: number): V2Color =>
  ({ ramp: base === 'accent' ? 'accent' : { palette: base }, step, steps })

// Layout.
export const VStack = (children: V2WidgetNode[], options: Options<'stack', 'children' | 'axis'> = {}): V2WidgetNode =>
  ({ type: 'stack', axis: 'vertical', ...options, children })
export const HStack = (children: V2WidgetNode[], options: Options<'stack', 'children' | 'axis'> = {}): V2WidgetNode =>
  ({ type: 'stack', axis: 'horizontal', ...options, children })
export const Grid = (columns: number, children: V2WidgetNode[], options: Options<'grid', 'children' | 'columns'> = {}): V2WidgetNode =>
  ({ type: 'grid', columns, ...options, children })
/** An inset screen for dense data: hourly forecasts, dot matrices, lists. Values and names sit on the surface instead. */
export const Well = (children: V2WidgetNode[], options: Options<'well', 'children'> = {}): V2WidgetNode =>
  ({ type: 'well', ...options, children })
export const Overlay = (children: V2WidgetNode[], options: Common = {}): V2WidgetNode => ({ type: 'overlay', ...options, children })
export const Spacer = (): V2WidgetNode => ({ type: 'spacer' })

// Content.
export const Text = (text: Expr, options: Partial<Options<'text', 'text'>> = {}): V2WidgetNode => ({ type: 'text', role: 'body', ...options, text })
export const Label = (text: Expr, options: Partial<Options<'text', 'text' | 'role'>> = {}) => Text(text, { ...options, role: 'label' })
export const Title = (text: Expr, options: Partial<Options<'text', 'text' | 'role'>> = {}) => Text(text, { ...options, role: 'title' })
export const Caption = (text: Expr, options: Partial<Options<'text', 'text' | 'role'>> = {}) => Text(text, { ...options, role: 'caption' })
export const Value = (value: Expr, options: Options<'value', 'value'> = {}): V2WidgetNode => ({ type: 'value', ...options, value })
export const Icon = (icon: V2IconName | { asset: string } | { setting: string } | { item: 'icon' }, options: Options<'icon', 'icon'> = {}): V2WidgetNode =>
  ({ type: 'icon', ...options, icon: typeof icon === 'string' ? { name: icon } : icon })
export const Image = (source: { asset: string } | Expr, options: Options<'image', 'source'> = {}): V2WidgetNode =>
  ({ type: 'image', ...options, source: source !== null && typeof source === 'object' && ('asset' in source || 'bind' in source) ? source as { asset: string } | { bind: string } : { bind: String(source) } })
export const Time = (options: Options<'time'> = {}): V2WidgetNode => ({ type: 'time', ...options })
export const DateText = (style: Of<'date'>['style'] = 'long', options: Options<'date', 'style'> = {}): V2WidgetNode => ({ type: 'date', ...options, style })
/** A progress bar that counts forward between reports, such as a track's position. */
export const Progress = (position: Expr, duration: Expr, options: Options<'progress', 'position' | 'duration'> = {}): V2WidgetNode =>
  ({ type: 'progress', ...options, position, duration })

// Data.
// A repeat's items are a bind path, or an expression that yields a list (a default of lists); `where` keeps the items
// it holds for, with the item in scope, before the limit applies.
const itemsOf = (items: string | Expr): Expr => typeof items === 'string' ? { bind: items } : items
export const Repeat = (items: string | Expr, limit: number, template: V2WidgetNode, options: Options<'repeat', 'items' | 'limit' | 'template'> = {}): V2WidgetNode =>
  ({ type: 'repeat', ...options, items: itemsOf(items), limit, template })
export const GridRepeat = (items: string | Expr, options: Omit<Options<'gridRepeat', 'items'>, never>): V2WidgetNode =>
  ({ type: 'gridRepeat', ...options, items: itemsOf(items) })

// Drawing.
export const Shape = (shape: Of<'shape'>['shape'], fill: V2Color, options: Common = {}): V2WidgetNode => ({ type: 'shape', ...options, shape, fill })
export const Ring = (value: Expr, options: Options<'ring', 'value'> = {}): V2WidgetNode => ({ type: 'ring', ...options, value })
export const Bar = (value: Expr, options: Options<'bar', 'value'> = {}): V2WidgetNode => ({ type: 'bar', ...options, value })
export const Sparkline = (points: string, limit: number, options: Options<'sparkline', 'points' | 'limit'> = {}): V2WidgetNode =>
  ({ type: 'sparkline', ...options, points: { bind: points }, limit })
export const Chart = (kind: Of<'chart'>['kind'], series: string, limit: number, options: Options<'chart', 'kind' | 'series' | 'limit'> = {}): V2WidgetNode =>
  ({ type: 'chart', ...options, kind, series: { bind: series }, limit })

// Controls: each names the input and an action its capability declares. A control at a layout's root is a surface
// control (ADR-032): the whole tile is the target and `content` draws on its surface.
type ControlOptions<T extends 'toggle' | 'button' | 'slider' | 'stepper'> = Omit<Of<T>, 'type' | 'input' | 'action' | 'value' | 'min' | 'max' | 'step' | 'options'>
export const Toggle = (input: string, action: string, value: Expr, options: ControlOptions<'toggle'> = {}): V2WidgetNode => ({ type: 'toggle', ...options, input, action, value })
export const Button = (input: string, action: string, options: Options<'button', 'input' | 'action'> = {}): V2WidgetNode =>
  ({ type: 'button', ...options, input, action })
export const Slider = (input: string, action: string, value: Expr, range: { min: number; max: number; step?: number }, options: ControlOptions<'slider'> = {}): V2WidgetNode =>
  ({ type: 'slider', ...options, input, action, value, min: range.min, max: range.max, step: range.step ?? 1 })
export const Stepper = (input: string, action: string, value: Expr, range: { min: number; max: number; step?: number }, options: Omit<ControlOptions<'stepper'>, 'labels'> = {}): V2WidgetNode =>
  ({ type: 'stepper', ...options, input, action, value, min: range.min, max: range.max, step: range.step ?? 1 })
/** A stepper through a list of text options (a fan mode): up is the next option, down the previous; the action gets the option. */
export const ListStepper = (input: string, action: string, value: Expr, items: string | { bind: string }, options: ControlOptions<'stepper'> = {}): V2WidgetNode =>
  ({ type: 'stepper', ...options, input, action, value, options: typeof items === 'string' ? { bind: items } : items })
/**
 * One option from a list (a mode), each a segment; the current one is lit and a tap sends the option as the action's
 * text argument (HAK-142). `items` is a bind path or an expression, as a Repeat's are; `limit` defaults to 5.
 */
export const Segmented = (input: string, action: string, value: Expr, items: string | Expr, options: Omit<Options<'segmented', 'input' | 'action' | 'value' | 'options' | 'limit'>, never> & { limit?: number } = {}): V2WidgetNode =>
  ({ type: 'segmented', input, action, value, options: typeof items === 'string' ? { bind: items } : items, limit: 5, ...options })
export const Slot = (name: string): V2WidgetNode => ({ type: 'slot', slot: name })

// The More drawer (HAK-143): the widget lists rows as data, and the system draws them. More places the button that
// opens it; a long-press anywhere on the tile opens it too.
type Section = V2Drawer['sections'][number]
type When = { when?: Expr }
export const More = (options: Common = {}): V2WidgetNode => ({ type: 'more', ...options })
/** One option from a list: a segmented track for up to five options, else a row that opens a list page. */
export const Choice = (label: string, input: string, action: string, value: Expr, items: string | Expr,
  options: Pick<V2DrawerChoice, 'where' | 'labels' | 'icons' | 'iconSetting' | 'when'> = {}): V2DrawerChoice =>
  ({ kind: 'choice', label, input, action, value, options: typeof items === 'string' ? { bind: items } : items, ...options })
/** Two choices side by side under one section, such as swing up/down and left/right. */
export const Pair = (first: V2DrawerChoice, second: V2DrawerChoice, options: When = {}): V2DrawerRow => ({ kind: 'pair', rows: [first, second], ...options })
export const DrawerStepper = (label: string, input: string, action: string, value: Expr, range: { min: number; max: number; step?: number },
  options: { unit?: string; limits?: { min?: Expr; max?: Expr; step?: Expr } } & When = {}): V2DrawerRow =>
  ({ kind: 'stepper', label, input, action, value, min: range.min, max: range.max, step: range.step ?? 1, ...options })
export const DrawerToggle = (label: string, input: string, action: string, value: Expr, options: { icon?: V2IconName } & When = {}): V2DrawerRow =>
  ({ kind: 'toggle', label, input, action, value, ...options })
/** A level on a groove: a light's brightness, or its warmth on a warm-to-cool track (`gradient: 'warmth'`). Sent on release. */
export const DrawerLevel = (label: string, input: string, action: string, value: Expr, range: { min: number; max: number; step?: number },
  options: { unit?: string; limits?: { min?: Expr; max?: Expr }; gradient?: 'warmth' } & When = {}): V2DrawerRow =>
  ({ kind: 'level', label, input, action, value, min: range.min, max: range.max, step: range.step ?? 1, ...options })
/**
 * A switch for each item of a list, such as a group's members: `itemLabel` and `value` read each item (`item('label')`),
 * and a tap sends the action with `args` and the opposite of `value`. Up to 8 show; Show all opens the rest.
 */
export const DrawerToggles = (label: string, input: string, action: string, items: string | Expr,
  options: { itemLabel: Expr; value: Expr; args?: Record<string, Expr> } & When): V2DrawerRow =>
  ({ kind: 'toggles', label, input, action, items: typeof items === 'string' ? { bind: items } : items, ...options })
/**
 * A group's state from a members report (ADR-033 amendment, groups): `mixed` while some but not all are on, `count`
 * reading "2 of 4 on", and the drawer section that lists each member as a switch. Pass `group` to the switch templates.
 */
export function groupOf(input: string, sectionLabel = 'Members') {
  const members = (field: string) => ({ bind: `${input}.members.${field}` })
  const on = members('on')
  return {
    mixed: and(compare('gt')(on, 0), compare('lt')(on, members('total'))),
    count: join(' ', on, 'of', members('total'), 'on'),
    section: Section(sectionLabel, [DrawerToggles(sectionLabel, input, 'setMemberPower', `${input}.members.items`, {
      itemLabel: item('label'), value: item('isOn'), args: { member: item('key') },
    })]),
  }
}
export const Section = (label: string | undefined, rows: V2DrawerRow[], options: When = {}): Section =>
  ({ ...(label === undefined ? {} : { label }), rows, ...options })

/** Templates over the surface controls (ADR-032): templates.Switch, IconSwitch, Button, Slider, Stepper, Readout, Media. */
export * as templates from './templates.ts'
export { measureTargets, targetFloor, targetRowsFit, targetWarnings, type TargetRect } from './target-size.ts'

// Older compositions, kept for packages built on them.
/** A label over one large reading, such as a temperature or a percentage. */
export function ValueTile({ label, value, unit, accent = true }: { label: Expr; value: Expr; unit?: Expr; accent?: boolean }) {
  return VStack([Label(label), Value(value, { unit, accent, transition: 'numberRoll' })])
}
/** A label, a reading and a control below it. */
export function ControlTile({ label, value, control }: { label: Expr; value: Expr; control: V2WidgetNode }) {
  return VStack([Label(label), Value(value, { accent: true, transition: 'numberRoll' }), control])
}

type Footprint = `${number}x${number}` | 'full'
type LayoutSpec = V2WidgetNode | {
  root: V2WidgetNode; ambient?: V2WidgetNode; interactive?: V2WidgetNode; slots?: Record<string, { footprint: Footprint }>
  shape?: V2WidgetPackage['layouts'][number]['shape']; background?: V2WidgetPackage['layouts'][number]['background']
  padding?: V2WidgetPackage['layouts'][number]['padding']
}

export type WidgetSpec = {
  key: string
  release: string
  title: string
  /**
   * Each input's capability: a name, or a capability from `defineCapability`. `{ capability, multiple }` lets the Owner
   * bind several resources that the server combines into one report (only combinable capabilities, such as calendars).
   */
  inputs?: Record<string, string | Pick<DefinedCapability, 'name' | 'definition'> | { capability: string; multiple: V2MultipleInput }>
  settings?: Record<string, V2SettingDeclaration>
  palette?: Record<string, { light: string; dark: string }>
  container?: V2WidgetPackage['container']
  assets?: V2WidgetPackage['assets']
  layouts: Partial<Record<Footprint, LayoutSpec>>
  /** The More drawer's rows (HAK-143), shared by every layout. */
  drawer?: V2Drawer
  /** Sample data for `haku-widget preview`. Not part of the package. */
  preview?: WidgetPreview
}
export type WidgetPreview = {
  inputs?: Record<string, unknown>
  settings?: Record<string, V2SettingValue>
  /** Actions the preview treats as available. Defaults to every action of each input's capability. */
  actions?: Record<string, string[]>
}

/** A widget package, its preview data, and the capabilities its inputs were given as definitions. */
export type DefinedWidget = { package: V2WidgetPackage; preview?: WidgetPreview; capabilities?: V2CapabilityDefinition[] }

/**
 * Defines a widget. Returns the version 2 package and any preview data; call `validate` (or
 * `haku-widget build`) to check it against the same rules as server import.
 */
export function defineWidget(spec: WidgetSpec): DefinedWidget {
  const layouts = Object.entries(spec.layouts).map(([footprint, layout]) => {
    const value = layout as LayoutSpec
    return 'root' in value && !('type' in value) ? { footprint, ...value } : { footprint, root: value as V2WidgetNode }
  })
  const pkg: V2WidgetPackage = {
    formatVersion: 2, key: spec.key, release: spec.release, title: spec.title,
    inputs: Object.fromEntries(Object.entries(spec.inputs ?? {}).map(([name, input]) => [name,
      typeof input === 'string' ? { capability: input }
        : 'multiple' in input ? { capability: input.capability, multiple: input.multiple } : { capability: input.name }])),
    settings: spec.settings ?? {},
    ...(spec.palette ? { palette: spec.palette } : {}),
    ...(spec.container ? { container: spec.container } : {}),
    ...(spec.assets ? { assets: spec.assets } : {}),
    layouts,
    ...(spec.drawer ? { drawer: spec.drawer } : {}),
  }
  const defined = [...new Map(Object.values(spec.inputs ?? {})
    .filter((capability): capability is Pick<DefinedCapability, 'name' | 'definition'> => typeof capability !== 'string' && 'definition' in capability)
    .map(capability => [capability.name, capability.definition] as const)).values()]
  return { package: pkg, ...(spec.preview ? { preview: spec.preview } : {}), ...(defined.length ? { capabilities: defined } : {}) }
}

export type ValidationIssue = { path: string; message: string }

/** Validates a package with the server's rules. Extensions pass the capabilities they define and those they depend on. */
export function validate(pkg: V2WidgetPackage, capabilities: V2CapabilityRegistry = {}): ValidationIssue[] {
  const result = v2WidgetPackageSchemaFor({ ...v2StandardCapabilities, ...capabilities }).safeParse(pkg)
  return result.success ? [] : result.error.issues.map(issue => ({ path: issue.path.join('.'), message: issue.message }))
}
