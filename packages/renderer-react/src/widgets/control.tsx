import { useConfirm } from './confirm.ts'
import { useContext, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from 'react'
import { conditionMatches, rangeLimits, stepDomain, type WidgetNode } from '@haku/contracts/widgets'
import { read, type Scope, type WidgetIntent, type WidgetResource } from './model.ts'
import { IntentStream, confirms, resolvePolicy, settleMs } from './stream.ts'
import { useMotionHost } from './motion.tsx'
import { useThumbDrag } from './thumb-drag.ts'
import { warmthGradient } from './warmth.ts'
import { useNumberGlide } from './control-glide.ts'
import { readout } from './glide-math.ts'
import { AppearContext, CountingContext } from './motion.tsx'
import type { ListRow } from './fitted-list.tsx'
import { useHold } from './held.ts'
import { glyphDuration, moveDuration, travelDuration } from './motion-tokens.ts'

type ControlNode = Extract<WidgetNode,{type:'toggle'|'range'|'stepper'|'button'}>
type Props = {
  node: ControlNode
  scope: Scope
  resource?: WidgetResource
  onIntent?: (request: WidgetIntent) => Promise<void>
  children: (state: Scope, part?:'increment'|'decrement') => ReactNode
  /** In a loading skeleton the state is sample data, so a switch draws off rather than lit (doc 30). */
  redacted?: boolean
  /** A switch whose `[data-thumb]` child can be dragged across, as the drawer's switches. */
  thumb?: boolean
  /** An accent button's own colour, resolved from the widget's palette. */
  color?: string
}

/** A button's arguments, with those that read its row filled in; undefined while one of them has no value (HAK-616). */
function buttonArgs(node: Extract<ControlNode,{type:'button'}>, scope: Scope): WidgetIntent['args'] | undefined {
  if (node.sendValue !== undefined) return {[node.arg!]:node.sendValue}
  const args = Object.entries(node.args ?? {}).map(([name,value]) => [name, read(value,scope)] as const)
  return args.every(([,value]) => ['string','number','boolean'].includes(typeof value)) ? Object.fromEntries(args) as WidgetIntent['args'] : undefined
}

export function Control(props: Props) {
  const { node, resource, scope, onIntent } = props
  const policy = resolvePolicy(node.policy, resource?.policies?.[node.action.name])
  const value = read(node.value, scope)
  const range = node.type === 'range' && (!node.tap || typeof value === 'number' || !!resource?.actions.includes(node.action.name))
  const limits = node.type==='range' ? rangeLimits(node,scope) : undefined
  const action = node.type==='range' && !range ? node.tap : node
  const actual = read(action?.value, scope)
  const ready = !!(resource?.availability === 'ready' && onIntent && action &&
    (node.type==='stepper' ? policy && (stepDomain(node,resource.report)?.index(actual) ?? -1)>=0 :
      node.type === 'button' ? (!node.disabled?.length || !conditionMatches(node.disabled,scope)) && !!buttonArgs(node,scope) : range ? limits && policy && (typeof actual === 'number' || actual == null) : typeof actual === 'boolean') && resource.actions.includes(action.action.name))
  // A new binding starts over with fresh local state. Anything a state frame can change (actions, readiness, limits, the
  // policy) is read on each render instead: remounting on it dropped a drag in progress.
  return <Surface {...props} key={JSON.stringify([resource?.id,node.action,node.type,range])}
    actual={actual} ready={ready} range={range} />
}

function Surface({node, resource, onIntent, scope, children, actual, ready, range, redacted, thumb, color}: Props & {
  actual:unknown; ready:boolean; range:boolean
}) {
  const policy = resolvePolicy(node.policy,resource?.policies?.[node.action.name])
  // Drawn after the tile settled, such as pause taking play's place: its glyph fades in (style.css). Once only: CSS
  // starts an animation again when a hidden element is shown, as a paged list does with its rows (HAK-752).
  const tileSettled = useContext(AppearContext)
  const [appeared,setAppeared] = useState(() => tileSettled.current)
  useEffect(() => {
    if (!appeared) return
    // A few frames over, so the fade has always finished.
    const timer = setTimeout(() => setAppeared(false), glyphDuration + 100)
    return () => clearTimeout(timer)
  }, [appeared])
  const [target,setTarget] = useState<number|boolean|string>()
  const [commandPending,setCommandPending] = useState(false)
  const sending = useRef(false)
  // The list row this button is on: its key goes with the command, and its words describe the button.
  const row = scope.$row as ListRow | undefined
  const press = useConfirm(node.type === 'button' ? node : undefined)
  const [draft,setDraft] = useState<number>()
  const [error,setError] = useState<string>()
  const drag = useRef<{id:number; start:number; x:number; y:number; initial:number; moved:boolean; sent?:number} | undefined>(undefined)
  const sink = useRef(onIntent)
  const stream = useRef<IntentStream | undefined>(undefined)
  const settle = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useLayoutEffect(() => { sink.current = onIntent },[onIntent])
  useLayoutEffect(() => {
    const queue = new IntentStream(async request => {
      clearTimeout(settle.current)
      try {
        await sink.current!(request)
        // Taken but never reported as asked (the device chose another value): stop holding the asked-for one.
        settle.current = setTimeout(() => setTarget(undefined), settleMs)
      }
      finally {
        if (node.type === 'button') {
          sending.current = false
          setCommandPending(false)
        }
      }
    }, () => {
      setTarget(undefined)
      setDraft(undefined)
      drag.current = undefined
      setError('rejected')
    }, Math.max(0,resource?.minIntervalMs ?? 500))
    stream.current = queue
    return () => { queue.dispose(); clearTimeout(settle.current) }
  }, [resource?.minIntervalMs,node.type])
  const deviceStep = node.type === 'range' ? rangeLimits(node,scope)?.step : undefined
  useLayoutEffect(() => {
    if (target === undefined) return
    const reported = typeof target === 'boolean' && node.type === 'range' ? read(node.tap?.value,scope) : actual
    if (confirms(reported,target,typeof target === 'number' ? deviceStep : undefined)) { setTarget(undefined); clearTimeout(settle.current) }
  },[actual,target,node,scope,deviceStep])
  // A travelling device (a moving cover) that stops, from Stop or anywhere else, drops the target it was heading for.
  const travelling = node.type === 'range' && !!node.travel?.length && conditionMatches(node.travel,scope)
  const wasTravelling = useRef(travelling)
  useLayoutEffect(() => {
    if (wasTravelling.current && !travelling) setTarget(undefined)
    wasTravelling.current = travelling
  },[travelling])
  const send = (value:number|boolean|string, control:Pick<ControlNode,'action'|'arg'> = node) => {
    if (!control.arg || !ready || !resource?.actions.includes(control.action.name)) return
    setError(undefined)
    setTarget(value)
    const extra = node.type === 'toggle' && node.args ? Object.fromEntries(Object.entries(node.args).map(([name,arg]) => [name,read(arg,scope)])) as WidgetIntent['args'] : {}
    stream.current?.queue({input:control.action.input,action:control.action.name,args:{...extra,[control.arg]:value},...(row ? {row:row.key} : {})})
  }
  // A dropped slider holds where it was let go until the device reports, whatever the feedback policy, so it never jumps
  // back to the old value first. Otherwise optimistic feedback shows the asked-for value and confirmed waits. A range with
  // no value yet (a light's warmth while it shows a colour) shows the value asked for too, as v2's.
  // Optimistic, the tile reads the asked-for value at the control's field too (its state line, its glyphs).
  useHold(row ? undefined : node.value?.ref, policy?.feedback === 'optimistic' && target !== undefined && typeof target === typeof actual ? target : undefined)
  const held = range && typeof target === 'number'
  const shown = draft ?? (held ? target : policy?.feedback === 'optimistic' && typeof target === typeof actual ? target : actual)
  // A switch's thumb rests on the asked-for state until the device reports it, and can be dragged across (`thumb`).
  const switchAction = node.type === 'toggle' ? node : node.type === 'range' ? node.tap : undefined
  const switchOn = typeof target === 'boolean' ? target : !!shown
  // A draggable switch draws the state its thumb rests on, so the track and glyph never disagree with the thumb.
  const value = (thumb && node.type === 'toggle' ? switchOn : shown) ?? null
  const thumbDrag = useThumbDrag(2, index => { if (switchAction && (index === 1) !== switchOn) send(index === 1,switchAction) })
  // The renderer eases what the control draws between values (HAK-350): a travelling device over the travel duration, so
  // a moving blind's slats and reading move as one; anything else over the move duration. Under a finger, it follows 1:1.
  // A stepper's values are steps, so they roll rather than count.
  const glideFor = travelling ? travelDuration : moveDuration
  // A button is busy while its command is on its way, or while the widget says so (an update under way).
  const busy = commandPending || node.type === 'button' && !!node.busy?.length && conditionMatches(node.busy,scope)
  const drawnValue = useNumberGlide(value, glideFor, node.type === 'range' && draft === undefined, travelling)
  const drawnActual = useNumberGlide(actual, glideFor, node.type === 'range', travelling)
  const drawn = drawnValue.value
  // Read-outs count in the destination's precision; the fill below uses the unrounded glide.
  const state = {actual:readout(drawnActual.value, actual) ?? null, target:target ?? null, value:readout(drawn, value) ?? null, draft:draft ?? null, disabled:!ready, pending:target !== undefined || busy, error:error ?? null}
  // A rejection shows on the tile, in the host's words (its state line, else a corner mark), not inside the control.
  const content = <CountingContext.Provider value={drawnValue.moving || drawnActual.moving}>
    {children(state)}
  </CountingContext.Provider>
  if (node.type==='stepper') {
    return <Stepper node={node} domain={stepDomain(node,resource?.report ?? null)}
      state={state} send={send} delivery={policy?.send} visuals={children}>{content}</Stepper>
  }
  if (node.type==='button') return <button ref={press.ref} type="button" className="hw-control" aria-label={node.label} aria-describedby={row?.id} data-appear={appeared || undefined}
    data-look={node.shape && (node.look ?? 'regular')} data-size={node.size} data-confirming={press.armed || undefined}
    data-color={node.color} style={color ? {'--hw-lit-key':color} as CSSProperties : undefined}
    onKeyDown={event => { if (node.confirm && event.repeat) event.preventDefault() }}
    data-input={node.action.input} data-action={node.action.name} data-blocked={!ready || undefined}
    data-plain={node.plain} data-emphasis={node.emphasis} data-shape={node.shape} data-outset={node.outset} aria-disabled={!ready || undefined} aria-busy={busy} data-pending={busy}
    onClick={() => {
      if (!ready || busy || !onIntent || !stream.current || sending.current || !press.confirmed()) return
      const args = buttonArgs(node,scope)
      if (!args) return
      sending.current = true
      setCommandPending(true)
      setError(undefined)
      stream.current.queue({input:node.action.input,action:node.action.name,args,...(row ? {row:row.key} : {})})
    }}>{content}</button>
  if (node.type === 'toggle' || !range) {
    const action = switchAction
    const dragging = thumb && thumbDrag.x !== undefined
    return <button className="hw-control" type="button" role="switch" aria-label={node.label} aria-describedby={row?.id}
      {...(thumb && ready ? thumbDrag.handlers : {})} data-dragging={dragging || undefined} data-on={thumb ? switchOn || undefined : undefined}
      style={thumb ? {'--hw-thumb-index':switchOn ? 1 : 0,...(dragging ? {'--hw-thumb-x':`${thumbDrag.x}px`} : {})} as CSSProperties : undefined}
      data-input={node.action.input} data-action={action?.action.name} data-blocked={!ready || undefined}
      data-plain={node.type==='toggle' ? node.plain : undefined}
      data-emphasis={node.type==='toggle' ? node.emphasis : undefined} data-outset={node.type==='toggle' ? node.outset : undefined}
      aria-checked={!redacted && !!shown} aria-disabled={!ready || undefined} data-pending={target !== undefined} onClick={() => action && send(thumb ? !switchOn : !shown,action)}>{content}</button>
  }
  const { tap } = node
  const { min,max,step } = rangeLimits(node,scope) ?? node
  const relative = node.drag==='relative'
  const vertical = node.axis==='vertical'
  const coordinate = (event:PointerEvent<HTMLDivElement>) => vertical ? event.clientY : event.clientX
  const clamp = (x:number) => Math.min(max,Math.max(min,min + Math.round((x-min)/step)*step))
  function pointerValue(event:PointerEvent<HTMLDivElement>, gesture:NonNullable<typeof drag.current>) {
    const rect = event.currentTarget.getBoundingClientRect()
    const reversed = vertical || getComputedStyle(event.currentTarget).direction==='rtl'
    const length = vertical ? rect.height : rect.width
    if (!length) return gesture.initial
    const ratio = relative
      ? (coordinate(event)-gesture.start)/length
      : (coordinate(event)-(vertical ? rect.top : rect.left))/length
    const signed = reversed ? -ratio : ratio
    const next = relative
      ? gesture.initial+signed*(max-min)
      : min+(signed+(reversed ? 1 : 0))*(max-min)
    return clamp(next)
  }
  function cancel() {
    if (!drag.current) return
    drag.current = undefined
    setDraft(undefined)
    stream.current?.cancelQueued()
    setTarget(undefined)
  }
  function toggle() {
    const power = read(tap?.value,scope)
    if (tap && typeof power === 'boolean') send(!power,tap)
  }
  return <div className="hw-control" data-input={node.action.input} data-action={node.action.name} data-blocked={!ready || undefined} data-track={node.track} data-pending={target !== undefined} tabIndex={ready ? 0 : -1} role="slider" aria-label={node.label} aria-orientation={vertical ? 'vertical' : 'horizontal'}
    data-axis={vertical ? 'vertical' : 'horizontal'} data-drag-mode={node.drag ?? 'absolute'} data-gradient={node.gradient} data-active={draft !== undefined || undefined}
    style={{'--at':typeof drawn==='number' ? (Math.min(max,Math.max(min,drawn))-min)/(max-min) : 0,...(node.gradient === 'warmth' ? {'--hw-range-gradient':warmthGradient(min,max,vertical ? 'to top' : 'to right')} : {})} as CSSProperties}
    aria-disabled={!ready} aria-valuemin={min} aria-valuemax={max} aria-valuenow={typeof value === "number" && rangeLimits(node,scope) ? Math.min(max,Math.max(min,value)) : undefined}
    onKeyDown={e => {
      if (!ready) return
      const keys:Record<string,number> = { Home:min, End:max, ArrowUp:Number(value)+step,
        ArrowRight:Number(value)+step, ArrowDown:Number(value)-step, ArrowLeft:Number(value)-step }
      if (Object.hasOwn(keys,e.key)) { e.preventDefault(); send(clamp(keys[e.key]!)) }
      if (tap && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); if (!e.repeat) toggle() }
    }}
    onPointerDown={e => {
      if (!ready || !e.isPrimary || e.button !== 0) return
      drag.current = { id:e.pointerId,start:coordinate(e),x:e.clientX,y:e.clientY,initial:typeof value==='number' ? value : min,moved:false }
      e.currentTarget.setPointerCapture(e.pointerId)
    }}
    onPointerMove={e => {
      const d = drag.current
      if (!d || d.id !== e.pointerId || (!d.moved && Math.abs(coordinate(e)-d.start) < 4)) return
      d.moved = true
      const next = pointerValue(e,d)
      setDraft(next)
      if (policy?.send === 'continuous' && d.sent !== next) { d.sent = next; send(next) }
    }}
    onPointerUp={e => {
      const d = drag.current
      if (!d || d.id !== e.pointerId) return
      drag.current = undefined
      setDraft(undefined)
      if (!d.moved && tap) {
        if (Math.hypot(e.clientX-d.x,e.clientY-d.y) < 4) toggle()
      } else {
        const next = pointerValue(e,d)
        if (d.sent !== next) send(next)
      }
    }}
    onPointerCancel={cancel} onLostPointerCapture={cancel}>
    {/* The tick ruler of a tile-sized slider (HAK-360) and the level wash; both go when the level meter is off (HAK-354).
        A relative fill at its top has no edge to show, but a warmth gradient's edge marks the value, at the cool end too (v2). */}
    {node.meter !== undefined && read(node.meter,scope) === false ? null : <>
      {node.track === undefined && <span className="hw-ruler" aria-hidden />}
      {node.track === undefined && <Ticks at={typeof drawn==='number' ? (Math.min(max,Math.max(min,drawn))-min)/(max-min) : 0} vertical={vertical} />}
      {node.track === undefined && vertical && <Ticks mirror at={typeof drawn==='number' ? (Math.min(max,Math.max(min,drawn))-min)/(max-min) : 0} vertical />}
      <span className="hw-fill" aria-hidden data-positive={typeof value==='number' && value>min && (node.drag!=='relative' || !!node.gradient || value<max)}
        style={{[vertical ? 'height' : 'width']: (typeof drawn==='number' ? (Math.min(max,Math.max(min,drawn))-min)/(max-min)*100 : 0)+'%'}} />
    </>}
    {content}
    {node.track === undefined && <div className="hw-over" aria-hidden>{content}</div>}
  </div>
}

