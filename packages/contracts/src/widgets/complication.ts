// Complications (doc 29): small packages a Full Page face shows in its slots. The face never sees a complication's
// inputs; the host resolves the content with the complication's own grants and hands the face plain text.
import { v2ValueValidator, type V2ValueSchema as Schema } from '../v2-capabilities.ts'
import type {
  ComplicationManifest, ComplicationText, WidgetDiagnostic, WidgetRef, WidgetRegistry, WidgetTextPart,
} from './types.ts'
import { settingType, validSetting } from './semantics.ts'
import { error, pointerPart } from './wire.ts'

/** Worst-case character limits, per text form and shape. The host also clips at run time, but validation must pass first. */
export const complicationLimits = {
  text: { inline: 24, text: 16 },
  label: 16,
  short: 10,
  spoken: 120,
} as const

/**
 * Host scopes a complication may read. `$clock` is civil time in the display's zone; `$sun` is the next sunrise and
 * sunset from the household location (instants, absent where the sun doesn't rise or set that day).
 */
// Names match the `$clock` fields (HAK-287): `monthShort` is the short month name.
export const complicationClockFields = ['shortTime', 'weekday', 'day', 'monthShort', 'hour'] as const
export const sunFields = ['nextRising', 'nextSetting'] as const

// Widest output of each host-formatted part, in characters, across the supported locales (en-GB "Sept", "12:59 pm").
const widest = { time: 8, weekday: 3, day: 2, month: 4, hour: 2 } as const
const clockKinds: Record<(typeof complicationClockFields)[number], 'string' | 'integer'> =
  { shortTime: 'string', weekday: 'string', day: 'integer', monthShort: 'string', hour: 'integer' }
const clockWidth: Record<(typeof complicationClockFields)[number], number> =
  { shortTime: widest.time, weekday: widest.weekday, day: widest.day, monthShort: widest.month, hour: widest.hour }

function own<T>(record: Readonly<Record<string, T>>, key: string): T | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined
}
function issue(code: string, path: string, expected: string, actual: string, hint: string): WidgetDiagnostic {
  return { ...error(code, path, expected, actual, hint), phase: 'semantic' }
}
const characters = (text: string) => [...text].length

type Resolved = { schema?: Schema; width?: number; scope: 'input' | 'settings' | 'clock' | 'sun' }

