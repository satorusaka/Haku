// Evaluates version 2 expressions (ADR-031) against live inputs, settings and repeat items.
// The set is fixed and bounded by the validator; nothing here runs author code.
import { calendarDays, dateFormat, wallClock } from './formats.ts'
import { v2ListItemChoice, v2RepeatItemSetting, v2SettingDefaults, type V2Expression, type V2IconName, type V2WidgetPackage } from '@haku/contracts'

export type InputState = { availability: 'ready' | 'stale' | 'unavailable'; value: unknown }
export type Scope = {
  inputs: Record<string, InputState | undefined>
  settings: Record<string, unknown>
  item?: unknown
  /** When the repeat walks a list setting: the item's label, and the icon of its fixed choice. */
  itemLabel?: string
  itemIcon?: V2IconName
  index?: number
  now: Date
  /** The household's language with its clock folded in (ADR-040); the browser's when absent. */
  locale?: string
  /** The clock a Time shows when its widget leaves it to the household, when the household or its language says. */
  hourCycle?: 'h23' | 'h12'
  /** The household's time zone; the device's when absent. */
  timeZone?: string
  /** The widget's status while it has one, such as Sending or Rejected. */
  status?: string
}

/** A widget's setting values: the manifest's declared defaults, overridden by what the instance sets. */
export function settingValues(manifest: Pick<V2WidgetPackage, 'settings'>, overrides: Record<string, unknown>): Record<string, unknown> {
  return { ...v2SettingDefaults(manifest.settings), ...overrides }
}

export type Value = string | number | boolean | null | unknown[] | Record<string, unknown>

function read(path: string, scope: Scope): Value {
  const [root = '', ...fields] = path.split('.')
  let current: unknown
  if (root === 'setting') return (scope.settings[fields[0] ?? ''] ?? null) as Value
  if (root === 'status') return scope.status ?? null
  if (root === 'item') {
    if (fields.length === 1 && fields[0] === 'label' && scope.itemLabel !== undefined) return scope.itemLabel
    current = scope.item
  }
  else if (root === 'index') return scope.index ?? null
  else {
    const input = scope.inputs[root]
    if (!input || input.availability === 'unavailable') return null
    current = input.value
  }
  for (const field of root === 'item' ? fields : fields) {
    if (current === null || typeof current !== 'object') return null
    current = (current as Record<string, unknown>)[field]
  }
  return current === undefined ? null : current as Value
}

/** One repeated item: its value, its place after filtering, and the label and icon its list setting's choice gives it. */
export type RepeatEntry = { item: unknown; index: number; itemLabel?: string; itemIcon?: V2IconName }

/** What a repeat draws: the items, kept where `where` holds with the item in scope, then capped at the limit. */
export function repeatEntries(node: { items: V2Expression; where?: V2Expression; limit: number }, manifest: Pick<V2WidgetPackage, 'settings'>, scope: Scope): RepeatEntry[] {
  const value = evaluate(node.items, scope)
  if (!Array.isArray(value)) return []
  const setting = v2RepeatItemSetting(node.items)
  const declaration = setting !== null && Object.hasOwn(manifest.settings, setting) ? manifest.settings[setting] : undefined
  const entries: RepeatEntry[] = []
  for (const item of value) {
    if (entries.length === node.limit) break
    const choice = v2ListItemChoice(declaration, item)
    const entry: RepeatEntry = { item, index: entries.length, itemLabel: choice?.label, itemIcon: choice?.icon }
    if (node.where === undefined || truthy(evaluate(node.where, { ...scope, item, index: entry.index, itemLabel: entry.itemLabel, itemIcon: entry.itemIcon }))) entries.push(entry)
  }
  return entries
}

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)

