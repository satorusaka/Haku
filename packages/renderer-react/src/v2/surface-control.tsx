// Surface controls (ADR-032): when a toggle, button, slider or stepper is a layout's root, the whole tile is the
// control and its surface shows the state. Content draws on the surface and never takes touches of its own.
import { useEffect, useRef, useState, type CSSProperties, type HTMLAttributes, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import type { V2WidgetNode } from '@haku/contracts'
import { display, evaluate, truthy } from './expressions.ts'
import { buttonAction, Icon, iconFor } from './primitives.tsx'
import { namedIcons } from './icons.ts'
import { SplitFace } from './split-stepper.tsx'
import { listOptions, optionLabel, stepOption } from './list-stepper.ts'
import { clamp, decimals, dragSlop, fixed, isNumber, sliderBounds, useHeld, useRangeGesture } from './range-gesture.ts'
import { warmthGradient } from './style.ts'
import { available, controlArgument, renderNode, Transition, valueLength, type Context } from './widget.tsx'
import { feedbackFor, requestedFor } from '../index.tsx'

export type SurfaceNode = Extract<V2WidgetNode, { type: 'toggle' | 'button' | 'slider' | 'stepper' }>
type ArticleProps = HTMLAttributes<HTMLElement> & Record<`data-${string}`, unknown> & { ref?: (element: HTMLElement | null) => void }


/**
 * The scope with the control's bound field set to the value it shows now (a requested switch state, a dragged or
 * stepped level), so the content on the surface agrees with the surface before the report catches up.
 */
function showing(context: Context, value: unknown, expr: unknown): Context {
  if (!expr || typeof expr !== 'object' || !('bind' in expr) || typeof expr.bind !== 'string') return context
  const [root = '', ...fields] = expr.bind.split('.')
  const input = context.scope.inputs[root]
  if (!input || !fields.length || root === 'setting' || root === 'item') return context
  const set = (current: unknown, [field, ...rest]: string[]): unknown => {
    const object = current !== null && typeof current === 'object' ? current as Record<string, unknown> : {}
    return { ...object, [field!]: rest.length ? set(object[field!], rest) : value }
  }
  return { ...context, scope: { ...context.scope, inputs: { ...context.scope.inputs, [root]: { ...input, value: set(input.value, fields) as never } } } }
}

/** The label a surface control reads out: the widget's label setting, or its title. */
export function controlLabel(context: Context) {
  return display(context.scope.settings.label ?? context.manifest.title)
}

/** Draws a surface control's content, or a default glyph when the author gave none. */
function Content({ node, context, path, fallback }: { node: SurfaceNode; context: Context; path: string; fallback?: ReactNode }) {
  if (!node.content) return <>{fallback}</>
  return <div className="hd2-surface-content" data-layout={node.contentLayout}>{node.content.map((child, index) => renderNode(child, context, `${path}.content.${index}`))}</div>
}

/**
 * Renders the widget's article for a surface-control layout. The article carries the finish and the state (lit,
 * pressed); the control inside it covers the whole tile.
 */
export function SurfaceArticle({ node, context, path, article, note, region }: { node: SurfaceNode; context: Context; path: string; article: ArticleProps; note?: ReactNode; region?: boolean }) {
  switch (node.type) {
    case 'toggle': return <SurfaceToggle node={node} context={context} path={path} article={article} note={note} region={region} />
    case 'button': return <SurfaceButton node={node} context={context} path={path} article={article} note={note} region={region} />
    case 'slider': return <SurfaceSlider node={node} context={context} path={path} article={article} note={note} region={region} />
    case 'stepper': return node.options ? <SurfaceListStepper node={node} context={context} path={path} article={article} note={note} region={region} />
      : <SurfaceStepper node={node} context={context} path={path} article={article} note={note} region={region} />
  }
}

/** A surface control's shell: the widget's article, or for a region (part of a tile, HAK-144) a plain element. */
function Shell({ region, children, ...props }: ArticleProps & { region?: boolean; children?: ReactNode }) {
  return region ? <div {...props} className="hd2-region">{children}</div> : <article {...props}>{children}</article>
}

type Props<T extends SurfaceNode['type']> = { node: Extract<SurfaceNode, { type: T }>; context: Context; path: string; article: ArticleProps; note?: ReactNode; region?: boolean }

/**
 * Taps only: a drag that starts on a switch or button pages the display instead and never fires the control
 * (ADR-032). Returns pointer handlers and a guard for the click.
 */
export function useTap(onTap: () => void) {
  const start = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  return {
    onPointerDown: (event: PointerEvent) => { start.current = { x: event.clientX, y: event.clientY, moved: false } },
    onPointerMove: (event: PointerEvent) => {
      const s = start.current
      if (s && !s.moved && Math.hypot(event.clientX - s.x, event.clientY - s.y) >= dragSlop) s.moved = true
    },
    onClick: () => {
      const moved = start.current?.moved ?? false
      start.current = null
      if (!moved) onTap()
    },
  }
}

/** Whether the widget may send this control's action now. */
function control(context: Context, input: string, action: string) {
  const interactive = !!context.onIntent && available(context, input, action)
  // A command still in flight never blocks the next one: the display sends the latest value when it settles.
  const ready = interactive && context.scope.inputs[input]?.availability === 'ready'
  return { interactive, ready }
}

function SurfaceToggle({ node, context, path, article, note, region }: Props<'toggle'>) {
  const reported = truthy(evaluate(node.value, context.scope))
  const isOn = requestedFor(context.feedback, node.input, node.action) ?? reported
  const arg = controlArgument(context, node.input, node.action)
  const { interactive, ready: canSend } = control(context, node.input, node.action)
  const ready = canSend && !!arg
  const chip = node.presentation === 'chip'
  const mixed = isOn && node.mixed !== undefined && truthy(evaluate(node.mixed, context.scope))
  // Stale or unavailable: the state shows as an outline in the key, not a lit surface, so it doesn't read as current.
  const dim = article['data-state'] === 'stale' || article['data-state'] === 'unavailable'
  const lit = isOn && !dim && !mixed
  // A lit chip already carries the state, and the check would sit outside its 40 px circle.
  const switchCue = lit && !chip && article['data-footprint'] === '1x1'
  const inner: Context = { ...(requestedFor(context.feedback, node.input, node.action) === undefined ? context : showing(context, isOn, node.value)), surface: { lit, chip, switchCue } }
  const send = () => { if (ready && arg) context.onIntent?.({ instanceId: context.widget.id, inputKey: node.input, action: node.action, args: { [arg]: !isOn } }) }
  const tap = useTap(send)
  // A 1×1 switch shows its state with its lit surface; a Material glyph also fills where it has a Fill drawing (ADR-037).
  const fallback = <Icon data={(node.icon && iconFor(node.icon, context)) ?? namedIcons.power_settings_new} weight={lit ? 'fill' : 'regular'} switchCue={switchCue} />
  return <Shell region={region} {...article} data-control="switch" data-lit={(!chip && isOn && !dim && !mixed) || undefined} data-chip-lit={(chip && isOn && !dim) || undefined}
    data-lit-outline={(isOn && dim) || undefined} data-mixed={(mixed && !chip && !dim) || undefined} data-interactive={interactive || undefined}>
    {/* Without the action (read-only, or offline with no actions) the tile is a readout, not a switch. */}
    {interactive ? <button type="button" role="switch" className="hd2-surface" aria-checked={mixed ? 'mixed' : isOn} aria-label={controlLabel(context)}
      aria-disabled={!ready || undefined} data-path={path} {...tap}>
      <Content node={node} context={inner} path={path} fallback={fallback} />
    </button> : <div className="hd2-surface" data-path={path}>
      <Content node={node} context={inner} path={path} fallback={fallback} />
    </div>}
    {note}
  </Shell>
}

function SurfaceButton({ node, context, path, article, note, region }: Props<'button'>) {
  // A button with action cases sends the action for the current value: a garage door opens, closes or stops.
  const action = buttonAction(node, context)
  const { interactive, ready: canSend } = control(context, node.input, action)
  const ready = canSend && (node.disabled === undefined || !truthy(evaluate(node.disabled, context.scope)))
  const label = node.label === undefined ? undefined : display(evaluate(node.label, context.scope))
  const args = Object.fromEntries(Object.entries(node.args ?? {}).map(([name, arg]) => {
    const value = evaluate(arg, context.scope)
    return [name, value === null || typeof value !== 'object' ? value : null]
  }))
  const send = () => { if (ready) context.onIntent?.({ instanceId: context.widget.id, inputKey: node.input, action, args }) }
  const tap = useTap(send)
  const fallback = <>{node.icon && <Icon data={iconFor(node.icon, context)} />}{label && <span className="hd2-text" data-role="title">{label}</span>}</>
  return <Shell region={region} {...article} data-control="button" data-interactive={interactive || undefined} data-action={node.actionCases ? action : undefined}>
    <button type="button" className="hd2-surface" aria-label={label ?? controlLabel(context)} aria-disabled={!ready || undefined}
      data-path={path} {...tap}>
      <Content node={node} context={{ ...context, surface: {} }} path={path} fallback={<div className="hd2-surface-content" data-fallback>{fallback}</div>} />
    </button>
    {note}
  </Shell>
}


function SurfaceSlider({ node: declared, context, path, article, note, region }: Props<'slider'>) {
  const node = sliderBounds(declared, context)
  const reported = evaluate(node.value, context.scope)
  const arg = controlArgument(context, node.input, node.action)
  const { interactive, ready } = control(context, node.input, node.action)
  const live = context.manifest.inputs[node.input]?.capability.startsWith('light.') ?? false
  const tap = node.tap
  const tapArg = tap ? controlArgument(context, node.input, tap.action) : undefined
  const tapReady = !!tap && !!tapArg && control(context, node.input, tap.action).ready
  const vertical = node.axis === 'vertical'
  // Slats draw a blind (Haku DS "Controls"): a tap or drag puts the blind's edge where the finger is.
  const slats = node.presentation === 'slats'
  const toggle = () => {
    if (!tap || !tapReady || !tapArg) return
    context.onIntent?.({ instanceId: context.widget.id, inputKey: node.input, action: tap.action, args: { [tapArg]: !truthy(evaluate(tap.value, context.scope)) } })
  }
  // Slats mark where the blind was last sent while it travels there (Jimmy, 6 Dec). Home Assistant doesn't report a
  // cover's target, so only a target set from this tile shows. It clears on arrival, or once the blind stops moving.
  const [target, setTarget] = useState<number | null>(null)
  // A motor stops near the target, not on it (the server confirms a cover position within 5%).
  const arrived = Math.max(node.step, (node.max - node.min) * 0.05)
  const moving = slats && !!node.stop && truthy(evaluate(node.stop.when, context.scope))
  const wasMoving = useRef(false)
  useEffect(() => {
    if (target !== null && ((isNumber(reported) && Math.abs(reported - target) <= arrived) || (wasMoving.current && !moving))) setTarget(null)
    wasMoving.current = moving
  }, [moving, reported, target, arrived])
  // Relative drag: the full tile length covers the full range, from wherever the finger starts.
  const range = useRangeGesture({
    reported, min: node.min, max: node.max, step: node.step, axis: node.axis, mode: slats ? 'absolute' : 'relative',
    interactive, ready, canSend: !!arg, live, feedback: feedbackFor(context.feedback, node.input, node.action), onTap: toggle,
    onSend: next => {
      if (slats) setTarget(next)
      context.onIntent?.({ instanceId: context.widget.id, inputKey: node.input, action: node.action, args: { [arg!]: next } })
    },
  })
  const { value, fraction, dragging } = range
  // Slats (Jimmy, 7 Dec): the finger moves the target line, and the slats show where the blind really is, travelling
  // to the line. After release the line stays at the target, and goes once the blind arrives or stops.
  const toFraction = (level: number) => clamp((level - node.min) / (node.max - node.min), 0, 1)
  const aim = slats ? dragging ?? target : null
  const showTarget = aim !== null && (dragging !== null || !isNumber(reported) || Math.abs(reported - aim) > arrived)
  const level = slats && isNumber(reported) ? toFraction(reported) : fraction
  const label = controlLabel(context)
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[event.key]
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggle(); return }
    if (step === undefined || !ready) return
    event.preventDefault()
    range.stepBy(step)
  }
  const shown = fixed(value, node.step)
  // On (its power, or any level without one) fills the glyph, like a lit switch.
  const on = tap ? truthy(evaluate(tap.value, context.scope)) : fraction > 0
  const stop = node.stop && truthy(evaluate(node.stop.when, context.scope)) ? node.stop : undefined
  return <Shell region={region} {...article} data-control="slider" data-axis={node.axis ?? 'horizontal'} data-dragging={dragging !== null || undefined}
    data-interactive={interactive || undefined} data-level={slats || fraction > 0 || undefined} data-presentation={slats ? 'slats' : undefined} data-open={(slats && level >= 1) || undefined}
    data-stop={stop ? '' : undefined} data-gradient={node.gradient}
    style={{ ...article.style, '--hd2-level': String(level), ...(showTarget ? { '--hd2-target': String(toFraction(aim!)) } : {}),
      ...(node.gradient === 'warmth' ? { '--hd2-warmth-gradient': warmthGradient(node.min, node.max, vertical ? 'to top' : 'to right') } : {}) } as CSSProperties}>
    <span className="hd2-level" aria-hidden><span className="hd2-level-fill" /><span className="hd2-level-edge" /><span className="hd2-level-edge" data-end />
      {showTarget && <span className="hd2-level-target" data-aiming={dragging !== null || undefined} />}</span>
    <div className="hd2-surface" role={interactive ? 'slider' : 'meter'} tabIndex={interactive ? 0 : undefined} aria-label={label} aria-orientation={vertical ? 'vertical' : 'horizontal'}
      aria-valuemin={node.min} aria-valuemax={node.max} aria-valuenow={shown} aria-disabled={(interactive && !ready) || undefined} data-path={path}
      {...range.handlers} onKeyDown={onKeyDown}>
      <Content node={node} context={{ ...(slats ? dragging : dragging ?? range.held) === null ? context : showing(context, shown, node.value), surface: { dragging: dragging === null ? undefined : shown, lit: on, closedCover: isNumber(reported) && shown === 0 } }} path={path}
        fallback={<div className="hd2-surface-content" data-fallback><span className="hd2-value" data-size="small">{display(shown)}</span></div>} />
    </div>
    {stop && <StopChip input={node.input} action={stop.action} context={context} />}
    {note}
  </Shell>
}

