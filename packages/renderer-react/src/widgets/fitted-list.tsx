import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { WidgetNode } from '@haku/contracts/widgets'
import { entries, fitPrefix, itemScope, localDay, motionLevel, moreText, read, type Scope, type WidgetEnvironment } from './model.ts'
import { usePrefersReducedMotion } from './media.tsx'
import { useMotionHost } from './motion.tsx'
import { ScrollingList } from './scrolling-list.tsx'
import { PagedList } from './paged-list.tsx'
import { useLinger, useRowMotion } from './row-motion.ts'
import { layoutRect, observeResize, screenScale } from './measure.ts'

type ListNode = Extract<WidgetNode,{type:'fitList'}>
/** What a row's buttons read as `$row` (HAK-616): the row's key and the id of its element. */
export type ListRow = { key:string; id:string }
type Props = {
  node:ListNode
  scope:Scope
  env:WidgetEnvironment
  path:string
  complete:boolean
  /** Civil date after the last day the list answers for: later items are outside its range. */
  until?:string
  render:(node:WidgetNode, scope:Scope, path:string)=>ReactNode
  /** The tile takes input, so a paged list's arrows work. */
  live?:boolean
}

/** The id of a keyed row's element, which describes its buttons. */
export const rowId = (row:Scope) => (row.$row as ListRow | undefined)?.id

