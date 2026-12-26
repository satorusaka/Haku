import { Fragment, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { WidgetNode } from '@haku/contracts/widgets'
import { itemScope, read, restOf, type Scope, type WidgetEnvironment } from './model.ts'
import { repeatedItems, repeatFitCount } from './repeat-model.ts'
import { layoutRect, observeResize, screenScale } from './measure.ts'

type RepeatNode = Extract<WidgetNode,{type:'repeat'}>
type SpanNode = Extract<WidgetNode,{type:'span'}>

/**
 * v2's Repeat (HAK-313): the first items of a list down a column, or across a row spread edge to edge. Unlike `columns`,
 * the count is the author's, never the width's; a daily forecast keeps only the days ahead. With `fill` the items share
 * the room equally, `separator` sits between them, and `fit` keeps as many whole items as the room holds (HAK-454).
 */
export function Repeat({node,scope,env,path,render}:{node:RepeatNode; scope:Scope; env:WidgetEnvironment; path:string
  render:(node:WidgetNode, scope:Scope, path:string)=>ReactNode}) {
  const [count,setCount] = useState(node.limit)
  const shown = repeatedItems(node, scope, env, node.fit ? count : node.limit)
  if (!shown?.items.length) return node.empty ? render(node.empty, scope, path + '/empty') : null
  const items = <Items node={node} shown={shown} scope={scope} env={env} path={path} render={render} count={node.fit ? count : shown.items.length} setCount={setCount}/>
  // Leading reads `$list.count` when the repeat counts (HAK-490).
  return node.leading ? <>{render(node.leading, node.count || node.sum ? {...scope, $list: shown.list} : scope, path + '/leading')}{items}</> : items
}

function Items({node,shown,scope,env,path,render,count,setCount}:{node:RepeatNode; shown:NonNullable<ReturnType<typeof repeatedItems>>; scope:Scope; env:WidgetEnvironment; path:string
  render:(node:WidgetNode, scope:Scope, path:string)=>ReactNode; count:number; setCount:(count:number)=>void}) {
  const box = useRef<HTMLDivElement>(null)
  const horizontal = node.axis === 'horizontal'
  const style = { gap: 'calc(' + (node.gap ?? 0) + ' * var(--u))', ...(node.columns ? { gridTemplateColumns: `repeat(${node.columns}, minmax(0, 1fr))`, columnGap: 'calc(14 * var(--u))' } : {}) } as CSSProperties
  const total = shown.items.length
  useLayoutEffect(() => {
    const element = box.current
    if (!node.fit || !element) return
    const measure = () => {
      // Every item at its own size first, then as many whole items as the room holds.
      element.dataset.measuring = ''
      const children = Array.from(element.children) as HTMLElement[]
      for (const child of children) child.hidden = false
      const scale = screenScale(element)
      const along = (el: Element) => { const r = layoutRect(el, scale); return horizontal ? r.width : r.height }
      const items = children.filter(child => child.classList.contains('hw-repeat-item')).map(along)
      const separator = children.find(child => child.classList.contains('hw-repeat-separator'))
      const gap = parseFloat(getComputedStyle(element)[horizontal ? 'columnGap' : 'rowGap']) / scale || 0
      delete element.dataset.measuring
      const room = along(element)
      const fits = repeatFitCount(items, room, gap, separator ? along(separator) : undefined, Boolean(node.fill))
      children.forEach(child => { child.hidden = Number(child.dataset.index) >= fits })
      setCount(fits)
    }
    measure()
    const disconnect = observeResize(element, measure)
    document.fonts?.addEventListener('loadingdone', measure)
    return () => { disconnect(); document.fonts?.removeEventListener('loadingdone', measure) }
  }, [node, total, horizontal, setCount])
  return <div className="hw-repeat" ref={box} data-path={path} data-axis={horizontal ? 'horizontal' : 'vertical'} data-justify={node.justify}
    data-columns={node.columns} data-fill={node.fill || node.fit || undefined} data-fit={node.fit || undefined} data-equal={node.fill || undefined} data-visible={Math.min(count, total)} style={style}>
    {shown.items.map(($item,$index) => <Fragment key={$index}>
      {$index > 0 && node.separator && <div className="hw-repeat-separator" data-index={$index} hidden={node.fit && $index >= count} aria-hidden>
        {render(node.separator, scope, path + '/separator')}
      </div>}
      <div className="hw-repeat-item" data-index={$index} hidden={node.fit && $index >= count}>
        {render(node.item, {...itemScope(node.source, scope), $item, $index, $list: shown.list}, path + '/item')}
      </div>
    </Fragment>)}
    {node.remainder && shown.rest.length > 0 && <div className="hw-repeat-more">
      {render(node.remainder, {...scope, $list: restOf(shown.rest, env, shown.list.today, shown.zone)}, path + '/remainder')}
    </div>}
  </div>
}

/** v2's span bar (HAK-313): `from` to `to` on a track from `min` to `max`; an empty track while any of them is unknown. */
export function Span({node,scope,common}:{node:SpanNode; scope:Scope; common:Record<string,unknown>}) {
  const number = (ref: SpanNode['from']) => { const value = read(ref, scope); return typeof value === 'number' && Number.isFinite(value) ? value : undefined }
  const [min, max, from, to] = [number(node.min), number(node.max), number(node.from), number(node.to)]
  if (min === undefined || max === undefined || from === undefined || to === undefined)
    return <span {...common} className="hw-span" data-empty="" aria-hidden/>
  const range = max - min || 1
  const start = Math.min(100, Math.max(0, (Math.min(from, to) - min) / range * 100))
  const end = Math.min(100, Math.max(start, (Math.max(from, to) - min) / range * 100))
  return <span {...common} className="hw-span" role="meter" aria-valuenow={to} aria-valuemin={min} aria-valuemax={max} aria-valuetext={`${from} to ${to}`}>
    <span style={{ left: start + '%', width: end - start + '%' }}/>
  </span>
}
