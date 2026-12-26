import { conditionMatches, type WidgetNode } from '@haku/contracts/widgets'
import { itemScope, localDay, read, zoned, type Scope, type WidgetEnvironment } from './model.ts'

type RepeatNode = Extract<WidgetNode,{type:'repeat'}>

/**
 * The items a repeat shows: the days ahead when it asks for them, then its first `limit`; with the scale of the first
 * `shown` of them, the ones a fitting list has room for (HAK-454).
 */
export function repeatedItems(node: RepeatNode, scope: Scope, host: WidgetEnvironment, shown = node.limit) {
  const env = zoned(node.source, scope, host)
  const all = read(node.source, scope)
  if (!Array.isArray(all)) return undefined
  const inside = itemScope(node.source, scope)
  const values = node.filter ? all.filter(($item, $index) => conditionMatches(node.filter, { ...inside, $item, $index })) : all
  const today = localDay(env.now, env)
  const ahead = node.ahead ? values.filter(item => {
    const time = (item as {time?:unknown} | null)?.time
    const day = typeof time === 'string' ? localDay(time, env) : undefined
    return !!day && !!today && day > today
  }) : values
  const ordered = sorted(node, ahead, scope)
  const seen = new Set<unknown>()
  const offered = node.distinct === undefined ? ordered : ordered.filter(item => {
    const value = (item as Record<string,unknown> | null)?.[node.distinct!]
    return value !== null && value !== undefined && !seen.has(value) && !!seen.add(value)
  })
  const items = offered.slice(0, node.limit)
  const numbers = (key: string | undefined) => key === undefined ? [] : items.slice(0, Math.max(1, shown)).map(item => (item as Record<string,unknown> | null)?.[key])
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
  const lows = numbers(node.scale?.low), highs = numbers(node.scale?.high)
  // Counts and sums read the whole list, not only the items shown (HAK-490).
  const summary = node.count || node.sum ? listSummary(node, ordered, scope) : {}
  return { items, rest: offered.slice(node.limit), zone: inside.$zone, list: { today, low: lows.length ? Math.min(...lows) : undefined, high: highs.length ? Math.max(...highs) : undefined, ...summary } }
}

function listSummary(node: RepeatNode, items: unknown[], scope: Scope) {
  const count = node.count ? items.filter(($item, $index) => conditionMatches(node.count, { ...scope, $item, $index })).length : items.length
  if (!node.sum) return { count }
  const values = items.map(item => (item as Record<string, unknown> | null)?.[node.sum!]).filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
  const total = values.length ? Number(values.reduce((a, b) => a + b, 0).toPrecision(12)) : undefined
  return { count, total, mean: total === undefined ? undefined : Number((total / values.length).toPrecision(12)) }
}

/** The items in the repeat's `sort` order (HAK-490): by a numeric field, items without a number after the rest. */
function sorted(node: RepeatNode, values: unknown[], scope: Scope): unknown[] {
  if (!node.sort) return values
  const order = typeof node.sort.order === 'string' ? node.sort.order : read(node.sort.order, scope)
  if (order !== 'ascending' && order !== 'descending') return values
  const key = node.sort.by, sign = order === 'ascending' ? 1 : -1
  const number = (item: unknown) => { const value = (item as Record<string, unknown> | null)?.[key]; return typeof value === 'number' && Number.isFinite(value) ? value : undefined }
  return values.map((item, index) => ({ item, index, value: number(item) })).sort((a, b) =>
    a.value === undefined || b.value === undefined ? (a.value === undefined ? 1 : 0) - (b.value === undefined ? 1 : 0) || a.index - b.index
      : sign * (a.value - b.value) || a.index - b.index).map(entry => entry.item)
}

/**
 * How many whole items fit `room` along the list (HAK-454): item sizes in order, the gap between neighbours, and the
 * separator's size when there is one (it sits between two gaps). With `equal` (a filling list) every item gets the same
 * share, so each shown item needs as much room as the largest of them. At least one, so a list too small says so as
 * overflow.
 */
export function repeatFitCount(items: number[], room: number, gap: number, separator?: number, equal = false) {
  const between = separator === undefined ? gap : separator + 2 * gap
  let used = 0, count = 0, largest = 0
  for (const size of items) {
    largest = Math.max(largest, size)
    const next = equal ? (count + 1) * largest + count * between : used + (count ? between : 0) + size
    // Hosts measure the room in whole px while items keep fractions: a shortfall under one pixel is rounding.
    if (next > room + 1) break
    used = next; count++
  }
  return Math.max(1, count)
}