export function evaluate(expr: V2Expression | undefined, scope: Scope): Value {
  if (expr === undefined) return null
  if (expr === null || typeof expr !== 'object') return expr
  if ('bind' in expr) return read(expr.bind, scope)
  switch (expr.op) {
    case 'compare': {
      const [a, b] = expr.args.map(arg => evaluate(arg, scope))
      if (expr.cmp === 'eq') return a === b
      if (expr.cmp === 'ne') return a !== b
      if (!isNumber(a) || !isNumber(b)) return false
      return expr.cmp === 'gt' ? a > b : expr.cmp === 'gte' ? a >= b : expr.cmp === 'lt' ? a < b : a <= b
    }
    case 'and': return expr.args.every(arg => truthy(evaluate(arg, scope)))
    case 'or': return expr.args.some(arg => truthy(evaluate(arg, scope)))
    case 'not': return !truthy(evaluate(expr.arg, scope))
    case 'default': {
      const value = evaluate(expr.args[0], scope)
      return value === null || value === '' ? evaluate(expr.args[1], scope) : value
    }
    case 'join': return expr.args.map(arg => evaluate(arg, scope))
      .filter(value => value !== null && value !== '' && typeof value !== 'object').join(expr.separator)
    case 'min': case 'max': {
      const all = evaluate(expr.list, scope)
      if (!Array.isArray(all)) return null
      // where and limit keep part of the list first, as a repeat does: the days a list shows.
      const kept = expr.where === undefined ? all : all.filter((entry, index) => truthy(evaluate(expr.where, { ...scope, item: entry, index })))
      const list = expr.limit === undefined ? kept : kept.slice(0, expr.limit)
      const numbers = list.map(entry => expr.field ? (entry && typeof entry === 'object' ? (entry as Record<string, unknown>)[expr.field] : null) : entry)
        .filter(isNumber)
      return numbers.length ? (expr.op === 'min' ? Math.min(...numbers) : Math.max(...numbers)) : null
    }
    case 'includes': {
      const list = evaluate(expr.list, scope)
      return Array.isArray(list) && list.includes(evaluate(expr.value, scope))
    }
    case 'match': {
      const value = evaluate(expr.value, scope)
      const key = value === null || typeof value === 'object' ? undefined : String(value)
      return key !== undefined && Object.hasOwn(expr.cases, key) ? expr.cases[key] ?? null : expr.otherwise ?? null
    }
    case 'clamp': {
      const value = evaluate(expr.value, scope)
      return isNumber(value) ? Math.min(expr.max, Math.max(expr.min, value)) : null
    }
    case 'scale': {
      const value = evaluate(expr.value, scope)
      if (!isNumber(value)) return null
      const [low, high] = expr.domain
      const t = Math.min(1, Math.max(0, (value - low) / (high - low)))
      return Math.min(expr.steps - 1, Math.floor(t * expr.steps))
    }
    case 'format': return format(evaluate(expr.value, scope), expr, scope)
  }
}

export function truthy(value: Value) {
  return value !== null && value !== false && value !== 0 && value !== ''
}