/**
 * The lit Stop chip a surface slider draws in its top trailing corner while the device moves (a blind). It sits beside
 * the surface, not on it, so its touches never set the level, and Stop goes out at once.
 */
function StopChip({ input, action, context }: { input: string; action: string; context: Context }) {
  const { interactive, ready } = control(context, input, action)
  // In a Studio preview it draws, inert, so the layout matches the device; on a display it needs the action.
  if (context.onIntent && !interactive) return null
  const send = () => { if (ready) context.onIntent?.({ instanceId: context.widget.id, inputKey: input, action, args: {} }) }
  return <button type="button" className="hd2-button hd2-stop-chip" data-presentation="chip" data-lit="" data-long-press="off"
    aria-label={`Stop ${controlLabel(context)}`} aria-disabled={!ready || undefined} onPointerDown={event => event.stopPropagation()} onClick={send}>
    <Icon data={namedIcons.stop} weight="fill" />
  </button>
}

/** A stepper sends one command this long after the last change, so a run of taps is one request. */
const stepperDebounceMs = 500
/** Hold to repeat: the first repeat after this delay, then one step per interval. */
const repeatDelayMs = 400
const repeatIntervalMs = 120

/** A stepper's bounds: its own, narrowed by `limits` that bind to numbers (a thermostat's range and step). */
export function stepperBounds(node: Extract<SurfaceNode, { type: 'stepper' }>, context: Context) {
  const bound = (expr: unknown) => { const value = expr === undefined ? undefined : evaluate(expr as never, context.scope); return isNumber(value) ? value : undefined }
  const [lowest, highest, size] = [node.min ?? 0, node.max ?? 0, node.step ?? 1]
  const min = Math.max(lowest, bound(node.limits?.min) ?? lowest)
  const max = Math.min(highest, bound(node.limits?.max) ?? highest)
  const step = bound(node.limits?.step) ?? size
  return min < max && step > 0 ? { min, max, step } : { min: lowest, max: highest, step: size }
}

