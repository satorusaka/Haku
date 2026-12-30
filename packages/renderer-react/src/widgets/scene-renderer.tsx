import { createContext, useContext, useId, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { fontWeight, sceneSystemPaints, sceneWithinBudget, type WidgetScene, type WidgetSceneClip, type WidgetSceneDots, type WidgetSceneMark, type WidgetScenePaint, type WidgetSceneStopOpacity, type WidgetSceneText, type WidgetSceneTransform, type WidgetSceneNumber } from '@haku/contracts/widgets'
import { indexed, trimStroke, arcPath, dotPaths, dashArray, pathData, point, repeatCount, sceneNumber, sceneViewport, transformMatrix, type SceneResolver } from './scene-geometry.ts'
export { sceneViewport } from './scene-geometry.ts'
export { deriveSceneClock, deriveSweepAngles, sweepPeriods, type SweepAngles } from './scene-time.ts'
import { sweepPeriods, type SweepAngles } from './scene-time.ts'
import { AngularGradient } from './angular-gradient.tsx'
import { useGlide, useMarkFade } from './scene-glide.ts'
import { drawDuration } from './motion-tokens.ts'
import { AppearContext } from './motion.tsx'
import { SceneLineContext } from './scene-line.ts'
import { fontStyle, fontVariations } from './typography.ts'

export type SceneRendererProps = {
  scene: WidgetScene
  width: number
  height: number
  scope?: Record<string,unknown>
  paints?: Record<string,string>
  className?: string
  decorative?: boolean
  /** CSS pixels per layout unit (zoom / 100). A fill scene draws in layout units, so it scales with the page zoom. */
  unit?: number
  /** The scene's JSON pointer in its manifest, exposed as data-path for measurement. */
  path?: string
  /**
   * Clock sweeps. `angles` (exact host time) runs sweeping groups as compositor CSS rotations with no re-render per
   * second; without it they draw statically from the clock scope. `quiet` (low power or reduced motion) never sweeps
   * and hides second hands.
   */
  sweep?: { angles?: SweepAngles; quiet: boolean }
}

/** `accent` follows the nearest `tone` modifier, so an Owner's colour (a calendar colour setting) paints scenes and charts. */
export const defaultPaints:Record<string,string>={primary:'var(--hw-color, currentColor)',secondary:'var(--hw-secondary, var(--hw-color, currentColor))',accent:'var(--hw-tone, var(--hw-color, currentColor))',accentSecondary:'color-mix(in oklch, var(--hw-color, currentColor) 62%, var(--hw-secondary, currentColor))',track:'var(--hw-track, currentColor)',surface:'var(--hw-surface, transparent)',accentWash:'var(--hw-accent-wash, var(--hw-color, currentColor))',level:'var(--hw-color, currentColor)',levelStrong:'var(--hw-level-strong, currentColor)',levelFaint:'var(--hw-level-faint, transparent)'}
export function resolvedPaint(name:string,paints:Record<string,string>) { return paints[name] ?? ((sceneSystemPaints as readonly string[]).includes(name) ? defaultPaints[name] ?? 'currentColor' : 'none') }
let sceneInstances=0
function idPart(value:string) { return value.replace(/[^a-zA-Z0-9_-]/g,'_') }

function clipMarkup(clip:WidgetSceneClip,resolve:SceneResolver):ReactNode {
  if (clip.type==='rect') {
    const x=sceneNumber(clip.x,resolve),y=sceneNumber(clip.y,resolve),width=sceneNumber(clip.width,resolve),height=sceneNumber(clip.height,resolve),radius=clip.radius===undefined?0:sceneNumber(clip.radius,resolve)
    if ([x,y,width,height,radius].some(v=>v===undefined) || width!<0 || height!<0 || radius!<0) return null
    return <rect x={x} y={y} width={width} height={height} rx={radius}/>
  }
  if (clip.type==='circle') {
    const [cx,cy]=point(clip.center,resolve) ?? [],r=sceneNumber(clip.radius,resolve)
    return cx===undefined||cy===undefined||r===undefined||r<0 ? null : <circle cx={cx} cy={cy} r={r}/>
  }
  const d=pathData(clip.commands,resolve)
  return d===undefined ? null : <path d={d} fillRule={clip.fillRule} clipRule={clip.fillRule}/>
}

type SweepMode = SceneRendererProps['sweep']
/** Clip names are identifiers, so this key cannot collide with an authored clip. */
const shadowKey='$shadow'
/** The host's tile clip (doc 31 §2b). The renderer fits its path to the tile after layout (concentric.ts). */
const tileKey='$tile'
function usesTileClip(marks:WidgetSceneMark[]):boolean {
  return marks.some(mark=>mark.type==='group'&&mark.clip==='tile')
}
function usesShadow(marks:WidgetSceneMark[]):boolean {
  return marks.some(mark=>mark.type==='group'?!!mark.shadow||usesShadow(mark.children):mark.type==='repeat'?usesShadow([mark.body]):false)
}
/** Each distinct blur gets one filter, keyed here beside the shadow's. */
const blurKey=(blur:number)=>`$blur:${blur}`
function blurs(marks:WidgetSceneMark[],found=new Set<number>()):Set<number> {
  for (const mark of marks) {
    if (mark.type==='group') { if (mark.blur!==undefined) found.add(mark.blur); blurs(mark.children,found) }
    else if (mark.type==='repeat') blurs([mark.body],found)
  }
  return found
}
function usesText(marks:WidgetSceneMark[]):boolean {
  return marks.some(mark=>mark.type==='text'||(mark.type==='group'?usesText(mark.children):mark.type==='repeat'?usesText([mark.body]):false))
}
/** Whether the scene came after its tile was drawn, so its pen strokes draw themselves. */
const LateContext=createContext(false)
/** CSS px per scene unit, so scene text can take its optical size from the drawn size. */
const SceneTextScale=createContext<number|undefined>(undefined)

/**
 * True while the face a text element needs is still loading. Curated faces load on first use, so the first frame would
 * draw in the fallback font and then swap; the text stays hidden until its face is ready instead. Runs before paint.
 */
function useFaceLoading(element:{current:SVGTextElement|null}) {
  const [loading,setLoading]=useState(false)
  useLayoutEffect(() => {
    const text=element.current, fonts=typeof document==='undefined' ? undefined : document.fonts
    if (!text||!fonts) return
    const style=getComputedStyle(text)
    // The `font` shorthand takes no stretch percentage; each curated family is one variable file across its widths, so
    // style, weight and family pick the same face.
    const face=`${style.fontStyle} ${style.fontWeight} 16px ${style.fontFamily}`
    let ready=true
    try { ready=fonts.check(face) } catch { /* an unparsable face can't be waited for */ }
    if (ready) { setLoading(false); return }
    let live=true
    setLoading(true)
    const done=() => { if (live) setLoading(false) }
    fonts.load(face).then(done,done)
    return () => { live=false }
  })
  return loading
}

function SceneTextView({mark,resolve,fill}:{mark:WidgetSceneText;resolve:SceneResolver;fill:string}) {
  const scale=useContext(SceneTextScale)
  const element=useRef<SVGTextElement>(null)
  const loading=useFaceLoading(element)
  const [x,y]=point(mark.at,resolve) ?? [],authored=sceneNumber(mark.size,resolve)
  const text=sceneText(mark,resolve)
  // A text with a widest width is set smaller until it fits, never larger than its size. The width is
  // measured again at each size it takes, since a face with optical sizes draws small text wider.
  const maxWidth=mark.maxWidth===undefined ? undefined : sceneNumber(mark.maxWidth,resolve)
  const [natural,setNatural]=useState<number>()
  const size=authored!==undefined&&maxWidth!==undefined&&natural!==undefined&&natural>maxWidth&&maxWidth>0 ? authored*maxWidth/natural : authored
  const variations=fontVariations(mark.family,scale===undefined||size===undefined ? undefined : size*scale,mark.roundness)
  const fitted=[text,authored,maxWidth,scale,loading,mark.family,mark.weight,mark.width,mark.italic].join()
  // Rounded widths can keep small text from settling, so it takes a few passes at most.
  const passes=useRef({fitted,count:0})
  useLayoutEffect(()=>{
    const node=element.current
    if (maxWidth===undefined||!node||!authored||typeof node.getComputedTextLength!=='function') { setNatural(undefined); return }
    if (passes.current.fitted!==fitted) passes.current={fitted,count:0}
    if (passes.current.count++>=6) return
    const drawn=Number(node.getAttribute('font-size'))||authored
    const length=node.getComputedTextLength()*authored/drawn
    setNatural(previous=>previous!==undefined&&Math.abs(previous-length)<0.5 ? previous : length)
  },[fitted,authored,maxWidth,size,variations])
  if (x===undefined||y===undefined||size===undefined||size<=0) return null
  // Bound and computed text changes in place, so it gets tabular figures; a literal keeps proportional ones.
  const numerals=mark.numerals ?? (typeof mark.text==='string' ? 'proportional' : 'tabular')
  return text===undefined?null:<text ref={element} visibility={loading ? 'hidden' : undefined} className="hw-scene-text" data-family={mark.family} data-numerals={numerals} data-case={mark.case} data-case-forms={mark.caseForms} x={x} y={y}
    fontSize={size} fill={fill} fontWeight={fontWeight(mark.weight ?? 'regular')} textAnchor={mark.anchor ?? 'middle'} dominantBaseline="central"
    style={{...fontStyle({width:mark.width,italic:mark.italic}),...(variations?{fontVariationSettings:variations}:{})}}>{text}</text>
}

/** A text mark's content: a literal, a bound string or number, or a number expression in the scene's locale. */
export function sceneText(mark: WidgetSceneText, resolve: SceneResolver): string | undefined {
  const format = (value: number) => {
    const locale = resolve('$env.locale')
    const bound = typeof mark.digits === 'object' ? resolve(mark.digits.ref) : mark.digits
    const digits = typeof bound === 'number' && Number.isInteger(bound) ? Math.min(3, Math.max(0, bound)) : 0
    const suffix = mark.suffix ?? ''
    try { return new Intl.NumberFormat(typeof locale === 'string' ? locale : undefined, { minimumFractionDigits: digits, maximumFractionDigits: digits, ...(mark.grouping === false ? { useGrouping: false } : {}) }).format(value) + suffix }
    catch { return value.toFixed(digits) + suffix }
  }
  let text: string | undefined
  if (typeof mark.text === 'string') text = mark.text
  else if (typeof mark.text === 'object' && 'ref' in mark.text) {
    const value = resolve(mark.text.ref)
    text = typeof value === 'string' ? value : typeof value === 'number' && Number.isFinite(value) ? format(value) : undefined
  } else {
    const value = sceneNumber(mark.text, resolve)
    text = value === undefined ? undefined : format(value)
  }
  // Bound strings are not length-checked by validation, so the draw is capped like a literal.
  return text === undefined || text === '' ? undefined : [...text].slice(0, 32).join('')
}

/** Worked out again only when the pattern or its place changes, not on every frame of a glide around it. */
function SceneDotsView({mark,resolve,paint}:{mark:WidgetSceneDots;resolve:SceneResolver;paint:(name:string)=>string}) {
  const pattern=typeof mark.pattern==='string' ? mark.pattern : resolve(mark.pattern.ref)
  const [x,y]=point(mark.at,resolve) ?? [],spacing=sceneNumber(mark.spacing,resolve)
  const size=mark.size===undefined ? spacing===undefined ? undefined : spacing*2/3 : sceneNumber(mark.size,resolve)
  const fills=Array.isArray(mark.fill) ? mark.fill : [mark.fill]
  const drawn=typeof pattern==='string'&&x!==undefined&&y!==undefined&&spacing!==undefined&&spacing>0
  const paths=useMemo(()=>drawn ? dotPaths(pattern,x,y,spacing,fills.length) : [],[drawn,pattern,x,y,spacing,fills.length])
  if (size===undefined||size<=0) return null
  return paths.map((d,index)=>d&&<path key={index} d={d} fill="none" stroke={paint(fills[index]!)} strokeWidth={size} strokeLinecap={mark.shape==='square' ? 'square' : 'round'}/>)
}

type MarkProps = {mark:WidgetSceneMark;resolve:SceneResolver;paints:Record<string,string>;clipIds:Record<string,string>;path:string;sweep?:SweepMode;gliding?:boolean}

/**
 * A hand turning as a CSS rotation, phased by a negative delay to its angle at the render's host time. A running
 * animation keeps the start time it was created with, so a later render that only moves the delay (each minute, after a
 * wake or a time zone change) would add the time since the first render to the hand. Restarting the animation whenever
 * the phase changes keeps the hand on the wall clock (HAK-256).
 */
function Sweep({unit,angle,cx,cy,children}:{unit:keyof SweepAngles;angle:number;cx:number;cy:number;children:ReactNode}) {
  const group=useRef<SVGGElement>(null)
  const period=sweepPeriods[unit]
  const delay=(-angle/360*period).toFixed(3)
  useLayoutEffect(()=>{ for (const animation of group.current?.getAnimations() ?? []) animation.currentTime=0 },[delay])
  return <g ref={group} className="hw-sweep" data-sweep={unit} style={{transformOrigin:`${cx}px ${cy}px`,animationDuration:`${period}s`,
    animationDelay:`${delay}s`}}>{children}</g>
}

/** A `move` mark draws through a resolver whose numbers glide; everything inside it glides with it, once. */
function GlidingMark(props:MarkProps) {
  const late=useContext(LateContext)
  const draws='transition' in props.mark&&props.mark.transition==='draw'
  // A pen stroke that comes after the tile was drawn starts from nothing, then draws up to its trim.
  const [arrived,setArrived]=useState(()=>!(late&&draws))
  useLayoutEffect(()=>{ if (!arrived) setArrived(true) },[arrived])
  const base:SceneResolver=ref=>ref==='$arrived' ? arrived?1:0 : props.resolve(ref)
  const resolve=useGlide(base,draws ? drawDuration : undefined)
  const {before,after,run}=useMarkFade(base,resolve)
  const {mark}=props
  let drawn=mark
  if (late&&draws&&(mark.type==='line'||mark.type==='arc'||mark.type==='path'&&mark.stroke!==undefined&&!mark.dash)) {
    const [from,to]=mark.trim??[0,1]
    const trim:[WidgetSceneNumber,WidgetSceneNumber]=[from,{op:'add',args:[from,{op:'mul',args:[{op:'sub',args:[to,from]},{ref:'$arrived'}]}]}]
    drawn={...mark,trim}
  }
  const view=(resolver:SceneResolver)=><SceneMarkView {...props} mark={drawn} resolve={resolver} gliding/>
  // The two drawings add up to one, so what they share doesn't dim halfway.
  return before ? <g key={run} className="hw-mark-fade"><g>{view(before)}</g><g>{view(after)}</g></g> : view(after)
}

function SceneMarkView(props:MarkProps):ReactNode {
  const {mark,resolve,paints,clipIds,path,sweep,gliding}=props
  if (mark.type!=='repeat'&&mark.type!=='dots'&&(mark.transition==='move'||mark.transition==='draw')&&!gliding) return <GlidingMark {...props}/>
  const paint=(name:string)=>resolvedPaint(name,paints)
  if (mark.type==='repeat') {
    const count=repeatCount(mark,resolve)
    if (count===undefined) return null
    const nodes:ReactNode[]=[]
    for (let i=0;i<count;i++) nodes.push(<SceneMarkView key={i} mark={mark.body} resolve={indexed(resolve,i)} paints={paints} clipIds={clipIds} path={`${path}.${i}`} sweep={sweep} gliding={gliding}/> )
    return nodes
  }
  if (mark.type==='group') {
    if (mark.sweep==='second'&&sweep?.quiet) return null
    const angles=mark.sweep&&mark.rotate&&!sweep?.quiet ? sweep?.angles : undefined
    // A live sweep draws the group unrotated inside a CSS rotation phased to the exact hand angle.
    const transforms:WidgetSceneTransform[]=mark.transforms ?? (mark.rotate ? [['rotate',angles?0:mark.rotate[0],mark.rotate[1],mark.rotate[2]]] : [])
    const transform=transformMatrix(transforms,resolve)
    const opacity=mark.opacity===undefined?1:sceneNumber(mark.opacity,resolve)
    // A group at zero opacity, such as one a setting hides, is not drawn at all.
    if (transform===undefined||opacity===undefined||opacity<=0||opacity>1) return null
    const id=mark.clip ? clipIds[mark.clip==='tile' ? tileKey : mark.clip] : undefined
    if (mark.clip&&!id) return null
    const body=<g transform={transform} opacity={opacity} clipPath={id?`url(#${id})`:undefined}>
      {mark.children.map((child,index)=><SceneMarkView key={index} mark={child} resolve={resolve} paints={paints} clipIds={clipIds} path={`${path}.${index}`} sweep={sweep} gliding={gliding}/>) }
    </g>
    // The shadow filter wraps the outermost layer, sweep included, so its offset stays screen-aligned as the group turns.
    // A blur wraps the group outside its own transform, so the filter region is in the parent's coordinates and a turned group stays inside it.
    const blurId=mark.blur===undefined ? undefined : clipIds[blurKey(mark.blur)]
    if (mark.blur!==undefined&&!blurId) return null
    const shadow=(inner:ReactNode)=>{
      const node=blurId?<g filter={`url(#${blurId})`}>{inner}</g>:inner
      return mark.shadow&&clipIds[shadowKey]?<g filter={`url(#${clipIds[shadowKey]})`}>{node}</g>:node
    }
    if (!angles||!mark.sweep||!mark.rotate) return shadow(body)
    const cx=sceneNumber(mark.rotate[1],resolve),cy=sceneNumber(mark.rotate[2],resolve)
    if (cx===undefined||cy===undefined) return null
    return shadow(<Sweep unit={mark.sweep} angle={angles[mark.sweep]} cx={cx} cy={cy}>{body}</Sweep>)
  }
  if (mark.type==='text') return <SceneTextView mark={mark} resolve={resolve} fill={paint(mark.paint)}/>
  if (mark.type==='dots') return <SceneDotsView mark={mark} resolve={resolve} paint={paint}/>
  if (mark.type==='line') {
    const stroke=sceneNumber(mark.stroke,resolve)
    const from=point(mark.from,resolve),to=point(mark.to,resolve),trim=trimStroke(mark.trim,resolve)
    return !from||!to||trim===null||stroke===undefined||stroke<=0?null:<line x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} stroke={paint(mark.paint)} strokeWidth={stroke} strokeLinecap={mark.cap ?? 'round'} strokeDasharray={dashArray(mark.dash,resolve)} {...trim} fill="none"/>
  }
  if (mark.type==='arc') {
    const stroke=sceneNumber(mark.stroke,resolve)
    const [cx,cy]=point(mark.center,resolve) ?? [],r=sceneNumber(mark.radius,resolve),start=sceneNumber(mark.start,resolve),sweep=sceneNumber(mark.sweep,resolve)
    const d=cx===undefined||cy===undefined||r===undefined||start===undefined||sweep===undefined?undefined:arcPath(cx,cy,r,start,sweep)
    const trim=trimStroke(mark.trim,resolve)
    return !d||trim===null||stroke===undefined||stroke<=0?null:<path d={d} stroke={paint(mark.paint)} strokeWidth={stroke} strokeLinecap={mark.cap ?? 'round'} strokeDasharray={dashArray(mark.dash,resolve)} {...trim} fill="none"/>
  }
  if (mark.type==='rect') {
    const x=sceneNumber(mark.x,resolve),y=sceneNumber(mark.y,resolve),width=sceneNumber(mark.width,resolve),height=sceneNumber(mark.height,resolve),radius=mark.radius===undefined?0:sceneNumber(mark.radius,resolve)
    return [x,y,width,height,radius].some(v=>v===undefined)||width!<0||height!<0||radius!<0?null:<rect x={x} y={y} width={width} height={height} rx={radius} fill={paint(mark.fill)}/>
  }
  if (mark.type==='circle') {
    const [cx,cy]=point(mark.center,resolve) ?? [],r=sceneNumber(mark.radius,resolve)
    return cx===undefined||cy===undefined||r===undefined||r<0?null:<circle cx={cx} cy={cy} r={r} fill={paint(mark.fill)}/>
  }
  const d=pathData(mark.commands,resolve)
  if (d===undefined) return null
  const stroke=mark.stroke===undefined?undefined:sceneNumber(mark.stroke,resolve)
  if (mark.stroke!==undefined&&(stroke===undefined||stroke<=0)) return null
  const trim=trimStroke(mark.trim,resolve)
  if (trim===null&&!mark.fill) return null
  return <path d={d} fill={mark.fill?paint(mark.fill):'none'} stroke={mark.stroke===undefined||trim===null?undefined:paint(mark.paint!)} strokeWidth={stroke} strokeLinecap={mark.cap} strokeDasharray={dashArray(mark.dash,resolve)} {...trim} strokeLinejoin={mark.join} fillRule={mark.fillRule}/>
}

