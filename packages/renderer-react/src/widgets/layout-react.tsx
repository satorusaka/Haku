import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode, type RefObject } from 'react'
import type { WidgetExpr, WidgetModifier, WidgetNode, WidgetTrack } from '@haku/contracts/widgets'
import { widgetAspectRatio } from '@haku/contracts/widgets'
import { allocateTracks, fitContents, snapEdges } from './layout.ts'
import { layoutRect, observeResize, screenScale } from './measure.ts'
import { SceneLineContext } from './scene-line.ts'
import { layoutOnly, offerAttributes } from './offered.ts'

type Render = (node:WidgetNode,index:number,path:string)=>ReactNode
type GridNode = Extract<WidgetNode,{type:'grid'}>
const units = (n:number) => `calc(${n} * var(--u))`

/** Apply the same constraint ordering to both hosts, using the mounted font and locale. */
function placeGrid(box:HTMLElement, node:GridNode, zoom:number) {
  const elements = Array.from(box.children) as HTMLElement[]
  const gap = node.gap*zoom
  let feasible = true
  for (const [axis,tracks] of [['column',node.columns],['row',node.rows]] as const) {
    const available = axis === 'column' ? box.clientWidth : box.clientHeight
    const scaled = tracks.map((t):WidgetTrack=> t.kind === 'fixed' ? {...t,size:t.size*zoom} : t)
    const needs = node.cells.map((c,i)=>{
      const element = elements[i]!
      const width = axis === 'column'
      const property = width ? 'width' : 'height'
      element.style[property] = 'min-content'
      // Text the author capped at a number of lines truncates, so it asks no width of its own (HAK-460).
      if (width) box.dataset.measuring = 'minimum'
      const minimum = width ? element.offsetWidth : element.offsetHeight
      delete box.dataset.measuring
      element.style[property] = 'max-content'
      const preferred = width ? element.offsetWidth : element.offsetHeight
      element.style[property] = ''
      return {
        start:c[axis]-1, span:width ? c.columnSpan : c.rowSpan, minimum, preferred,
      }
    })
    const result = allocateTracks(scaled,needs,available,gap)
    feasible &&= result.feasible
    const template = snapEdges(result.sizes,gap,window.devicePixelRatio || 1).map(n=>n+'px').join(' ')
    // Unchanged tracks are left alone, so a re-placement that agrees with the last one causes no layout.
    if (axis === 'column') { if (box.style.gridTemplateColumns !== template) box.style.gridTemplateColumns = template }
    else if (box.style.gridTemplateRows !== template) box.style.gridTemplateRows = template
  }
  if (box.dataset.impossible !== String(!feasible)) box.dataset.impossible = String(!feasible)
}

export function Grid({node,render,path,zoom}:{node:GridNode; render:Render; path:string;zoom:number}) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(()=>{
    const box = ref.current!
    const update = () => placeGrid(box,node,zoom/100)
    update()
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : undefined
    observer?.observe(box)
    // New content (a value's text, a list's items) can change what a cell needs; placement's own style writes can't.
    const content = typeof MutationObserver !== 'undefined' ? new MutationObserver(update) : undefined
    content?.observe(box,{subtree:true,childList:true,characterData:true})
    document.fonts?.addEventListener('loadingdone',update)
    return ()=> {observer?.disconnect(); content?.disconnect(); document.fonts?.removeEventListener('loadingdone',update)}
  // Placement depends on the node, the zoom, the box size and the cells' content. A host re-render that changes none of
  // them must not re-measure: measuring sizes every cell twice, which a Pi felt as a 100 ms stall on each Display poll.
  },[node,zoom])
  return <div className="hw-grid" ref={ref} style={{gap:units(node.gap)}} data-path={path} data-priority={node.priority}>
    {node.cells.map((c,i)=><div key={i} className="hw-cell" style={{
      gridColumn:c.column+' / span '+c.columnSpan, gridRow:c.row+' / span '+c.rowSpan,
    }}>{render(c.child,i,path+'/cells/'+i+'/child')}</div>)}
  </div>
}

