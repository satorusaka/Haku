import type { V3Node } from '@haku/contracts/v3'
import { localDay, read, type Scope, type V3Environment } from './model.ts'

type RepeatNode = Extract<V3Node,{type:'repeat'}>

/** The items a repeat shows: the days ahead when it asks for them, then its first `limit`; with the scale of those items. */
export function repeatedItems(node: RepeatNode, scope: Scope, env: V3Environment) {
  const values = read(node.source, scope)
  if (!Array.isArray(values)) return undefined
  const today = localDay(env.now, env)
  const items = (node.ahead ? values.filter(item => {
    const time = (item as {time?:unknown} | null)?.time
    const day = typeof time === 'string' ? localDay(time, env) : undefined
    return !!day && !!today && day > today
  }) : values).slice(0, node.limit)
  const numbers = (key: string | undefined) => key === undefined ? [] : items.map(item => (item as Record<string,unknown> | null)?.[key])
    .filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
  const lows = numbers(node.scale?.low), highs = numbers(node.scale?.high)
  return { items, list: { today, low: lows.length ? Math.min(...lows) : undefined, high: highs.length ? Math.max(...highs) : undefined } }
}