export function FittedList({node,scope,env,path,complete,until,render,live}:Props) {
  const root = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLDivElement>(null)
  // HAK-347: a list that scrolls loops its rows at full motion; otherwise it fits them as usual.
  const { level } = useMotionHost()
  const reduced = usePrefersReducedMotion()
  const scrolls = node.overflow === 'scroll' && level === 'full' && !reduced
  const footer = useRef<HTMLDivElement>(null)
  const today = localDay(env.now,env)
  const listScope = {...scope,$list:{today}}
  const available = Array.isArray(read(node.source,scope))
  const inRange = ({row}:{row:Scope}) => {
    if (!until) return true
    const start = (row.$item as {start?:unknown} | undefined)?.start
    const day = typeof start === 'string' ? localDay(start,env) : undefined
    return !day || day < until
  }
  const matching = entries(node,listScope,env).filter(inRange)
  // Rows that stopped matching stay a moment, in the place they have among all rows.
  const all = node.linger && node.key ? entries({...node,filter:undefined},listScope,env).filter(inRange) : matching
  const keyOf = ({row}:{row:Scope}) => String(node.key && read(node.key,row))
  const keys = node.linger && node.key ? matching.map(keyOf) : []
  const staying = useLinger(keys, node.linger && node.key ? all.map(keyOf) : [], node.linger)
  const rows = staying.size ? all.filter(entry => staying.has(keyOf(entry)) || keys.includes(keyOf(entry))) : matching
  // A keyed row keeps its element, and its buttons their state, wherever it moves in the list.
  const listId = useId()
  const seen = new Map<string,number>()
  const keyed = rows.slice(0,node.limit).map((entry,index) => {
    const own = node.key && read(node.key,entry.row)
    if (typeof own !== 'string' && typeof own !== 'number') return {...entry,id:String(index)}
    // Rows of several resources (HAK-672) may share a key, such as a container of the same name on two servers.
    const of = (entry.row.$item as {entry?:{key?:unknown}} | undefined)?.entry?.key
    const key = String(own), whole = typeof of === 'string' ? of+' '+key : key, count = seen.get(whole) ?? 0
    seen.set(whole,count+1)
    const id = count ? whole+' '+count : whole
    return {...entry,id,row:{...entry.row,$row:{key,id:listId+encodeURIComponent(id)} satisfies ListRow}}
  })
  const limit = Math.min(rows.length,node.limit)
  const empty = complete && rows.length === 0
  const [fit,setFit] = useState({count:limit,compact:false,remaining:null as number|null,overflow:false})
  const {count,compact,remaining,overflow} = fit
  const japanese = env.locale.startsWith('ja')
  const more = remaining === null
    ? (japanese ? '一部のみ表示' : rows.length > count ? 'More items' : 'Coverage incomplete')
    : moreText(remaining,env.locale)
  // The widget's own line (HAK-706). While it is measured it stands for at least one row, so its room is always kept.
  const zone = itemScope(node.source,scope).$zone
  const rest = node.remainder && !overflow ? {...scope,$list:{today,timeZone:zone,text:more,
    remaining:remaining === null ? null : Math.max(1,remaining),rest:rows.slice(count).map(({row})=>row.$item)}} : undefined
  useLayoutEffect(() => {
    const box = root.current
    const foot = footer.current
    if (!box || !foot) return
    function measure() {
      if (!box || !foot) return
      const items = Array.from(box.querySelectorAll<HTMLElement>(':scope > .hw-entry:not([data-leaving])'))
      for (const item of items) item.hidden = false
      foot.hidden = false
      if (node.flow === 'wrap') { measureWrap(box,items,foot); return }
      // In the tile's own px, so a tile scaled on screen fits as many rows as it would on a display.
      const scale = screenScale(box)
      const tall = (element: Element | null | undefined) => element ? layoutRect(element, scale).height : 0
      const reserved = node.remainder === false ? 0 : tall(foot)
      // The compact version also drops the empty-day note under the leading heading, so measure that heading per version.
      let height = 0
      const measureVariant = (compact:boolean) => {
        box.dataset.compact = String(compact)
        height = tall(box) - tall(heading.current)
        return {...fitPrefix(items.map(tall),
          height,reserved,rows.length,complete),compact}
      }
      const rich = measureVariant(false)
      const minimal = rich.count < limit ? measureVariant(true) : rich
      const selected = minimal.count > rich.count ? minimal : rich
      box.dataset.compact = String(selected.compact)
      Object.assign(box.dataset,{
        compact:String(selected.compact),available:String(tall(box) - tall(heading.current)),
        footer:String(reserved),richCount:String(rich.count),minimalCount:String(minimal.count),
        remaining:String(selected.remaining ?? 'unknown'),
      })
      items.forEach((item,index)=>{item.hidden = index >= selected.count})
      foot.hidden = node.remainder === false || selected.remaining === 0
      setFit(old => old.count === selected.count && old.remaining === selected.remaining &&
        old.compact === selected.compact && old.overflow === selected.overflow ? old : selected)
    }
    // Items that wrap: as many as fit with the "N more" after them, by where each one lands.
    function measureWrap(box:HTMLElement,items:HTMLElement[],foot:HTMLElement) {
      const bottom = box.clientHeight + 0.5
      const reaches = (element:HTMLElement) => element.offsetTop + element.offsetHeight
      const whole = complete && rows.length === items.length
      foot.hidden = whole
      let count = items.length
      while (count > 0 && Math.max(reaches(items[count-1]!), foot.hidden ? 0 : reaches(foot)) > bottom) {
        items[--count]!.hidden = true
        foot.hidden = node.remainder === false
      }
      const selected = {count,compact:false,remaining:complete ? rows.length-count : null,overflow:false}
      setFit(old => old.count === count && old.remaining === selected.remaining && !old.overflow ? old : selected)
    }
    measure()
    const disconnect = observeResize(box,measure)
    document.fonts?.addEventListener('loadingdone',measure)
    return () => {disconnect(); document.fonts?.removeEventListener('loadingdone',measure)}
  },[keyed.map(row=>row.id).join('\n'),complete,limit,render])
  useRowMotion(root,!!node.key && !scrolls && node.overflow !== 'page')
  if (!available) return <span role="status">Unavailable</span>
  if (scrolls) return <ScrollingList node={node} rows={rows} path={path}
    leading={node.leading && <div className="hw-list-leading">
      {render(node.leading,listScope,path+'/leading')}
      {!!node.emptyDay && complete && !empty && !rows.some(row=>row.key === today) &&
        <div className="hw-list-empty-day">{render(node.emptyDay,listScope,path+'/emptyDay')}</div>}
    </div>}
    empty={empty ? <div className="hw-list-empty">{node.empty && render(node.empty,listScope,path+'/empty')}</div> : undefined}
    entry={({row,key,heading})=><>
      {heading && node.heading && (!node.leading || key !== today) && <div className="hw-heading">{render(node.heading,row,path+'/heading')}</div>}
      {render(node.row,row,path+'/row')}
    </>}/>
  if (node.overflow === 'page') return <PagedList path={path} rows={keyed} more={rows.length > limit || !complete} live={!!live} moves={motionLevel(env) === 'full'} locale={env.locale}
    empty={empty ? node.empty ? render(node.empty,listScope,path+'/empty') : null : undefined}
    entry={row => render(node.row,row,path+'/row')}/>
  return <div className="hw-list" ref={root} data-path={path} data-visible={empty ? 0 : count} data-total={rows.length}
    data-coverage={complete ? 'complete' : 'partial'} data-overflow={empty ? false : overflow} data-compact={compact}
    data-list-leading={!!node.leading} data-flow={node.flow}
    style={node.flow ? {'--hw-list-gap':`calc(${node.gap ?? 0} * var(--u))`} as CSSProperties : undefined}>
    {node.leading && <div className="hw-list-leading" ref={heading}>
      {render(node.leading,listScope,path+'/leading')}
      {!!node.emptyDay && complete && !empty && !rows.some(row=>row.key === today) &&
        <div className="hw-list-empty-day">{render(node.emptyDay,listScope,path+'/emptyDay')}</div>}
    </div>}
    {empty ? <div className="hw-list-empty">{node.empty && render(node.empty,listScope,path+'/empty')}</div> :
      <>
        {keyed.map(({row,key,heading,id},i)=><div className="hw-entry" key={id} id={rowId(row)} data-row={node.key ? id : undefined} hidden={i>=count}>
          {heading && node.heading && (!node.leading || key !== today) && <div className="hw-heading">
            {render(node.heading,row,path+'/heading')}
          </div>}
          {render(node.row,row,path+'/row')}
        </div>)}
        <div className="hw-footer" ref={footer} hidden={node.remainder === false || remaining === 0}>
          {rest ? render(node.remainder as WidgetNode,rest,path+'/remainder') : overflow ? 'Unavailable' : more}
        </div>
      </>}
  </div>
}
