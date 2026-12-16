import type { CSSProperties, ReactNode } from 'react'
import type { V3Node } from '@haku/contracts/v3'
import { read, type Scope, type V3Environment } from './model.ts'
import { repeatedItems } from './repeat-model.ts'

type RepeatNode = Extract<V3Node,{type:'repeat'}>
type SpanNode = Extract<V3Node,{type:'span'}>

/**
 * v2's Repeat (HAK-313): the first items of a list down a column, or across a row spread edge to edge. Unlike `columns`,
 * the count is the author's, never the width's; a daily forecast keeps only the days ahead.
 */
export function Repeat({node,scope,env,path,render}:{node:RepeatNode; scope:Scope; env:V3Environment; path:string
  render:(node:V3Node, scope:Scope, path:string)=>ReactNode}) {
  const shown = repeatedItems(node, scope, env)
  if (!shown?.items.length) return node.empty ? render(node.empty, scope, path + '/empty') : null
  const items = <Items node={node} shown={shown} scope={scope} path={path} render={render}/>
  return node.leading ? <>{render(node.leading, scope, path + '/leading')}{items}</> : items
}

function Items({node,shown,scope,path,render}:{node:RepeatNode; shown:NonNullable<ReturnType<typeof repeatedItems>>; scope:Scope; path:string
  render:(node:V3Node, scope:Scope, path:string)=>ReactNode}) {
  const horizontal = node.axis === 'horizontal'
  const style = { gap: 'calc(' + (node.gap ?? 0) + ' * var(--u))' } as CSSProperties
  return <div className="hv3-repeat" data-path={path} data-axis={horizontal ? 'horizontal' : 'vertical'} data-justify={node.justify}
    data-fill={node.fill || undefined} data-visible={shown.items.length} style={style}>
    {shown.items.map(($item,$index) => <div className="hv3-repeat-item" key={$index}>
      {render(node.item, {...scope, $item, $index, $list: shown.list}, path + '/item')}
    </div>)}
  </div>
}

/** v2's span bar (HAK-313): `from` to `to` on a track from `min` to `max`; an empty track while any of them is unknown. */
export function Span({node,scope,common}:{node:SpanNode; scope:Scope; common:Record<string,unknown>}) {
  const number = (ref: SpanNode['from']) => { const value = read(ref, scope); return typeof value === 'number' && Number.isFinite(value) ? value : undefined }
  const [min, max, from, to] = [number(node.min), number(node.max), number(node.from), number(node.to)]
  if (min === undefined || max === undefined || from === undefined || to === undefined)
    return <span {...common} className="hv3-span" data-empty="" aria-hidden/>
  const range = max - min || 1
  const start = Math.min(100, Math.max(0, (Math.min(from, to) - min) / range * 100))
  const end = Math.min(100, Math.max(start, (Math.max(from, to) - min) / range * 100))
  return <span {...common} className="hv3-span" role="meter" aria-valuenow={to} aria-valuemin={min} aria-valuemax={max} aria-valuetext={`${from} to ${to}`}>
    <span style={{ left: start + '%', width: end - start + '%' }}/>
  </span>
}
