import type { V3Expr, V3Node, V3FieldPredicate, V3Predicate } from './types.ts'

export function readBinding(expr: V3Expr | undefined, scope: Record<string, unknown>): unknown {
  if (typeof expr !== 'object') return expr
  let value: unknown = scope
  for (const key of expr.ref.split('.')) {
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, key)) return undefined
    value = (value as Record<string, unknown>)[key]
  }
  return value
}

function fieldMatches(condition: V3FieldPredicate, scope: Record<string, unknown>): boolean {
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

/** Whether a value is one of the words in a text: split on commas, semicolons and spaces, compared without case. */
export function isAmong(value: unknown, words: unknown): boolean {
  if (typeof value !== 'string' && typeof value !== 'number' || typeof words !== 'string') return false
  const wanted = String(value).trim().toLowerCase()
  return wanted !== '' && words.split(/[\s,;]+/).some(word => word.toLowerCase() === wanted)
}

export function conditionMatches(conditions: V3Predicate[] | undefined, scope: Record<string, unknown>) {
  return conditions?.every(condition => 'any' in condition
    ? condition.any.some(item => fieldMatches(item, scope)) : fieldMatches(condition, scope)) ?? true
}

export function rangeLimits(node: Extract<V3Node,{type:'range'}>, scope: Record<string, unknown>) {
  const min = node.limits?.min ? readBinding(node.limits.min, scope) : node.min
  const max = node.limits?.max ? readBinding(node.limits.max, scope) : node.max
  const step = node.limits?.step ? readBinding(node.limits.step, scope) : node.step
  if (typeof min !== 'number' || typeof max !== 'number' || typeof step !== 'number' ||
      !Number.isFinite(min) || !Number.isFinite(max) || !Number.isFinite(step) ||
      min < node.min || max > node.max || min >= max || step <= 0) return
  return { min,max,step }
}