/** A gradient stop's opacity for the display theme: a literal, or its light or dark value. */
export function stopOpacity(opacity:WidgetSceneStopOpacity|undefined,dark:boolean) {
  return typeof opacity==='object' ? opacity[dark?'dark':'light'] : opacity
}

/** A gradient's definition, or none while a number it follows is missing: marks that use it then draw nothing. */
function paintDefinition(paint:WidgetScenePaint,id:string,paints:Record<string,string>,dark:boolean,resolve:SceneResolver,width:number,height:number) {
  if (paint.type==='angular') {
    const center=point(paint.center,resolve),start=sceneNumber(paint.start ?? 0,resolve),sweep=sceneNumber(paint.sweep ?? 360,resolve)
    return !center||start===undefined||sweep===undefined ? null
      : <AngularGradient key={id} id={id} center={center} start={start} sweep={sweep} stops={paint.stops} color={name=>resolvedPaint(name,paints)} dark={dark} width={width} height={height}/>
  }
  const stops=paint.stops.map(([offset,color,opacity],index)=><stop key={index} offset={offset} stopColor={resolvedPaint(color,paints)} stopOpacity={stopOpacity(opacity,dark)}/>)
  if (paint.type==='linear') {
    const from=point(paint.from,resolve),to=point(paint.to,resolve)
    return from&&to ? <linearGradient key={id} id={id} gradientUnits="userSpaceOnUse" x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]}>{stops}</linearGradient> : null
  }
  const center=point(paint.center,resolve),radius=sceneNumber(paint.radius,resolve)
  return center&&radius!==undefined&&radius>0 ? <radialGradient key={id} id={id} gradientUnits="userSpaceOnUse" cx={center[0]} cy={center[1]} r={radius}>{stops}</radialGradient> : null
}

