import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { calendarColors, type WidgetNode } from '@haku/contracts/widgets'
import { entries, fitPrefix, localDay, motionLevel, read, type Scope, type WidgetEnvironment } from './model.ts'
import { itemTone } from './tones.ts'
import { usePrefersReducedMotion } from './media.tsx'
import { useMotionHost } from './motion.tsx'
import { ScrollingList } from './scrolling-list.tsx'
import { PagedList } from './paged-list.tsx'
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
  const rows = entries(node,listScope,env).filter(({row})=>{
    if (!until) return true
    const start = (row.$item as {start?:unknown} | undefined)?.start
    const day = typeof start === 'string' ? localDay(start,env) : undefined
    return !day || day < until
  })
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
    : japanese ? 'ほか' + remaining + '件' : remaining + ' more' +
      (node.remainderNoun ? ' ' + node.remainderNoun[remaining === 1 ? 'one' : 'other'] : '')
  const tones = complete && node.remainderBy
    ? [...new Set(rows.slice(count).map(({row})=>read(node.remainderBy,row)))]
      // A slot, or a calendar colour by name (HAK-371): the names used to drop out here, so Up Next showed no marks.
      .filter(value=>typeof value === 'number' ? Number.isInteger(value) : calendarColors.includes(value as typeof calendarColors[number])).slice(0,8)
    : []
  useLayoutEffect(() => {
    const box = root.current
    const foot = footer.current
    if (!box || !foot) return
    function measure() {
      if (!box || !foot) return
      const items = Array.from(box.querySelectorAll<HTMLElement>(':scope > .hw-entry'))
      for (const item of items) item.hidden = false
      foot.hidden = false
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
    measure()
    const disconnect = observeResize(box,measure)
    document.fonts?.addEventListener('loadingdone',measure)
    return () => {disconnect(); document.fonts?.removeEventListener('loadingdone',measure)}
  },[rows.length,complete,limit,render])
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
    data-list-leading={!!node.leading}>
    {node.leading && <div className="hw-list-leading" ref={heading}>
      {render(node.leading,listScope,path+'/leading')}
      {!!node.emptyDay && complete && !empty && !rows.some(row=>row.key === today) &&
        <div className="hw-list-empty-day">{render(node.emptyDay,listScope,path+'/emptyDay')}</div>}
    </div>}
    {empty ? <div className="hw-list-empty">{node.empty && render(node.empty,listScope,path+'/empty')}</div> :
      <>
        {keyed.map(({row,key,heading,id},i)=><div className="hw-entry" key={id} id={rowId(row)} hidden={i>=count}>
          {heading && node.heading && (!node.leading || key !== today) && <div className="hw-heading">
            {render(node.heading,row,path+'/heading')}
          </div>}
          {render(node.row,row,path+'/row')}
        </div>)}
        <div className="hw-footer" ref={footer} style={node.remainderSize ? {fontSize:`calc(${node.remainderSize} * var(--u))`} : undefined} hidden={node.remainder === false || remaining === 0}>
          {tones.length > 0 && <span className="hw-more-tones" aria-hidden="true">
            {tones.map(tone=><i key={String(tone)} style={{background:itemTone(tone,env,node.remainderTinted === 'keep')}}/>)}
          </span>}
          {overflow ? 'Unavailable' : more}
        </div>
      </>}
  </div>
}
