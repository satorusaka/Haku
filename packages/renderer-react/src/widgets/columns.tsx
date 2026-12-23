import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { WidgetNode } from '@haku/contracts/widgets'
import { columnCount, itemScope, localDay, read, zoned, type Scope, type WidgetEnvironment } from './model.ts'
import { layoutRect } from './measure.ts'

type ColumnsNode = Extract<WidgetNode,{type:'columns'}>
type Props = { node:ColumnsNode; scope:Scope; env:WidgetEnvironment; path:string; render:(node:WidgetNode, scope:Scope, path:string)=>ReactNode }

/**
 * Items side by side, earliest first (HAK-296). The count follows the box width only, so a column never reflows when a
 * value changes; columns that don't fit are left off.
 */
export function Columns({node,scope,env,path,render}:Props) {
  const root = useRef<HTMLDivElement>(null)
  const values = read(node.source,scope)
  const there = zoned(node.source,scope,env)
  const today = localDay(env.now, there)
  const items = Array.isArray(values) ? (node.ahead ? values.filter(item => {
    const time = (item as {time?:unknown} | null)?.time
    const day = typeof time === 'string' ? localDay(time, there) : undefined
    return !!day && !!today && day > today
  }) : values).slice(0,node.limit) : undefined
  const scale = env.zoom / 100
  const minimum = node.minWidth * scale, gap = (node.gap ?? 0) * scale
  const [width,setWidth] = useState<number>()
  useLayoutEffect(() => {
    const box = root.current
    if (!box) return
    const measure = () => setWidth(layoutRect(box).width)
    measure()
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : undefined
    observer?.observe(box)
    return () => observer?.disconnect()
  },[])
  if (!items) return <span role="status">Unavailable</span>
  const count = width === undefined ? items.length : Math.min(items.length, columnCount(width,minimum,gap,node.limit))
  return <div className="hw-columns" ref={root} data-path={path} data-visible={count} data-total={items.length}
    style={{gap, gridTemplateColumns:`repeat(${Math.max(count,1)}, minmax(0, 1fr))`}}>
    {items.slice(0,count).map(($item,$index)=><div className="hw-columns-cell" key={$index}>
      {render(node.item,{...itemScope(node.source,scope),$item,$index},path+'/item')}
    </div>)}
  </div>
}