function SurfaceStepper({ node: declared, context, path, article, note, region }: Props<'stepper'>) {
  const node = { ...declared, ...stepperBounds(declared, context) } as Props<'stepper'>['node'] & { min: number; max: number; step: number }
  const reported = evaluate(node.value, context.scope)
  // With no reported value (no data yet, or a unit that doesn't report one) the face shows a dash and the halves wait,
  // rather than showing the range's minimum as if it were the value.
  const known = isNumber(reported)
  const current = known ? reported : node.min
  const settled = useHeld(reported, feedbackFor(context.feedback, node.input, node.action))
  const value = settled.value ?? current
  // The latest local value, read by timers that outlive a render.
  const latest = useRef(value)
  latest.current = value
  const arg = controlArgument(context, node.input, node.action)
  const { interactive, ready } = control(context, node.input, node.action)
  const split = node.presentation === 'split'
  // A split stepper is always vertical: + above −.
  const vertical = split || node.axis === 'vertical'
  const debounce = useRef<ReturnType<typeof setTimeout>>(undefined)
  const repeat = useRef<{ timer: ReturnType<typeof setTimeout>; fired: boolean } | null>(null)
  useEffect(() => () => { clearTimeout(debounce.current); if (repeat.current) clearTimeout(repeat.current.timer) }, [])
  // Timers call the latest render's commit, so they see the current report and readiness.
  const commit = useRef(() => {})
  commit.current = () => {
    const next = latest.current
    if (!ready || !arg || next === reported) return
    settled.sent(next)
    context.onIntent?.({ instanceId: context.widget.id, inputKey: node.input, action: node.action, args: { [arg]: next } })
  }
  // The number changes at once; the command goes out once the changes stop.
  const step = (direction: number) => {
    if (!ready || (!known && settled.value === null)) return
    const next = fixed(clamp(latest.current + direction * node.step, node.min, node.max), node.step)
    if (next === latest.current) return
    latest.current = next
    settled.hold(next)
    clearTimeout(debounce.current)
    debounce.current = setTimeout(() => commit.current(), stepperDebounceMs)
  }
  // A drag that starts on a half pages the display: it stops any repeat and the release does not step.
  const press = useRef<{ x: number; y: number; moved: boolean } | null>(null)
  const stopRepeat = () => { if (repeat.current) clearTimeout(repeat.current.timer) }
  const startRepeat = (event: PointerEvent, direction: 1 | -1) => {
    press.current = { x: event.clientX, y: event.clientY, moved: false }
    stopRepeat()
    const tick = (delay: number) => {
      repeat.current = { fired: true, timer: setTimeout(() => { step(direction); tick(repeatIntervalMs) }, delay) }
    }
    repeat.current = { fired: false, timer: setTimeout(() => { step(direction); tick(repeatIntervalMs) }, repeatDelayMs) }
  }
  const label = controlLabel(context)
  const text = known || settled.value !== null ? new Intl.NumberFormat(context.scope.locale, {
    minimumFractionDigits: decimals(node.step), maximumFractionDigits: decimals(node.step) }).format(value) + (node.unit ?? '') : '—'
  const shown = <span className="hd2-value" data-size={vertical ? 'medium' : 'small'} data-chars={valueLength(text)}>
    <Transition kind={node.transition ?? 'numberRoll'} value={text}>{text}</Transition>
  </span>
  const half = (direction: 1 | -1) => <button type="button" className="hd2-half" data-long-press="off" data-direction={direction > 0 ? 'increase' : 'decrease'}
    aria-label={direction > 0 ? 'Increase' : 'Decrease'} aria-disabled={!ready || (!known && settled.value === null) || (direction > 0 ? value >= node.max : value <= node.min) || undefined}
    onPointerDown={event => startRepeat(event, direction)} onPointerUp={stopRepeat} onPointerLeave={stopRepeat} onPointerCancel={stopRepeat}
    onPointerMove={event => {
      const p = press.current
      if (p && !p.moved && Math.hypot(event.clientX - p.x, event.clientY - p.y) >= dragSlop) { p.moved = true; stopRepeat() }
    }}
    onClick={() => {
      // A hold that already repeated has made its changes, and a drag pages; a plain tap (or keyboard press) steps once.
      const held = repeat.current?.fired ?? false
      const moved = press.current?.moved ?? false
      repeat.current = null
      press.current = null
      if (!held && !moved) step(direction)
    }}>
    <Icon data={direction > 0 ? namedIcons.add : namedIcons.remove} />
  </button>
  return <Shell region={region} {...article} data-control="stepper" data-axis={vertical ? 'vertical' : node.axis ?? 'horizontal'} data-presentation={split ? 'split' : undefined} data-interactive={interactive || undefined}>
    <div className="hd2-surface" role="spinbutton" tabIndex={interactive ? 0 : -1} aria-label={label} aria-valuemin={node.min} aria-valuemax={node.max}
      aria-valuenow={known || settled.value !== null ? value : undefined} aria-disabled={!ready || undefined} data-path={path}
      onKeyDown={event => {
        const direction = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[event.key]
        if (direction === undefined) return
        event.preventDefault()
        step(direction)
      }}>
      {vertical ? <>{half(1)}{half(-1)}</> : <>{half(-1)}{half(1)}</>}
      {split ? <SplitFace caption={node.caption === undefined ? undefined : display(evaluate(node.caption, context.scope))} controls={node.controls}>{shown}</SplitFace>
        : <div className="hd2-stepper-face" aria-hidden>
          {vertical && <Content node={node} context={{ ...(settled.value === null ? context : showing(context, value, node.value)), surface: {} }} path={path} />}
          {shown}
        </div>}
    </div>
    {note}
  </Shell>
}

