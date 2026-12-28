// Complications (doc 29): small packages a Full Page face shows in its slots. This file checks them; what a face
// receives is resolved in complication-content.ts.
import { v2ValueValidator, type V2ValueSchema as Schema } from '../v2-capabilities.ts'
import type {
  ComplicationIcon, ComplicationManifest, ComplicationText, WidgetDiagnostic, WidgetFieldPredicate, WidgetPredicate, WidgetRef, WidgetRegistry,
  WidgetSetting, WidgetTextPart,
} from './types.ts'
import { combineProblems, inputReportSchema, isListInput } from './list-input.ts'
import { checkPreview, validZone } from './preview.ts'
import { settingType, validSetting } from './semantics.ts'
import { error, pointerPart } from './wire.ts'

/**
 * Character limits, per text form and shape. Fixed words, numbers and times must fit at their widest, or validation
 * fails. A bound text of any length, such as an event's title, is cut to the room the rest leaves.
 */
export const complicationLimits = {
  text: { inline: 24, text: 16 },
  label: 24,
  short: 10,
  spoken: 120,
} as const

type HostField = { type: 'string' | 'integer' | 'instant'; width: number }
/**
 * The `$clock` fields a complication may read, in the display's zone, with the widest text of each across the supported
 * locales. Names match a widget's `$clock` (HAK-287). `now` and `today` are times, to format, to wait for and to compare
 * with in a condition.
 */
export const complicationClockFields = {
  shortTime: { type: 'string', width: 8 }, hour: { type: 'integer', width: 2 },
  weekday: { type: 'string', width: 3 }, weekdayLong: { type: 'string', width: 10 },
  day: { type: 'integer', width: 2 }, monthShort: { type: 'string', width: 4 }, monthLong: { type: 'string', width: 9 },
  year: { type: 'integer', width: 4 }, weekNumber: { type: 'integer', width: 2 }, dayOfYear: { type: 'integer', width: 3 },
  now: { type: 'instant', width: 0 }, today: { type: 'instant', width: 0 },
} as const satisfies Record<string, HostField>
/** The `$sun` fields: today's and the next sunrise and sunset, absent where the sun doesn't rise or set that day. */
export const sunFields = ['nextRising', 'nextSetting', 'rising', 'setting'] as const

/** Widest output of each host-formatted part, in characters (en-GB "Sept", "12:59 pm", "23 hrs 59 mins"). */
export const partWidths = { time: 8, weekday: 3, day: 2, month: 4, words: 14, largest: 8 } as const
/** The most decimals a complication's number shows, also when `digits` reads a sensor's own. */
export const complicationDigits = 2

function own<T>(record: Readonly<Record<string, T>> | undefined, key: string): T | undefined {
  return record && Object.hasOwn(record, key) ? record[key] : undefined
}
export const characters = (text: string) => [...text].length

type Scope = 'input' | 'settings' | 'clock' | 'sun' | 'pick' | 'item'
/** What a ref reads: the field's schema, whether it is a time, and the widest text of a host field. */
export type ComplicationField = { schema: Schema; scope: Scope; instant?: true; width?: number }

function fieldAt(schema: Schema | undefined, path: readonly string[]): Schema | undefined {
  let field = schema
  // A digit takes one place of a list, such as today in `forecast.daily.0`.
  for (const part of path) field = field?.type === 'object' ? own(field.properties, part) : field?.type === 'array' && /^\d$/.test(part) ? field.items : undefined
  return field
}

