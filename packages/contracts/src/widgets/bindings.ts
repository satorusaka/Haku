import type { WidgetExpr, WidgetNode, WidgetFieldPredicate, WidgetPredicate, WidgetRef } from './types.ts'
import { addDays } from './calendar.ts'
import { localDate } from './sun.ts'

export function readBinding(expr: WidgetExpr | undefined, scope: Record<string, unknown>): unknown {
  if (typeof expr !== 'object') return expr
  let value: unknown = scope
  for (const key of expr.ref.split('.')) {
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, key)) return undefined
    value = (value as Record<string, unknown>)[key]
  }
  return value
}

function fieldMatches(condition: WidgetFieldPredicate, scope: Record<string, unknown>): boolean {
  const actual = readBinding(condition.field, scope)
  if ('present' in condition) return (actual !== null && actual !== undefined) === condition.present
  if ('includes' in condition) return Array.isArray(actual) && actual.includes(condition.includes)
  if ('among' in condition) {
    const holds = isAmong(actual, readBinding(condition.among, scope))
    return condition.not ? !holds : holds
  }
  if ('above' in condition || 'below' in condition) {
    const bound = 'above' in condition ? condition.above : condition.below
    const limit = typeof bound === 'number' ? bound : readBinding(bound, scope)
    const holds = typeof actual === 'number' && typeof limit === 'number' && ('above' in condition ? actual > limit : actual < limit)
    return condition.not ? !holds : holds
  }
  if ('after' in condition || 'before' in condition) {
    const other = 'after' in condition ? condition.after : condition.before
    const order = compareTimes(actual, readBinding(other, scope), zoneOf(condition.field, scope) ?? zoneOf(other, scope))
    const holds = order !== undefined && ('after' in condition ? order > 0 : order < 0)
    return condition.not ? !holds : holds
  }
  if ('days' in condition) {
    const holds = withinDays(actual, typeof condition.days === 'number' ? condition.days : readBinding(condition.days, scope),
      readBinding({ ref: '$clock.now' }, scope), zoneOf(condition.field, scope))
    return condition.not ? !holds : holds
  }
  return condition.not ? actual !== condition.equals : actual === condition.equals
}

/** Whether a time's day is over or among the next `days` days. A missing one is by any day, as in a list. */
function withinDays(time: unknown, days: unknown, now: unknown, zone = 'UTC'): boolean {
  if (typeof time !== 'string' || typeof days !== 'number' || days <= 0 || typeof now !== 'string') return true
  try {
    return (wholeDay.test(time) ? time : localDate(Date.parse(time), zone)) < addDays(localDate(Date.parse(now), zone), days)
  } catch { return true }
}

const wholeDay = /^\d{4}-\d{2}-\d{2}$/

/** The time zone a field's whole days are in: its report's own, such as a calendar's, or else the household's. */
export function zoneOf(field: WidgetRef, scope: Record<string, unknown>): string | undefined {
  const alias = field.ref.split('.')[0]!
  if (alias.startsWith('$') && alias !== '$item' && alias !== '$pick') return
  const zoneIn = (value: unknown) => {
    const zone = (value as { timeZone?: unknown } | null | undefined)?.timeZone
    return typeof zone === 'string' ? zone : undefined
  }
  // A complication's pick carries the zone of the report it comes from (HAK-792).
  const own = alias === '$item' ? zoneIn({ timeZone: scope.$zone })
    : alias === '$pick' ? zoneIn(readBinding({ ref: field.ref.split('.').slice(0, 2).join('.') }, scope)) : zoneIn(scope[alias])
  return own ?? zoneIn(scope.$env)
}

/** Below 0 when `a` is earlier than `b`, above 0 when later, undefined when either is no time. A whole day is its midnight in `timeZone`. */
function compareTimes(a: unknown, b: unknown, timeZone = 'UTC'): number | undefined {
  if (typeof a !== 'string' || typeof b !== 'string') return
  const from = Date.parse(a), to = Date.parse(b)
  if (!Number.isFinite(from) || !Number.isFinite(to)) return
  if (wholeDay.test(a) === wholeDay.test(b)) return from - to
  // A day has begun once the other time falls on it, so days compare without working out when midnight was.
  try { return wholeDay.test(a) ? (a > localDate(to, timeZone) ? 1 : -1) : (b > localDate(from, timeZone) ? -1 : 1) } catch { return }
}

/**
 * Whether a value is one of the words in a text (split on commas, semicolons and spaces) or one of a list setting's
 * items (HAK-388), compared without case.
 */
export function isAmong(value: unknown, words: unknown): boolean {
  return amongIndex(value, words) >= 0
}

/** Where the value sits among the words or items, or -1. */
export function amongIndex(value: unknown, words: unknown): number {
  if (typeof value !== 'string' && typeof value !== 'number') return -1
  const list = typeof words === 'string' ? words.split(/[\s,;]+/) : Array.isArray(words) ? words.filter(word => typeof word === 'string') : undefined
  const wanted = String(value).trim().toLowerCase()
  if (!list || wanted === '') return -1
  return list.findIndex(word => word.toLowerCase() === wanted)
}

/**
 * Where a pinned row goes among the pinned ones: by its place in the first `among` list or text it matched (HAK-388),
 * so favourites keep the Owner's order. Rows with no such place keep theirs.
 */
export function pinRank(conditions: WidgetPredicate[] | undefined, scope: Record<string, unknown>): number {
  for (const condition of conditions ?? []) {
    const items = 'any' in condition ? condition.any : [condition]
    for (const item of items) {
      if (!('among' in item) || item.not) continue
      const index = amongIndex(readBinding(item.field, scope), readBinding(item.among, scope))
      if (index >= 0) return index
    }
  }
  return Number.MAX_SAFE_INTEGER
}

export function conditionMatches(conditions: WidgetPredicate[] | undefined, scope: Record<string, unknown>) {
  return conditions?.every(condition => 'any' in condition
    ? condition.any.some(item => fieldMatches(item, scope)) : fieldMatches(condition, scope)) ?? true
}

export function rangeLimits(node: Extract<WidgetNode,{type:'range'}>, scope: Record<string, unknown>) {
  const min = node.limits?.min ? readBinding(node.limits.min, scope) : node.min
  const max = node.limits?.max ? readBinding(node.limits.max, scope) : node.max
  const step = node.limits?.step ? readBinding(node.limits.step, scope) : node.step
  if (typeof min !== 'number' || typeof max !== 'number' || typeof step !== 'number' ||
      !Number.isFinite(min) || !Number.isFinite(max) || !Number.isFinite(step) ||
      min < node.min || max > node.max || min >= max || step <= 0) return
  return { min,max,step }
}