/** Semantic checks for a structurally valid complication. */
export function checkComplication(manifest: ComplicationManifest, registry: WidgetRegistry): WidgetDiagnostic[] {
  const issues: WidgetDiagnostic[] = []
  const fail = (code: string, path: string, expected: string, actual: string, hint: string) =>
    issues.push(issue(code, path, expected, actual, hint))
  const capability = (alias: string) => {
    const input = own(manifest.inputs, alias)
    return input && own(registry, input.capability)
  }

  for (const [alias, input] of Object.entries(manifest.inputs)) {
    const path = '/inputs/' + pointerPart(alias)
    if (!capability(alias)) fail('UNKNOWN_CAPABILITY', path + '/capability', 'registered capability', input.capability, 'Install the capability or select an available one.')
    if (input.history || input.range) fail('COMPLICATION_INPUT', path, 'a current-value input', input.history ? 'history' : 'range',
      'Complications show one current value. Use a widget for history or calendar ranges.')
    if (input.settings) fail('COMPLICATION_INPUT', path + '/settings', 'a current-value input', 'settings',
      'A complication reads what its resource reports. Use a widget to pass settings.')
    if (input.multiple) fail('COMPLICATION_INPUT', path + '/multiple', 'one resource', 'multiple',
      'A complication shows one resource. Use a widget to combine several.')
  }
  for (const [key, setting] of Object.entries(manifest.settings)) {
    if (!validSetting(setting, setting.default)) fail('INVALID_SETTING', '/settings/' + pointerPart(key) + '/default', setting.kind, 'invalid default', 'Use a default within the declared domain.')
  }

  if (manifest.shape === 'value') {
    fail('COMPLICATION_SHAPE', '/shape', 'inline or text', 'value', 'Value complications (bars and rings) arrive in a later milestone. Use inline or text.')
  }
  const { content } = manifest
  if (manifest.shape === 'inline' && !content.icon) fail('COMPLICATION_ICON', '/content/icon', 'an icon', 'none', 'An inline complication is an icon and text. Add an icon.')
  if (manifest.shape === 'text' && content.icon) fail('COMPLICATION_ICON', '/content/icon', 'no icon', content.icon, 'A text complication has no icon. Use the inline shape, or remove the icon.')

  function resolve(ref: WidgetRef, path: string): Resolved | undefined {
    const [alias = '', ...parts] = ref.ref.split('.')
    let resolved: Resolved
    switch (alias) {
      case '$settings': {
        const setting = own(manifest.settings, parts.shift() ?? '')
        resolved = { scope: 'settings', ...(setting ? { schema: settingType(setting) } : {}) }
        break
      }
      case '$clock': {
        const key = parts.shift() as (typeof complicationClockFields)[number]
        if (!complicationClockFields.includes(key) || parts.length) {
          fail('FIELD_MISSING', path, complicationClockFields.map(field => '$clock.' + field).join(', '), ref.ref, 'Use a supported clock field.')
          return
        }
        return { scope: 'clock', schema: { type: clockKinds[key], ...(clockKinds[key] === 'string' ? { maxLength: clockWidth[key] } : {}) } as Schema, width: clockWidth[key] }
      }
      case '$sun': {
        const key = parts.shift() as (typeof sunFields)[number]
        if (!sunFields.includes(key) || parts.length) {
          fail('FIELD_MISSING', path, sunFields.map(field => '$sun.' + field).join(' or '), ref.ref, 'Use the next sunrise or sunset.')
          return
        }
        return { scope: 'sun', schema: { type: 'string', maxLength: 64, nullable: true } }
      }
      default: {
        if (alias.startsWith('$')) {
          fail('SCOPE_INVALID', path, 'an input, $settings, $clock or $sun', alias, 'Complications read their own inputs, settings, the clock and the sun only.')
          return
        }
        resolved = { scope: 'input', ...(capability(alias) ? { schema: capability(alias)!.report } : {}) }
      }
    }
    let field = resolved.schema
    for (const part of parts) field = field?.type === 'object' ? own(field.properties, part) : undefined
    if (!field) {
      fail('FIELD_MISSING', path, 'a declared input field or setting', ref.ref, 'Select a declared input and field or setting.')
      return
    }
    return { ...resolved, schema: field }
  }

  // Characters the part can take at worst, or undefined when it can't be bound.
  function part(value: WidgetTextPart, path: string): { width: number; scope: Resolved['scope'] | 'literal' } | undefined {
    if (typeof value === 'string') return { width: characters(value), scope: 'literal' }
    if ('ref' in value) {
      const resolved = resolve(value, path)
      if (!resolved?.schema) return
      const field = resolved.schema
      if (resolved.width !== undefined) return { width: resolved.width, scope: resolved.scope }
      if (field.type === 'string') return { width: field.enum ? Math.max(...field.enum.map(characters)) : field.maxLength, scope: resolved.scope }
      if (field.type === 'integer') return { width: numberWidth(field, 0), scope: resolved.scope }
      fail('FIELD_TYPE', path, 'string or integer', field.type, field.type === 'number'
        ? "Format numbers with { format: 'number', digits }." : 'Bind text or a whole number.')
      return
    }
    const resolved = resolve(value.value, path + '/value')
    if (!resolved?.schema) return
    const field = resolved.schema
    if (value.format === 'number') {
      if (field.type !== 'number' && field.type !== 'integer') {
        fail('FIELD_TYPE', path + '/value', 'number or integer', field.type, 'Format a numeric field as a number.')
        return
      }
      return { width: numberWidth(field, value.digits ?? 0), scope: resolved.scope }
    }
    // Dates come from instants: an input's RFC 3339 string or $sun.
    if (field.type !== 'string' || resolved.scope === 'clock') {
      fail('FIELD_TYPE', path + '/value', 'an instant (RFC 3339 string or $sun)', resolved.scope === 'clock' ? 'clock field' : field.type,
        resolved.scope === 'clock' ? 'Use the $clock field directly; it is already formatted.' : 'Format an instant field.')
      return
    }
    return { width: widest[value.format], scope: resolved.scope }
  }

  function text(value: ComplicationText | undefined, key: 'text' | 'label' | 'spoken' | 'short', limit: number) {
    const path = '/content/' + key
    if (!value) {
      if (key === 'spoken' || key === 'short') fail('COMPLICATION_TEXT_REQUIRED', path, key === 'spoken' ? 'a spoken form' : 'a short form', 'none',
        key === 'spoken' ? 'Add a plain spoken form for screen readers.' : 'Add a short form for small slots and when the complication is unavailable.')
      return
    }
    let width = 0
    let bound = true
    value.forEach((item, index) => {
      const result = part(item, path + '/' + index)
      if (!result) { bound = false; return }
      width += result.width
      if (key === 'short' && result.scope !== 'literal' && result.scope !== 'clock') {
        fail('COMPLICATION_SHORT_SCOPE', path + '/' + index, 'literal text or $clock', typeof item === 'object' && 'ref' in item ? item.ref : 'binding',
          'The short form shows when the complication is unavailable, so it cannot read inputs, settings or the sun.')
      }
    })
    if (bound && width > limit) fail('COMPLICATION_TEXT_LENGTH', path, '≤ ' + limit + ' characters at worst', String(width),
      'Shorten the text, bind a shorter field, or use a format with a bounded width.')
  }
  text(content.text, 'text', manifest.shape === 'text' ? complicationLimits.text.text : complicationLimits.text.inline)
  text(content.label, 'label', complicationLimits.label)
  text(content.spoken, 'spoken', complicationLimits.spoken)
  text(content.short, 'short', complicationLimits.short)

  if (manifest.tap) {
    const { action, args = {} } = manifest.tap
    const contract = capability(action.input)
    const declared = contract && own(contract.actions, action.name)?.args
    if (!declared || !v2ValueValidator(declared).safeParse(args).success) {
      fail('ACTION_ARGUMENT', '/tap', 'a declared input action with its literal arguments', action.input + '.' + action.name,
        'Choose an action of a declared input and give its arguments.')
    }
  }
  return issues
}

