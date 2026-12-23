import type { WidgetExpr, WidgetNode, WidgetFieldPredicate, WidgetPredicate } from './types.ts'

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
  return condition.not ? actual !== condition.equals : actual === condition.equals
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