function appearance(m:WidgetModifier,tone:(index:WidgetExpr,keep:boolean)=>string):CSSProperties {
  switch(m.op) {
    case 'padding': return {padding:m.all !== undefined ? units(m.all) : `${units(m.vertical ?? 0)} ${units(m.horizontal ?? 0)}`}
    // A concentric corner is resolved after layout from the measured boxes (concentric.ts), in the tile's corner shape.
    case 'clip': return m.radius === 'concentric' ? {overflow:'hidden',cornerShape:'var(--hw-corner-shape)'} as CSSProperties
      : {borderRadius:units(m.radius),overflow:'hidden'}
    case 'background': return {background:m.paint==='accent' ? 'var(--hw-color)' :
      m.paint==='accentWash' ? 'color-mix(in srgb, var(--hw-tone, var(--hw-color)) 17%, transparent)' :
      'var(--hw-'+m.paint+')'}
    case 'tone': return {'--hw-tone':tone(m.index,m.tinted === 'keep')} as CSSProperties
    case 'frame': return {
      width:m.width === undefined || m.width === 'fill' ? 'auto' : units(m.width),
      height:m.height === undefined || m.height === 'fill' ? 'auto' : units(m.height),
      ...(m.maxWidth === undefined ? {} : {maxWidth:m.maxWidth}),
    }
    case 'overlay': case 'over': case 'opensCover': case 'scaleToFill': case 'layoutPriority': case 'fixedSize': return {}
    case 'bleed': {
      // Pull out by the tile inset on the chosen sides; the bled amounts are published so a chart can keep its text inside.
      const sides = bleedSides[m.sides]
      const out = 'calc(-1 * var(--hw-inset))'
      const style: Record<string,string> = {}
      for (const side of sides) {
        const property = {top:'marginTop',bottom:'marginBottom',leading:'marginInlineStart',trailing:'marginInlineEnd'}[side]
        style[property] = out
        style['--hw-bleed-'+side] = 'var(--hw-inset)'
      }
      return style as CSSProperties
    }
  }
}
/** A picture kept at a ratio takes its size from media.css, so a frame leaves out the side it doesn't set: `auto` there
 * would beat the ratio, and a `width: 'fill'` picture had no height (HAK-624). */
const unsized = (m:WidgetModifier) => m.op !== 'frame' ? {} : {
  ...(typeof m.width === 'number' ? {} : {width:undefined}), ...(typeof m.height === 'number' ? {} : {height:undefined}),
}
const bleedSides: Record<Extract<WidgetModifier,{op:'bleed'}>['sides'], ('top'|'bottom'|'leading'|'trailing')[]> = {
  all:['top','bottom','leading','trailing'], horizontal:['leading','trailing'], vertical:['top','bottom'],
  top:['top'], bottom:['bottom'], leading:['leading'], trailing:['trailing'],
}

/**
 * `opener` says what tapping an `opensCover` node does now: bring the display's cover back, or nothing (undefined), in
 * which case the node is not a button. The wrapper is the same either way, so the layout never moves.
 */