function numberWidth(field: Schema, digits: number) {
  const fraction = digits ? digits + 1 : 0
  if (field.type !== 'number' && field.type !== 'integer') return 0
  const { minimum, maximum } = field
  // Unbounded fields: up to six characters with sign (−99999), which is generous for a household reading.
  if (minimum === undefined || maximum === undefined) return 6 + fraction
  return Math.max(...[minimum, maximum].map(bound => String(Math.trunc(bound)).length)) + fraction
}

/** How the host formats complication text: the display's locale, zone and 12/24-hour choice. */
export type ComplicationFormat = { locale: string; timeZone: string; hourCycle: 'h12' | 'h23' }
/** What a face receives for a slot. A face never sees the complication's inputs. */
export type ResolvedComplication = {
  shape: 'inline' | 'text'
  icon?: string
  text: string
  label?: string
  spoken: string
  short: string
  /** True when a binding had no value: the face shows `short` with the doc 27 fade. */
  unavailable: boolean
}

function clockField(key: string, now: Date, format: ComplicationFormat): string | number | undefined {
  const { locale, timeZone, hourCycle } = format
  const part = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale, { timeZone, ...options }).format(now)
  switch (key) {
    case 'shortTime': return part({ hour: 'numeric', minute: '2-digit', hourCycle })
    case 'weekday': return part({ weekday: 'short' })
    case 'day': return Number(part({ day: 'numeric' }).replace(/\D/g, ''))
    case 'monthShort': return part({ month: 'short' })
    case 'hour': return Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(now))
  }
}

function instantPart(kind: 'time' | 'weekday' | 'day' | 'month', value: unknown, format: ComplicationFormat) {
  if (typeof value !== 'string') return
  const at = new Date(value)
  if (!Number.isFinite(at.getTime())) return
  const { locale, timeZone, hourCycle } = format
  const options: Intl.DateTimeFormatOptions = kind === 'time' ? { hour: 'numeric', minute: '2-digit', hourCycle }
    : kind === 'weekday' ? { weekday: 'short' } : kind === 'day' ? { day: 'numeric' } : { month: 'short' }
  return new Intl.DateTimeFormat(locale, { timeZone, ...options }).format(at)
}

function clip(text: string, limit: number) {
  const chars = [...text]
  return chars.length <= limit ? text : chars.slice(0, limit - 1).join('') + '…'
}