function format(value: Value, expr: Extract<V2Expression, { op: 'format' }>, scope: Scope): string | number | null {
  if (value === null) return null
  const locale = scope.locale
  const zone = scope.timeZone
  const dates = (options: Intl.DateTimeFormatOptions) => dateFormat(locale, zone, options)
  const precision = expr.digits === undefined ? null : evaluate(expr.digits, scope)
  const digits = typeof precision === 'number' && Number.isInteger(precision) && precision >= 0 && precision <= 6 ? precision : undefined
  // A bare degree sign or percent sign sits against the number (24.0°); other units take a space (21 km/h).
  const unit = expr.unit ? (expr.unit === '°' || expr.unit === '%' ? expr.unit : ` ${expr.unit}`) : ''
  switch (expr.style) {
    case 'number': {
      if (!isNumber(value)) return null
      const text = new Intl.NumberFormat(locale, { maximumFractionDigits: digits ?? 1, minimumFractionDigits: digits ?? 0 }).format(value)
      return padded(text, expr.pad) + unit
    }
    // Percent values are 0–100, as capabilities report them (for example a light's level).
    case 'percent':
      return isNumber(value) ? `${new Intl.NumberFormat(locale, { maximumFractionDigits: digits ?? 0 }).format(value)}%` : null
    case 'capitalize':
      return typeof value === 'string' ? value.charAt(0).toLocaleUpperCase(locale) + value.slice(1) : null
    case 'duration': {
      if (!isNumber(value)) return null
      const total = Math.max(0, Math.round(value))
      const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60
      return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`
    }
    case 'date': case 'time': case 'hour': case 'hourOfDay': case 'relative': case 'minutes': case 'elapsed': case 'day': case 'weekday': case 'dayOffset': {
      const date = typeof value === 'string' || isNumber(value) ? new Date(value) : null
      if (!date || Number.isNaN(date.getTime())) return null
      if (expr.style === 'day' || expr.style === 'dayOffset') {
        // Calendar days where the household is, so a day runs midnight to midnight in its time zone.
        const offset = calendarDays(scope.now, date, zone)
        if (expr.style === 'dayOffset') return offset
        if (offset === 0 || offset === 1) {
          const word = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(offset, 'day')
          return word.charAt(0).toLocaleUpperCase(locale) + word.slice(1)
        }
        return dates({ weekday: 'short', day: 'numeric', month: 'short' }).format(date)
      }
      if (expr.style === 'minutes') {
        const left = (date.getTime() - scope.now.getTime()) / 60000
        return padded(String(Math.max(0, expr.round === 'down' ? Math.floor(left) : Math.ceil(left))), expr.pad)
      }
      if (expr.style === 'elapsed') {
        // Whole minutes under an hour, whole hours under a day, then days, in the locale's short units: "Open · 12 min".
        const minutes = Math.max(0, Math.floor((scope.now.getTime() - date.getTime()) / 60000))
        const [amount, unitName] = minutes < 60 ? [minutes, 'minute'] : minutes < 1440 ? [Math.floor(minutes / 60), 'hour'] : [Math.floor(minutes / 1440), 'day']
        return new Intl.NumberFormat(locale, { style: 'unit', unit: unitName, unitDisplay: unitName === 'day' ? 'long' : 'short' }).format(amount)
      }
      if (expr.style === 'weekday') return dates({ weekday: 'short' }).format(date)
      if (expr.style === 'date') return dates({ weekday: 'short', day: 'numeric', month: 'short' }).format(date)
      if (expr.style === 'time') return dates({ hour: 'numeric', minute: '2-digit' }).format(date)
      if (expr.style === 'hourOfDay') {
        // The hour on the locale's clock: 8 AM on a 12-hour clock, 08:00 on a 24-hour one.
        const clock = dates({ hour: 'numeric' })
        if (!clock.resolvedOptions().hour12) return `${String(wallClock(date, zone).hour).padStart(2, '0')}:00`
        return padded(clock.format(date), expr.pad)
      }
      if (expr.style === 'hour') {
        // The hour as two digits, without a period, on the locale's clock: 08 or 20 on a 24-hour clock, 08 on a 12-hour one.
        const h12 = dates({ hour: 'numeric' }).resolvedOptions().hour12
        const hour = wallClock(date, zone).hour
        return String(h12 ? hour % 12 || 12 : hour).padStart(2, '0')
      }
      const seconds = (date.getTime() - scope.now.getTime()) / 1000
      const units: [Intl.RelativeTimeFormatUnit, number][] = [['day', 86400], ['hour', 3600], ['minute', 60], ['second', 1]]
      const [unitName, size] = units.find(([, s]) => Math.abs(seconds) >= s) ?? ['second', 1]
      return new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(Math.round(seconds / size), unitName)
    }
  }
}

/** pad: 2 puts a figure space before a one-digit number at the start of the text (7 → " 7", "8 AM" → " 8 AM"). */
function padded(text: string, pad: 2 | undefined) {
  return pad === 2 && /^\d(?!\d)/.test(text) ? `\u2007${text}` : text
}

/** Text for a value node or a text node: null and objects show as an em dash. */
export function display(value: unknown): string {
  if (value === null) return '—'
  if (typeof value === 'boolean') return value ? 'On' : 'Off'
  if (typeof value === 'number') return Number.isInteger(value) ? String(value) : value.toFixed(1)
  if (typeof value === 'string') return value || '—'
  return '—'
}