export function Modified({node,path,render,tone,opener}:{node:WidgetNode;path:string;render:Render;tone:(index:WidgetExpr,keep:boolean)=>string
  opener?:(event:string,input:string)=>(()=>void)|undefined
}) {
  const {modifiers:all,priority,...rest} = node
  // layoutPriority and fixedSize stay on the node itself; they draw no wrapper (doc 37).
  const steering = all?.filter(layoutOnly) ?? []
  const modifiers = all?.filter(m => !layoutOnly(m))
  const base = steering.length ? {...rest,modifiers:steering} as WidgetNode : rest as WidgetNode
  // Every wrapper gives way as the node does, so a padded or toned name still shrinks to its offer.
  const offer = offerAttributes(node)
  let output = render(base,0,path)
  // An image kept at a ratio (HAK-356): its wrappers keep it too, so the outermost one sizes it in its stack.
  const aspect = node.type === 'image' ? widgetAspectRatio(node.aspect) : undefined
  // HAK-455: a filling frame grows into its parent's room, and so does every wrapper outside it; the wrappers inside it
  // stretch the node to the filled box. A later frame with a size ends the fill on that axis.
  const fills = (axis:'width'|'height') => {
    let at = -1
    modifiers?.forEach((m,i)=>{ if (m.op === 'frame' && m[axis] !== undefined) at = m[axis] === 'fill' ? i : -1 })
    return at
  }
  const fillWidth = fills('width'), fillHeight = fills('height')
  const fillFrom = Math.max(fillWidth,fillHeight)
  modifiers?.forEach((m,i)=>{
    const pointer = path+'/modifiers/'+all!.indexOf(m)
    const open = m.op === 'opensCover' ? opener?.(m.event,m.input) : undefined
    if (m.op === 'scaleToFill') {
      output = <ScaleToFill key={pointer} modifier={m} path={pointer} priority={i===modifiers.length-1 ? priority : undefined}>{output}</ScaleToFill>
      return
    }
    const button = open ? {role:'button',tabIndex:0,'aria-label':'Open cover',onClick:(event:MouseEvent)=>{event.stopPropagation();open()},
      onKeyDown:(event:KeyboardEvent)=>{if (event.key==='Enter'||event.key===' ') {event.preventDefault();open()}}} : {}
    output = <div {...button} {...offer} className="hw-modifier" data-image={node.type === 'image' || undefined} data-aspect={aspect ? true : undefined} data-flex-content={['fitList','dateGrid','dayColumns','timeline'].includes(node.type) || undefined}
        data-graphic={node.type === 'scene' || node.type === 'chart' || undefined} data-op={m.op} data-path={pointer}
        style={{...appearance(m,tone), ...(aspect ? {'--hw-aspect':aspect, ...unsized(m)} : {})} as CSSProperties}
        data-concentric={(m.op==='clip' && m.radius==='concentric') || undefined}
        data-stretch={(fillFrom >= 0 && i <= fillFrom) || undefined}
        data-frame-width={(m.op==='frame' && typeof m.width==='number') || undefined} data-frame-height={(m.op==='frame' && typeof m.height==='number') || undefined}
        data-frame-max={(m.op==='frame' && m.maxWidth !== undefined) || undefined}
        data-fill-width={(fillWidth >= 0 && i >= fillWidth) || undefined} data-fill-height={(fillHeight >= 0 && i >= fillHeight) || undefined}
        data-priority={i===modifiers.length-1 ? priority : undefined}>
      {output}
      {m.op==='over' && <Over behind={m.behind} each={m.each} inset={m.inset}>{render(m.content,i,pointer+'/content')}</Over>}
      {m.op==='overlay' && (m.anchor==='trailingTop' || m.anchor==='trailingBottom'
        // Beside the node (HAK-288): content such as AM/PM that belongs to the node, so it stays readable.
        ? <div className="hw-decoration" data-outside="true" style={{
          insetInlineStart:'calc(100% + '+units(m.inset)+')', [m.anchor==='trailingTop' ? 'top' : 'bottom']:0,
        }}>{render(m.content,i,pointer+'/content')}</div>
        : <div className="hw-decoration" aria-hidden style={{
          [m.anchor.endsWith('End') ? 'insetInlineEnd' : 'insetInlineStart']: units(m.inset),
          [m.anchor.startsWith('top') ? 'top' : 'bottom']: units(m.inset),
          // A corner overlay stays inside the node's far inset too, so long text can end with an ellipsis (HAK-310).
          maxWidth:'calc(100% - 2 * '+units(m.inset)+')',
        }}>{render(m.content,i,pointer+'/content')}</div>)}
    </div>
  })
  return output
}

type Line = { left:number; top:number; width:number; height:number }
/** The boxes of the lines of text in an element, in its own px: runs on one line count as one. */
function textLines(host:HTMLElement):Line[] {
  const scale = screenScale(host), origin = layoutRect(host,scale), lines:Line[] = []
  for (const text of Array.from(host.querySelectorAll('.hw-text,.hw-value'))) {
    if (text.closest('.hw-decoration')) continue
    const range = document.createRange()
    range.selectNodeContents(text)
    // Text cut short with an ellipsis is drawn no further than its own box.
    const own = layoutRect(text,scale)
    for (const rect of Array.from(range.getClientRects())) {
      const left = Math.max(rect.left/scale,own.left), right = Math.min(rect.right/scale,own.right)
      if (right-left < 1 || rect.top/scale+rect.height/scale/2 > own.bottom) continue
      const top = rect.top/scale-origin.top, height = rect.height/scale
      const line = lines.find(other => Math.abs(other.top+other.height/2-(top+height/2)) < Math.max(other.height,height)/3)
      if (!line) { lines.push({left:left-origin.left,top,width:right-left,height}); continue }
      const end = Math.max(line.left+line.width,right-origin.left)
      line.left = Math.min(line.left,left-origin.left)
      line.width = end-line.left
    }
  }
  return lines.sort((a,b) => a.top-b.top)
}

/** Something drawn over a whole node, or over each line of its text. It takes no space and no taps. */
function Over({each,behind,inset,children}:{each?:'line'; behind?:boolean; inset:number; children:ReactNode}) {
  const ref = useRef<HTMLSpanElement>(null)
  const [lines,setLines] = useState<Line[]>([])
  useLayoutEffect(() => {
    const host = ref.current?.parentElement
    if (!each || !host) return
    const measure = () => {
      const next = textLines(host)
      setLines(old => JSON.stringify(old) === JSON.stringify(next) ? old : next)
    }
    measure()
    const disconnect = observeResize(host,measure)
    const content = new MutationObserver(records => { if (records.some(r => !(r.target instanceof Element ? r.target : r.target.parentElement)?.closest('.hw-decoration'))) measure() })
    content.observe(host,{subtree:true,childList:true,characterData:true})
    document.fonts?.addEventListener('loadingdone',measure)
    return () => { disconnect(); content.disconnect(); document.fonts?.removeEventListener('loadingdone',measure) }
  },[each])
  if (!each) return <span className="hw-decoration" data-over data-behind={behind} aria-hidden style={{inset:units(inset)}}>{children}</span>
  return <><span ref={ref} hidden/>{lines.map((line,index) => <SceneLineContext.Provider key={index} value={{line:index,lines:lines.length}}>
    <span className="hw-decoration" data-over data-behind={behind} aria-hidden style={{left:`calc(${line.left}px + ${units(inset)})`,top:`calc(${line.top}px + ${units(inset)})`,
      width:`calc(${line.width}px - 2 * ${units(inset)})`,height:`calc(${line.height}px - 2 * ${units(inset)})`}}>{children}</span>
  </SceneLineContext.Provider>)}</>
}

