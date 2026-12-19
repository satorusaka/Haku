import type { V3Node } from '@haku/contracts/v3'
import { localDay, read, type Scope, type V3Environment } from './model.ts'

type RepeatNode = Extract<V3Node,{type:'repeat'}>

/**
 * The items a repeat shows: the days ahead when it asks for them, then its first `limit`; with the scale of the first
 * `shown` of them, the ones a fitting list has room for (HAK-454).
 */
export function repeatedItems(node: RepeatNode, scope: Scope, env: V3Environment, shown = node.limit) {
  const values = read(node.source, scope)
  if (!Array.isArray(values)) return undefined
  const today = localDay(env.now, env)
  const items = (node.ahead ? values.filter(item => {
    const time = (item as {time?:unknown} | null)?.time
    const day = typeof time === 'string' ? localDay(time, env) : undefined
    return !!day && !!today && day > today
  }) : values).slice(0, node.limit)
  const numbers = (key: string | undefined) => key === undefined ? [] : items.slice(0, Math.max(1, shown)).map(item => (item as Record<string,unknown> | null)?.[key])
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
  const lows = numbers(node.scale?.low), highs = numbers(node.scale?.high)
  return { items, list: { today, low: lows.length ? Math.min(...lows) : undefined, high: highs.length ? Math.max(...highs) : undefined } }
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