/** The field a complication's ref reads, or why it can't. `item` is a pick's list item, for its conditions. */
export function complicationField(manifest: ComplicationManifest, registry: WidgetRegistry, ref: string, item?: Schema):
  ComplicationField | { code: 'FIELD_MISSING' | 'SCOPE_INVALID'; expected: string; hint: string } {
  const [alias = '', ...path] = ref.split('.')
  const missing = (expected: string, hint: string) => ({ code: 'FIELD_MISSING' as const, expected, hint })
  const found = (scope: Scope, schema: Schema | undefined): ReturnType<typeof complicationField> =>
    schema ? { scope, schema } : missing('a declared input field, setting or pick', 'Select a declared input and field, setting or pick.')
  switch (alias) {
    case '$settings': {
      const setting = own(manifest.settings, path[0] ?? '')
      return found('settings', setting && fieldAt(settingType(setting), path.slice(1)))
    }
    case '$clock': {
      const field: HostField | undefined = path.length === 1 ? own<HostField>(complicationClockFields, path[0]!) : undefined
      if (!field) return missing(Object.keys(complicationClockFields).map(name => '$clock.' + name).join(', '), 'Use a supported clock field.')
      return field.type === 'instant' ? { scope: 'clock', instant: true, schema: { type: 'string', maxLength: 40 } }
        : { scope: 'clock', width: field.width, schema: field.type === 'integer' ? { type: 'integer' } : { type: 'string', maxLength: field.width } }
    }
    case '$sun':
      if (path.length !== 1 || !(sunFields as readonly string[]).includes(path[0]!))
        return missing(sunFields.map(name => '$sun.' + name).join(', '), 'Use a sunrise or a sunset.')
      return { scope: 'sun', instant: true, schema: { type: 'string', maxLength: 64, nullable: true } }
    case '$pick': {
      const [name = '', part, ...rest] = path
      const list = pickList(manifest, registry, name)
      if (!list) return found('pick', undefined)
      if (part === 'count' && !rest.length) return { scope: 'pick', schema: { type: 'integer', minimum: 0, maximum: list.maxItems } }
      return found('pick', part === 'item' ? fieldAt(list.items, rest) : undefined)
    }
    case '$item':
      if (item) return found('item', fieldAt(item, path))
  }
  if (alias.startsWith('$')) return { code: 'SCOPE_INVALID', expected: 'an input, $settings, $clock, $sun or $pick',
    hint: 'Complications read their own inputs, settings and picks, the clock and the sun only.' }
  const input = own(manifest.inputs, alias)
  return found('input', input && fieldAt(inputReportSchema(input, registry), path))
}

/** The list a pick looks in. */
function pickList(manifest: ComplicationManifest, registry: WidgetRegistry, name: string) {
  const pick = own(manifest.picks, name)
  if (!pick || pick.from.ref.startsWith('$')) return
  const field = complicationField(manifest, registry, pick.from.ref)
  return 'schema' in field && field.schema.type === 'array' ? field.schema : undefined
}

/** The choice setting whose option a `format: 'option'` part names. */
export function optionSetting(manifest: ComplicationManifest, ref: string): Extract<WidgetSetting, { kind: 'choice' }> | undefined {
  const [scope, key = '', ...rest] = ref.split('.')
  const setting = scope === '$settings' && !rest.length ? own(manifest.settings, key) : undefined
  return setting?.kind === 'choice' ? setting : undefined
}

/** True for a text whose length nobody bounds: it is cut to the room the rest leaves. */
export const isCuttable = (field: ComplicationField) => field.schema.type === 'string' && !field.schema.enum && field.width === undefined && !field.instant