/**
 * Doc 36: the box takes all the room its stack gives it; the content inside is laid out at its authored size and every
 * unit in it scaled by one factor, the largest from `min` to `max` at which it fits the box. Lengths inside are
 * `--u`-based, so one measurement gives the factor; a second pass absorbs rounding and px floors.
 */
/**
 * The content's layout size, plus what it draws outside that box and must keep in the room: AM/PM beside a time
 * (an outside overlay). A trimmed numeral's ink padding is not counted (it hangs into its own negative margin), as in
 * the fit check. Screen rects are turned back into layout px by the content's own ratio, so a zoomed canvas is fine.
 */
function measureFill(inner:HTMLElement) {
  const box = inner.getBoundingClientRect()
  if (!box.width || !box.height) return { width:0, height:0 }
  let left = box.left, right = box.right, top = box.top, bottom = box.bottom
  inner.querySelectorAll('.hw-decoration[data-outside]').forEach(element => {
    const rect = element.getBoundingClientRect()
    if (!rect.width) return
    left = Math.min(left,rect.left); right = Math.max(right,rect.right); top = Math.min(top,rect.top); bottom = Math.max(bottom,rect.bottom)
  })
  return { width: inner.offsetWidth * (right - left) / box.width, height: inner.offsetHeight * (bottom - top) / box.height }
}

function ScaleToFill({modifier,path,priority,children}:{modifier:Extract<WidgetModifier,{op:'scaleToFill'}>;path:string;priority?:string;children:ReactNode}) {
  const box = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  useLayoutEffect(()=>{
    const outer = box.current!, inner = content.current!
    const min = modifier.min ?? 1, max = modifier.max ?? 4
    let scale = Number(inner.style.getPropertyValue('--hw-fill-scale')) || 1
    const fit = () => {
      const width = outer.clientWidth, height = outer.clientHeight
      if (!width || !height) return
      for (let pass = 0; pass < 2; pass++) {
        const needed = measureFill(inner)
        if (!needed.width || !needed.height) return
        const next = Math.min(max, Math.max(min, scale * Math.min(width / needed.width, height / needed.height)))
        const rounded = Math.floor(next * 1000) / 1000
        if (Math.abs(rounded - scale) < 0.001) break
        scale = rounded
        inner.style.setProperty('--hw-fill-scale', String(scale))
      }
    }
    fit()
    const resize = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(fit) : undefined
    resize?.observe(outer)
    // A new value (the next minute) can be wider: tabular digits keep it steady, words don't.
    const mutation = typeof MutationObserver !== 'undefined' ? new MutationObserver(fit) : undefined
    mutation?.observe(inner,{subtree:true,childList:true,characterData:true})
    document.fonts?.addEventListener('loadingdone',fit)
    return ()=>{resize?.disconnect(); mutation?.disconnect(); document.fonts?.removeEventListener('loadingdone',fit)}
  },[modifier.min,modifier.max])
  return <div ref={box} className="hw-modifier" data-op="scaleToFill" data-path={path} data-priority={priority} data-align={modifier.align ?? 'center'} data-vertical={modifier.vertical ?? 'center'}>
    <div ref={content} className="hw-fill-content">{children}</div>
  </div>
}

/** No cached result survives a changed environment, tree, data, font load or resize. */
export function useFitting(ref:RefObject<HTMLElement|null>) {
  useLayoutEffect(()=>{
    const root = ref.current
    if (!root) return
    delete root.dataset.fitBudget
    delete root.dataset.attempts
    for (const el of Array.from(root.querySelectorAll<HTMLElement>('[data-fit-removed]'))) delete el.dataset.fitRemoved
    if (!root.querySelector('[data-choice], [data-priority]')) return
    const update = () => fitContents(root,256)
    update()
    const disconnect = observeResize(root,update)
    document.fonts?.addEventListener('loadingdone',update)
    return ()=> {disconnect(); document.fonts?.removeEventListener('loadingdone',update)}
  })
}