/**
 * A list stepper (`options`): up moves to the next option and down to the previous, with no wrap. The option shows at
 * once and the action goes out, with the option as its argument, once the taps stop. A value outside the options sits
 * before the first: up goes to the first option and down is disabled. Taps only (no hold to repeat).
 */
function SurfaceListStepper({ node, context, path, article, note, region }: Props<'stepper'>) {
  const options = listOptions(node.options ? evaluate(node.options as never, context.scope) : undefined)
  const reported = evaluate(node.value, context.scope)
  const settled = useHeld<string>(reported, context.feedback)
  const value = settled.value ?? reported
  const latest = useRef<unknown>(value)
  latest.current = value
  const arg = controlArgument(context, node.input, node.action)
  const { interactive, ready } = control(context, node.input, node.action)
  const debounce = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(debounce.current), [])
  const commit = useRef(() => {})
  commit.current = () => {
    const next = latest.current
    if (!ready || !arg || typeof next !== 'string' || next === reported) return
    settled.sent(next)
    context.onIntent?.({ instanceId: context.widget.id, inputKey: node.input, action: node.action, args: { [arg]: next } })
  }
  const step = (direction: 1 | -1) => {
    const next = ready ? stepOption(options, latest.current, direction) : undefined
    if (next === undefined) return
    latest.current = next
    settled.hold(next)
    clearTimeout(debounce.current)
    debounce.current = setTimeout(() => commit.current(), stepperDebounceMs)
  }
  const up = useTap(() => step(1))
  const down = useTap(() => step(-1))
  const split = node.presentation === 'split'
  const text = typeof value === 'string' ? optionLabel(value, node.labels) : '—'
  const shown = <span className="hd2-value" data-size="medium" data-chars={valueLength(text)}>
    <Transition kind={node.transition ?? 'numberRoll'} value={text}>{text}</Transition>
  </span>
  const half = (direction: 1 | -1, tap: ReturnType<typeof useTap>) => <button type="button" className="hd2-half" data-long-press="off" data-direction={direction > 0 ? 'increase' : 'decrease'}
    aria-label={direction > 0 ? 'Next option' : 'Previous option'} aria-disabled={!ready || stepOption(options, value, direction) === undefined || undefined} {...tap}>
    <Icon data={direction > 0 ? namedIcons.keyboard_arrow_up : namedIcons.keyboard_arrow_down} />
  </button>
  return <Shell region={region} {...article} data-control="stepper" data-axis="vertical" data-presentation={split ? 'split' : undefined} data-interactive={interactive || undefined}>
    <div className="hd2-surface" role="spinbutton" tabIndex={interactive ? 0 : -1} aria-label={controlLabel(context)} aria-valuetext={typeof value === 'string' ? text : undefined}
      aria-disabled={!ready || undefined} data-path={path}
      onKeyDown={event => {
        const direction = ({ ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 } as const)[event.key as 'ArrowUp']
        if (direction === undefined) return
        event.preventDefault()
        step(direction)
      }}>
      {half(1, up)}{half(-1, down)}
      {split ? <SplitFace caption={node.caption === undefined ? undefined : display(evaluate(node.caption, context.scope))} controls={node.controls}>{shown}</SplitFace>
        : <div className="hd2-stepper-face" aria-hidden>
          <Content node={node} context={{ ...(settled.value === null ? context : showing(context, value, node.value)), surface: {} }} path={path} />
          {shown}
        </div>}
    </div>
    {note}
  </Shell>
}