/** Semantic checks for a structurally valid complication. */
export function checkComplication(manifest: ComplicationManifest, registry: WidgetRegistry): WidgetDiagnostic[] {
  const issues: WidgetDiagnostic[] = []
  const fail = (code: string, path: string, expected: string, actual: string, hint: string): undefined => {
    issues.push({ ...error(code, path, expected, actual, hint), phase: 'semantic' })
  }
  const capability = (alias: string) => {
    const input = own(manifest.inputs, alias)
    return input && own(registry, input.capability)
  }

  for (const [alias, input] of Object.entries(manifest.inputs)) {
    const path = '/inputs/' + pointerPart(alias)
    const contract = capability(alias)
    if (!contract) fail('UNKNOWN_CAPABILITY', path + '/capability', 'registered capability', input.capability, 'Install the capability or select an available one.')
    if (input.history || input.range) fail('COMPLICATION_INPUT', path, 'a current-value input', input.history ? 'history' : 'range',
      'Complications show one current value. Use a widget for history or calendar ranges.')
    if (input.settings) fail('COMPLICATION_INPUT', path + '/settings', 'a current-value input', 'settings',
      'A complication reads what its resource reports. Use a widget to pass settings.')
    if (contract && isListInput(input) && input.multiple?.combine) for (const { key, expected } of combineProblems(contract.report, input.multiple.combine))
      fail('FIELD_TYPE', path + '/multiple/combine/' + pointerPart(key), expected, key, 'Combine fields of the report by a rule that fits them.')
  }
  for (const [key, setting] of Object.entries(manifest.settings)) {
    if (!validSetting(setting, setting.default)) fail('INVALID_SETTING', '/settings/' + pointerPart(key) + '/default', setting.kind, 'invalid default', 'Use a default within the declared domain.')
  }
  if (manifest.shape === 'value') {
    fail('COMPLICATION_SHAPE', '/shape', 'inline or text', 'value', 'Value complications (bars and rings) arrive in a later milestone. Use inline or text.')
  }
  const { content } = manifest
  if (manifest.shape === 'inline' && !content.icon) fail('COMPLICATION_ICON', '/content/icon', 'an icon', 'none', 'An inline complication is an icon and text. Add an icon.')
  if (manifest.shape === 'text' && content.icon) fail('COMPLICATION_ICON', '/content/icon', 'no icon', typeof content.icon === 'string' ? content.icon : 'icon', 'A text complication has no icon. Use the inline shape, or remove the icon.')

  function resolve(ref: WidgetRef, path: string, item?: Schema): ComplicationField | undefined {
    const field = complicationField(manifest, registry, ref.ref, item)
    if ('schema' in field) return field
    return fail(field.code, path, field.expected, field.code === 'SCOPE_INVALID' ? ref.ref.split('.')[0]! : ref.ref, field.hint)
  }
  /** Resolves a ref of one of these types. */
  function typed(ref: WidgetRef, path: string, types: readonly Schema['type'][], item?: Schema): ComplicationField | undefined {
    const field = resolve(ref, path, item)
    if (!field || types.includes(field.schema.type)) return field
    return fail('FIELD_TYPE', path, types.join(' or '), field.schema.type, 'Read a field of the type this needs.')
  }

  const numeric = ['number', 'integer'] as const
  function checkWhen(list: readonly WidgetPredicate[] | undefined, path: string, item?: Schema) {
    list?.forEach((condition, index) => {
      if ('any' in condition) condition.any.forEach((one, at) => checkCondition(one, `${path}/${index}/any/${at}`, item))
      else checkCondition(condition, `${path}/${index}`, item)
    })
  }
  function checkCondition(condition: WidgetFieldPredicate, path: string, item?: Schema) {
    const at = path + '/field'
    if ('present' in condition) resolve(condition.field, at, item)
    else if ('includes' in condition) typed(condition.field, at, ['array'], item)
    else if ('among' in condition) {
      typed(condition.field, at, ['string', ...numeric], item)
      typed(condition.among, path + '/among', ['string', 'array'], item)
    } else if ('above' in condition || 'below' in condition) {
      typed(condition.field, at, numeric, item)
      const bound = 'above' in condition ? condition.above : condition.below
      if (typeof bound === 'object') typed(bound, path + ('above' in condition ? '/above' : '/below'), numeric, item)
    } else if ('after' in condition || 'before' in condition) {
      typed(condition.field, at, ['string'], item)
      typed('after' in condition ? condition.after : condition.before, path + ('after' in condition ? '/after' : '/before'), ['string'], item)
    } else if ('days' in condition) {
      typed(condition.field, at, ['string'], item)
      if (typeof condition.days === 'object') typed(condition.days, path + '/days', ['integer'], item)
    } else {
      const type = typeof condition.equals as 'string' | 'number' | 'boolean'
      typed(condition.field, at, type === 'number' ? numeric : [type], item)
    }
  }

  for (const [name, pick] of Object.entries(manifest.picks ?? {})) {
    const path = '/picks/' + pointerPart(name)
    const list = pick.from.ref.startsWith('$')
      ? fail('SCOPE_INVALID', path + '/from', 'a list of an input', pick.from.ref, 'Pick from a list in one of the inputs.')
      : typed(pick.from, path + '/from', ['array'])
    if (list?.schema.type === 'array') checkWhen(pick.where, path + '/where', list.schema.items)
  }

  function checkIcon(icon: ComplicationIcon, path: string) {
    if (typeof icon === 'string') return
    if ('when' in icon) {
      checkWhen(icon.when, path + '/when')
      checkIcon(icon.then, path + '/then')
      if (icon.else) checkIcon(icon.else, path + '/else')
    } else typed(icon, path, ['string'])
  }
  if (content.icon) checkIcon(content.icon, '/content/icon')

  // Characters the part takes at worst, not counting text that is cut to fit. Undefined when it can't be bound.
  function part(value: WidgetTextPart, path: string, short: boolean): number | undefined {
    if (typeof value === 'string') return characters(value)
    if ('when' in value) {
      if (short) return fail('COMPLICATION_SHORT_SCOPE', path, 'literal text, a setting or $clock', 'conditions', 'The short form shows when the complication is unavailable, so it has no conditions.')
      checkWhen(value.when, path + '/when')
      const then = text(value.then, path + '/then', short), other = value.else ? text(value.else, path + '/else', short) : 0
      return then === undefined || other === undefined ? undefined : Math.max(then, other)
    }
    const ref = 'ref' in value ? value : value.value
    const field = resolve(ref, 'ref' in value ? path : path + '/value')
    if (!field) return
    if (short && field.scope !== 'clock' && field.scope !== 'settings') return fail('COMPLICATION_SHORT_SCOPE', path, 'literal text, a setting or $clock', ref.ref,
      'The short form shows when the complication is unavailable, so it cannot read inputs, picks or the sun.')
    const { schema } = field
    if ('ref' in value) {
      if (field.instant) return fail('FIELD_TYPE', path, 'text or a whole number', 'a time', "Format a time with { format: 'time' } or { format: 'until' }.")
      if (field.width !== undefined) return field.width
      if (schema.type === 'string') return schema.enum ? Math.max(...schema.enum.map(characters)) : 0
      if (schema.type === 'integer') return numberWidth(schema, 0)
      return fail('FIELD_TYPE', path, 'string or integer', schema.type, schema.type === 'number'
        ? "Format numbers with { format: 'number', digits }." : 'Bind text or a whole number.')
    }
    if (value.format === 'option') {
      const setting = optionSetting(manifest, ref.ref)
      return setting ? Math.max(...setting.options.map(option => characters(option.label)))
        : fail('FIELD_TYPE', path + '/value', 'a choice setting', ref.ref, 'Name the option of a choice setting.')
    }
    if (value.format === 'number') {
      if (typeof value.digits === 'object') typed(value.digits, path + '/digits', ['integer'])
      return schema.type === 'number' || schema.type === 'integer' ? numberWidth(schema, digitsAtMost(value.digits))
        : fail('FIELD_TYPE', path + '/value', 'number or integer', schema.type, 'Format a numeric field as a number.')
    }
    // Times come from instants: an input's RFC 3339 string, $sun or $clock.now.
    if (schema.type !== 'string' || field.scope === 'clock' && !field.instant) return fail('FIELD_TYPE', path + '/value', 'a time (RFC 3339 string, $sun or $clock.now)',
      field.scope === 'clock' ? 'clock field' : schema.type, field.scope === 'clock' ? 'Use the $clock field directly; it is already formatted.' : 'Format a time.')
    if (value.format === 'until') return Math.max(partWidths[value.style ?? 'words'], characters(value.zero ?? ''))
    if (typeof value.zone === 'object') typed(value.zone, path + '/zone', ['string'])
    else if (value.zone !== undefined && !validZone(value.zone)) fail('TIME_ZONE', path + '/zone', 'an IANA time zone', value.zone, 'Use a time zone such as Asia/Singapore.')
    return partWidths[value.format]
  }
  function text(parts: ComplicationText, path: string, short: boolean): number | undefined {
    const widths = parts.map((item, index) => part(item, path + '/' + index, short))
    return widths.reduce((total, width) => total === undefined || width === undefined ? undefined : total + width, 0)
  }
  function form(value: ComplicationText | undefined, key: 'text' | 'label' | 'spoken' | 'short', limit: number) {
    const path = '/content/' + key
    if (!value) {
      if (key === 'spoken' || key === 'short') fail('COMPLICATION_TEXT_REQUIRED', path, key === 'spoken' ? 'a spoken form' : 'a short form', 'none',
        key === 'spoken' ? 'Add a plain spoken form for screen readers.' : 'Add a short form for small slots and when the complication is unavailable.')
      return
    }
    const width = text(value, path, key === 'short')
    if (width !== undefined && width > limit) fail('COMPLICATION_TEXT_LENGTH', path, '≤ ' + limit + ' characters at worst', String(width),
      'Shorten the text, bind a shorter field, or use a format with a bounded width.')
  }
  form(content.text, 'text', manifest.shape === 'text' ? complicationLimits.text.text : complicationLimits.text.inline)
  form(content.label, 'label', complicationLimits.label)
  form(content.spoken, 'spoken', complicationLimits.spoken)
  form(content.short, 'short', complicationLimits.short)

  if (manifest.tap) {
    const { action, args = {} } = manifest.tap
    const contract = own(manifest.inputs, action.input)?.multiple ? undefined : capability(action.input)
    const declared = contract && own(contract.actions, action.name)?.args
    if (!declared || !v2ValueValidator(declared).safeParse(args).success) {
      fail('ACTION_ARGUMENT', '/tap', 'a declared input action with its literal arguments', action.input + '.' + action.name,
        'Choose an action of a declared input that takes one resource, and give its arguments.')
    }
  }
  return [...issues, ...checkPreview(manifest, registry)]
}

export const digitsAtMost = (digits: number | WidgetRef | undefined) => typeof digits === 'object' ? complicationDigits : digits ?? 0

export function numberWidth(field: Schema | undefined, digits: number) {
  const fraction = digits ? digits + 1 : 0
  if (field?.type !== 'number' && field?.type !== 'integer') return 6 + fraction
  const { minimum, maximum } = field
  // Unbounded fields: up to six characters with sign (−99999), which is generous for a household reading.
  if (minimum === undefined || maximum === undefined) return 6 + fraction
  return Math.max(...[minimum, maximum].map(bound => String(Math.trunc(bound)).length)) + fraction
}