/**
 * Resolve a complication's content for a face. `read` returns the complication's own input fields, settings and `$sun`
 * (the host applies its grants first); `$clock` comes from `now`. Text is clipped to the shape's limits as a last guard.
 */
export function resolveComplication(
  manifest: ComplicationManifest, read: (ref: string) => unknown, now: Date, format: ComplicationFormat,
): ResolvedComplication {
  let unavailable = false
  const join = (parts: ComplicationText) => parts.map(item => {
    if (typeof item === 'string') return item
    const ref = 'ref' in item ? item.ref : item.value.ref
    const [scope, key = ''] = ref.split('.')
    const value = scope === '$clock' ? clockField(key, now, format) : read(ref)
    let text: string | undefined
    if ('ref' in item) text = typeof value === 'string' || (typeof value === 'number' && Number.isFinite(value)) ? String(value) : undefined
    else if (item.format === 'number') text = typeof value === 'number' && Number.isFinite(value)
      ? new Intl.NumberFormat(format.locale, { minimumFractionDigits: item.digits ?? 0, maximumFractionDigits: item.digits ?? 0 }).format(value)
      : undefined
    else text = instantPart(item.format, value, format)
    if (text === undefined) { unavailable = true; return '' }
    return text
  }).join('')
  const shape = manifest.shape === 'text' ? 'text' : 'inline'
  const content = manifest.content
  const short = clip(join(content.short), complicationLimits.short)
  const spoken = clip(join(content.spoken), complicationLimits.spoken)
  const label = content.label && clip(join(content.label), complicationLimits.label)
  const text = clip(join(content.text), complicationLimits.text[shape])
  return { shape, ...(content.icon ? { icon: content.icon } : {}), text, ...(label ? { label } : {}), spoken, short, unavailable }
}

// Representative widest strings per part, for measuring slots against every complication (doc 29 step 2).
const worstText = { time: '12:58 pm', weekday: 'Wed', day: '28', month: 'Sept', monthShort: 'Sept', hour: '23' } as const
/**
 * The worst-case content of a complication: every binding replaced by its widest value. Faces measure their slots with
 * this, in both orientations and at 75% and 100% zoom, so a real value never overflows.
 */
export function worstCaseComplication(manifest: ComplicationManifest, registry: WidgetRegistry): ResolvedComplication {
  const schemaOf = (ref: string): Schema | undefined => {
    const [alias = '', ...parts] = ref.split('.')
    let field: Schema | undefined = alias === '$settings'
      ? (() => { const s = own(manifest.settings, parts.shift() ?? ''); return s && settingType(s) })()
      : own(registry, own(manifest.inputs, alias)?.capability ?? '')?.report
    for (const part of parts) field = field?.type === 'object' ? own(field.properties, part) : undefined
    return field
  }
  const numeric = (field: Schema | undefined, digits: number) => {
    const width = field ? numberWidth(field, digits) : 6
    const whole = Math.max(1, width - (digits ? digits + 1 : 0))
    return '8'.repeat(whole) + (digits ? '.' + '8'.repeat(digits) : '')
  }
  const join = (parts: ComplicationText) => parts.map(item => {
    if (typeof item === 'string') return item
    const ref = 'ref' in item ? item.ref : item.value.ref
    const [scope, key = ''] = ref.split('.')
    if ('ref' in item) {
      if (scope === '$clock') return worstText[key as keyof typeof worstText] ?? ''
      const field = schemaOf(ref)
      if (field?.type === 'string') return field.enum ? field.enum.reduce((a, b) => characters(b) > characters(a) ? b : a) : 'W'.repeat(Math.min(field.maxLength, 64))
      return numeric(field, 0)
    }
    if (item.format === 'number') return numeric(scope === '$sun' ? undefined : schemaOf(ref), item.digits ?? 0)
    return worstText[item.format]
  }).join('')
  const shape = manifest.shape === 'text' ? 'text' : 'inline'
  const { content } = manifest
  const label = content.label && clip(join(content.label), complicationLimits.label)
  return {
    shape, ...(content.icon ? { icon: content.icon } : {}),
    text: clip(join(content.text), complicationLimits.text[shape]), ...(label ? { label } : {}),
    spoken: clip(join(content.spoken), complicationLimits.spoken), short: clip(join(content.short), complicationLimits.short), unavailable: false,
  }
}