/** Layout size of an element, unaffected by CSS transforms such as Studio's canvas scale. */
export function useLayoutSize(enabled:boolean) {
  const ref=useRef<SVGSVGElement>(null)
  const [size,setSize]=useState<{width:number;height:number}>()
  useLayoutEffect(() => {
    const element=ref.current
    if (!enabled||!element||typeof ResizeObserver==='undefined') return
    const observer=new ResizeObserver(([entry]) => {
      if (!entry) return
      const {width,height}=entry.contentRect
      setSize(previous => previous&&previous.width===width&&previous.height===height ? previous : {width,height})
    })
    observer.observe(element)
    return () => observer.disconnect()
  },[enabled])
  return [ref,size] as const
}

/** Declarative SVG backend. Clock refs are values in scope, normally derived by the host from its pinned env.now. */
export function SceneRenderer({scene,width,height,scope={},paints:providedPaints={},className,decorative=true,unit=1,path,sweep}:SceneRendererProps) {
  const reactId=useId()
  const line=useContext(SceneLineContext)
  const appear=useContext(AppearContext)
  const [late]=useState(()=>appear.current)
  const fill=scene.size==='fill'
  // Scenes with text are measured too, so the host can set optical size from the drawn size.
  const texts=useMemo(()=>usesText(scene.marks),[scene.marks])
  const [svgRef,measured]=useLayoutSize(fill||texts)
  // useId repeats across separate React roots on one page; the instance number keeps paint and clip ids unique.
  const [instance]=useState(()=>++sceneInstances)
  const prefix=`hw-scene-${instance}-${idPart(reactId)}`
  // Judge the declaration before drawing: an over-budget scene marks the tile failed instead of expanding.
  const affordable=useMemo(()=>sceneWithinBudget(scene),[scene])
  if (!affordable) return <span data-render-failed="true" data-path={path} hidden/>
  if (![width,height].every(Number.isFinite)||width<=0||height<=0) return null
  const zoom=fill&&Number.isFinite(unit)&&unit>0?unit:1
  const viewport=sceneViewport(scene.size,measured,scene.align,zoom)
  // A fill scene draws nothing until its box is measured, so marks never resolve against a guessed size.
  if (!viewport) return fill ? <svg ref={svgRef} className={className} width="100%" height="100%" aria-hidden data-scene="true" data-path={path} data-fit="fill"/> : null
  const {width:logicalWidth,height:logicalHeight}=viewport
  const paintIds=Object.fromEntries(Object.keys(scene.paints??{}).map((name,index)=>[name,`${prefix}-paint-${index}`]))
  const clipIds:Record<string,string>=Object.fromEntries(Object.keys(scene.clips??{}).map((name,index)=>[name,`${prefix}-clip-${index}`]))
  const shadowed=usesShadow(scene.marks)
  if (shadowed) clipIds[shadowKey]=`${prefix}-shadow`
  const tileClipped=usesTileClip(scene.marks)
  if (tileClipped) clipIds[tileKey]=`${prefix}-tile`
  const blurValues=[...blurs(scene.marks)]
  blurValues.forEach((blur,index)=>{ clipIds[blurKey(blur)]=`${prefix}-blur-${index}` })
  // The host's soft shadow, sized from the scene's shorter side so it scales with the scene.
  const shade=Math.min(logicalWidth,logicalHeight)
  // A fill scene draws one layout unit per zoom/100 CSS px; a fixed scene is scaled to fit its measured box.
  const textScale=fill ? zoom : measured&&measured.width>0&&measured.height>0 ? Math.min(measured.width/logicalWidth,measured.height/logicalHeight) : undefined
  const viewportId=`${prefix}-viewport`
  const paints={...defaultPaints,...providedPaints,...Object.fromEntries(Object.entries(paintIds).map(([name,id])=>[name,`url(#${id})`]))}
  const sceneScope={...scope,$scene:{width:logicalWidth,height:logicalHeight,line:0,lines:1,...line}}
  const resolver:SceneResolver=(ref)=> {
    let value:unknown=sceneScope
    for (const key of ref.split('.')) {
      if (!value||typeof value!=='object'||!Object.hasOwn(value,key)) return undefined
      value=(value as Record<string,unknown>)[key]
    }
    return value
  }
  // A per-theme stop opacity follows the display theme; a host without one draws the dark value, its default theme.
  const dark=resolver('$env.theme')!=='light'
  const labelValue=typeof scene.equivalent==='string' ? scene.equivalent
    : typeof scene.equivalent==='number' ? scene.equivalent
    : 'ref' in scene.equivalent ? resolver(scene.equivalent.ref)
    : sceneNumber(scene.equivalent,resolver)
  const label=labelValue===undefined||labelValue===null ? scene.fallback ?? 'Unavailable' : String(labelValue)+(scene.unit??'')
  const defs=<defs>
    {Object.entries(scene.paints??{}).map(([name,paint])=>paintDefinition(paint,paintIds[name]!,providedPaints,dark,resolver,logicalWidth,logicalHeight))}
    {Object.entries(scene.clips??{}).map(([name,clip])=><clipPath key={name} id={clipIds[name]}>{clipMarkup(clip,resolver)}</clipPath>)}
    <clipPath id={viewportId}><rect width={logicalWidth} height={logicalHeight}/></clipPath>
    {/* Until the host fits it, the tile clip is the whole scene. */}
    {tileClipped&&<clipPath id={clipIds[tileKey]} data-tile-clip=""><path d={`M0 0H${logicalWidth}V${logicalHeight}H0Z`}/></clipPath>}
    {/* The region is in the user space of the group that casts the shadow, which a translate can move anywhere in the
        scene, so it spans a scene's width and height either side of that origin (HAK-273: a translated sun lost its top). */}
    {shadowed&&<filter id={clipIds[shadowKey]} filterUnits="userSpaceOnUse" x={-logicalWidth*1.1} y={-logicalHeight*1.1} width={logicalWidth*3.2} height={logicalHeight*3.2}>
      <feDropShadow dx={shade*0.004} dy={shade*0.01} stdDeviation={shade*0.012} floodColor="var(--hw-scene-shadow, #000)" floodOpacity={0.55}/>
    </filter>}
    {blurValues.map(blur=><filter key={blur} id={clipIds[blurKey(blur)]} filterUnits="userSpaceOnUse" x={-logicalWidth*1.1} y={-logicalHeight*1.1} width={logicalWidth*3.2} height={logicalHeight*3.2}>
      <feGaussianBlur stdDeviation={blur}/>
    </filter>)}
  </defs>
  return <svg ref={svgRef} className={className} width="100%" height="100%" viewBox={`0 0 ${logicalWidth} ${logicalHeight}`} preserveAspectRatio={viewport.preserve} data-fit={fill?'fill':undefined} aria-hidden={decorative||undefined} role={decorative?undefined:'img'} aria-label={decorative?undefined:label} data-scene="true" data-path={path}>
    {defs}
    <g clipPath={`url(#${viewportId})`}><LateContext.Provider value={late}><SceneTextScale.Provider value={textScale}>
      {scene.marks.map((mark,index)=><SceneMarkView key={index} mark={mark} resolve={resolver} paints={paints} clipIds={clipIds} path={String(index)} sweep={sweep}/>) }
    </SceneTextScale.Provider></LateContext.Provider>
    </g>
  </svg>
}