/** Mock: a ruler of real ticks. The one at the level stands tall; the ones it leaves settle behind it, as in iOS Photos.
    The first and last tick are only for the lowest and highest level, where the wash clears or fills the tile. */
function Ticks({at,vertical,mirror}:{at:number;vertical:boolean;mirror?:boolean}) {
  const { level } = useMotionHost()
  const track = useRef<HTMLSpanElement>(null)
  const last = useRef<number | undefined>(undefined)
  const [count,setCount] = useState(24)
  useLayoutEffect(() => {
    const el = track.current
    if (!el) return
    const measure = () => {
      const length = vertical ? el.clientHeight : el.clientWidth
      if (length) setCount(Math.max(8,Math.round(length/(length < 110 ? 5 : 7)/4)*4))
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  },[vertical])
  const index = at <= 0 ? 0 : at >= 1 ? count : Math.min(count-1,Math.max(1,Math.round(at*count)))
  useLayoutEffect(() => {
    const from = last.current
    last.current = index
    const el = track.current
    if (!el || getComputedStyle(el).display === 'none') return
    el.parentElement!.style.setProperty('--ia',String(index/count))
    el.parentElement!.dataset.end = index === 0 ? 'min' : index === count ? 'max' : ''
    if (from === undefined || from === index || level !== 'full') return
    const step = from < index ? 1 : -1
    for (let i = from; i !== index; i += step) {
      const tick = el.children[i] as HTMLElement | undefined
      if (!tick) continue
      const wake = tick.animate([{transform:'scale(var(--wx),var(--wy))',opacity:1},{transform:'none',opacity:getComputedStyle(tick).opacity}],{duration:260,easing:'cubic-bezier(.3,.1,.5,1)'})
      // Ticks passed within one frame were left at different moments, so they are at different heights.
      wake.currentTime = Math.min(200,(Math.abs(index-i)-1)*28)
    }
  },[index,count,level])
  return <span ref={track} className={mirror ? "hw-ticks hw-ticks-mirror" : "hw-ticks"} aria-hidden>{Array.from({length:count+1},(_,i) =>
    <i key={i} data-now={i===index || undefined} data-past={i<index || undefined} data-major={i%(count/2)===0 || undefined} style={{'--i':i/count} as CSSProperties} />)}</span>
}

function Stepper({node,domain,state,send,delivery,visuals,children}:{
  node:Extract<ControlNode,{type:'stepper'}>
  domain:ReturnType<typeof stepDomain>
  state:Scope
  send:(v:number|string)=>void
  delivery?:'continuous'|'release'
  visuals:Props['children']
  children:ReactNode
}) {
  const [held,setHeld] = useState<string|number>()
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const pointer = useRef<number | undefined>(undefined)
  const last = useRef<string|number|undefined>(undefined)
  const clear = () => {
    clearTimeout(timer.current)
    pointer.current = undefined
    last.current = undefined
    setHeld(undefined)
  }
  useLayoutEffect(()=>{
    window.addEventListener('blur',clear)
    return ()=>{clearTimeout(timer.current);window.removeEventListener('blur',clear)}
  },[node])
  useLayoutEffect(()=>{ if (state.error || state.disabled) clear() },[state.error,state.disabled])
  const current = held ?? state.target ?? state.actual
  const index = domain?.index(current) ?? -1
  function part(dir:-1|1) {
    const name = dir<0?'decrement':'increment'
    const next = index < 0 ? undefined : domain?.at(index+dir)
    const disabled = !!state.disabled || next===undefined
    function repeat() {
      if (!domain || pointer.current===undefined) return
      const value = domain.at(domain.index(last.current ?? current)+dir)
      if (value===undefined) return
      last.current = value
      setHeld(value)
      if (delivery==='continuous') send(value)
      timer.current = setTimeout(repeat,160)
    }
    return <button type="button" aria-label={(dir<0?'Decrease ':'Increase ')+node.label}
      data-step={name} data-long-press="off" data-bound={next===undefined && !state.disabled || undefined} aria-disabled={disabled} tabIndex={disabled?-1:0}
      onPointerDown={e=>{
        if (disabled || !e.isPrimary || e.button!==0 || pointer.current!==undefined) return
        pointer.current = e.pointerId
        e.currentTarget.setPointerCapture(e.pointerId)
        timer.current = setTimeout(repeat,450)
      }}
      onPointerUp={e=>{
        if (e.pointerId!==pointer.current) return
        const final = last.current ?? next
        if (final!==undefined && (delivery!=='continuous'||last.current===undefined)) send(final)
        clear()
      }}
      onPointerCancel={clear} onLostPointerCapture={clear}
      onClick={e=>{ if (!disabled && e.detail===0 && next!==undefined) send(next) }}>
      {visuals({...state,disabled},name)}
    </button>
  }
  return <div role="group" aria-label={node.label} className="hw-stepper" data-input={node.action.input} data-action={node.action.name} data-blocked={state.disabled || undefined} data-axis={node.axis} data-controls={node.controls} data-plain={node.plain || undefined} data-pending={!!state.pending}>
    {part(-1)}
    <output aria-live="polite">{held===undefined ? children : visuals({...state,value:held,draft:held})}</output>
    {part(1)}
  </div>
}
