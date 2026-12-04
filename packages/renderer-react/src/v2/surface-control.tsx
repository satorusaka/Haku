// Surface controls (ADR-032): when a toggle, button, slider or stepper is a layout's root, the whole tile is the
// control and its surface shows the state. Content draws on the surface and never takes touches of its own.
import { useEffect, useRef, useState, type CSSProperties, type HTMLAttributes, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import type { V2WidgetNode } from '@haku/contracts'
import { display, evaluate, truthy } from './expressions.ts'
import { Icon, iconFor } from './primitives.tsx'
import { namedIcons } from './icons.ts'
import { SplitFace } from './split-stepper.tsx'
import { listOptions, optionLabel, stepOption } from './list-stepper.ts'
import { available, controlArgument, renderNode, Transition, valueLength, type Context } from './widget.tsx'

export type SurfaceNode = Extract<V2WidgetNode, { type: 'toggle' | 'button' | 'slider' | 'stepper' }>
type ArticleProps = HTMLAttributes<HTMLElement> & Record<`data-${string}`, unknown>

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const snap = (value: number, min: number, step: number) => min + Math.round((value - min) / step) * step
const decimals = (step: number) => (String(step).split('.')[1] ?? '').length
const fixed = (value: number, step: number) => Number(value.toFixed(decimals(step)))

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
  return <div className="hd2-surface-content">{node.content.map((child, index) => renderNode(child, context, `${path}.content.${index}`))}</div>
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

/** A drag must travel this far (CSS px) before it counts as a drag rather than a tap. */
const dragSlop = 6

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
  const isOn = context.feedback?.requested ?? reported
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
  const inner: Context = { ...(context.feedback?.requested === undefined ? context : showing(context, isOn, node.value)), surface: { lit, chip, switchCue } }
  const send = () => { if (ready && arg) context.onIntent?.({ instanceId: context.widget.id, inputKey: node.input, action: node.action, args: { [arg]: !isOn } }) }
  const tap = useTap(send)
  // A 1×1 switch shows its state with its lit surface; a Material glyph also fills where it has a Fill drawing (ADR-037).
  const fallback = <Icon data={(node.icon && iconFor(node.icon, context)) ?? namedIcons.power} weight={lit ? 'fill' : 'regular'} switchCue={switchCue} />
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
  const { interactive, ready: canSend } = control(context, node.input, node.action)
  const ready = canSend && (node.disabled === undefined || !truthy(evaluate(node.disabled, context.scope)))
  const label = node.label === undefined ? undefined : display(evaluate(node.label, context.scope))
  const args = Object.fromEntries(Object.entries(node.args ?? {}).map(([name, arg]) => {
    const value = evaluate(arg, context.scope)
    return [name, value === null || typeof value !== 'object' ? value : null]
  }))
  const send = () => { if (ready) context.onIntent?.({ instanceId: context.widget.id, inputKey: node.input, action: node.action, args }) }
  const tap = useTap(send)
  const fallback = <>{node.icon && <Icon data={iconFor(node.icon, context)} />}{label && <span className="hd2-text" data-role="title">{label}</span>}</>
  return <Shell region={region} {...article} data-control="button" data-interactive={interactive || undefined}>
    <button type="button" className="hd2-surface" aria-label={label ?? controlLabel(context)} aria-disabled={!ready || undefined}
      data-path={path} {...tap}>
      <Content node={node} context={{ ...context, surface: {} }} path={path} fallback={<div className="hd2-surface-content" data-fallback>{fallback}</div>} />
    </button>
    {note}
  </Shell>
}


/** How often a slider sends while dragging a light, so the room follows the finger without flooding the hub. */
const sliderThrottleMs = 500

/** The longest a control shows its own value with nothing settling it: past the display's 8 s command deadline. */
const holdMs = 10000

/**
 * The value a control shows after a change until the device settles it (optimistic rendering). It lets go when a report
 * matches it, when the command for it finishes (the report then stands, even if the device rounded it), or when a
 * command fails, gets no reply or reports something else, so the device's value shows again with its tag. A report for
 * an earlier value, from commands still catching up with a run of taps, never shows: the control goes straight from
 * the value asked for to the one confirmed.
 */
export function useHeld<T extends number | string = number>(reported: unknown, feedback: Context['feedback']) {
  const [value, setValue] = useState<T | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const sent = useRef<T | null>(null)
  const busy = !!feedback?.intent
  const failed = !!feedback?.message
  const release = () => { clearTimeout(timer.current); sent.current = null; setValue(null) }
  useEffect(() => { if (value !== null && reported === value) release() }, [reported, value])
  useEffect(() => { if (failed) release() }, [failed])
  const wasBusy = useRef(busy)
  useEffect(() => {
    if (wasBusy.current && !busy && value !== null && sent.current === value) release()
    wasBusy.current = busy
  }, [busy, value])
  useEffect(() => () => clearTimeout(timer.current), [])
  return {
    value,
    hold: (next: T) => {
      setValue(next)
      clearTimeout(timer.current)
      timer.current = setTimeout(release, holdMs)
    },
    /** Marks the held value as sent, so the end of its command settles it. */
    sent: (next: T) => { sent.current = next },
  }
}

function SurfaceSlider({ node, context, path, article, note, region }: Props<'slider'>) {
  const reported = evaluate(node.value, context.scope)
  const [dragging, setDragging] = useState<number | null>(null)
  const gesture = useRef<{ x: number; y: number; start: number; size: number; moved: boolean; id: number } | null>(null)
  const arg = controlArgument(context, node.input, node.action)
  const { interactive, ready } = control(context, node.input, node.action)
  // The last value sent and when; a value waiting for the previous command to finish, sent when it does.
  const sent = useRef<{ value: unknown; at: number }>({ value: undefined, at: 0 })
  const queued = useRef<number | null>(null)
  const live = context.manifest.inputs[node.input]?.capability.startsWith('light.') ?? false
  const tap = node.tap
  const tapArg = tap ? controlArgument(context, node.input, tap.action) : undefined
  const tapReady = !!tap && !!tapArg && control(context, node.input, tap.action).ready
  const vertical = node.axis === 'vertical'
  const current = isNumber(reported) ? reported : node.min
  // After release the tile holds the released value until the device settles it, so the level never jumps back.
  const settled = useHeld(reported, context.feedback)
  const value = dragging ?? settled.value ?? current
  const fraction = (clamp(value, node.min, node.max) - node.min) / (node.max - node.min)
  const label = controlLabel(context)
  const send = (next: number) => {
    if (!arg || next === reported) return
    // Sent already while dragging: the release only marks it, so the end of that command settles the tile.
    if (next === sent.current.value) { if (gesture.current === null) settled.sent(next); return }
    if (!ready) { queued.current = next; return }
    queued.current = null
    sent.current = { value: next, at: Date.now() }
    if (gesture.current === null) settled.sent(next)
    context.onIntent?.({ instanceId: context.widget.id, inputKey: node.input, action: node.action, args: { [arg]: next } })
  }
  // A release while the previous command is still pending goes out once it finishes, so the last value always lands.
  useEffect(() => {
    if (ready && queued.current !== null && gesture.current === null) send(queued.current)
  })
  useEffect(() => { sent.current = { value: undefined, at: 0 } }, [reported])
  const toggle = () => {
    if (!tap || !tapReady || !tapArg) return
    context.onIntent?.({ instanceId: context.widget.id, inputKey: node.input, action: tap.action, args: { [tapArg]: !truthy(evaluate(tap.value, context.scope)) } })
  }
  const valueAt = (g: NonNullable<typeof gesture.current>, event: PointerEvent) => {
    const rtl = getComputedStyle(event.currentTarget).direction === 'rtl'
    // Relative drag: the full tile length covers the full range, from wherever the finger starts.
    const delta = vertical ? (g.y - event.clientY) / g.size : ((event.clientX - g.x) / g.size) * (rtl ? -1 : 1)
    return fixed(clamp(snap(g.start + delta * (node.max - node.min), node.min, node.step), node.min, node.max), node.step)
  }
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!interactive) return
    // A slider keeps any drag that starts on it, horizontal ones included, ahead of the page swipe (ADR-029, ADR-032).
    event.stopPropagation()
    const rect = event.currentTarget.getBoundingClientRect()
    gesture.current = { x: event.clientX, y: event.clientY, start: current, size: vertical ? rect.height : rect.width, moved: false, id: event.pointerId }
    event.currentTarget.setPointerCapture?.(event.pointerId)
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current
    if (!g || g.id !== event.pointerId) return
    if (!g.moved && Math.hypot(event.clientX - g.x, event.clientY - g.y) < dragSlop) return
    g.moved = true
    const next = valueAt(g, event)
    setDragging(next)
    // Lights follow the finger: throttled updates while dragging, then one command on release.
    if (live && ready && Date.now() - sent.current.at >= sliderThrottleMs) send(next)
  }
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current
    gesture.current = null
    if (!g || g.id !== event.pointerId) return
    if (!g.moved) { toggle(); return }
    const next = valueAt(g, event)
    setDragging(null)
    if (interactive) { settled.hold(next); send(next) }
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[event.key]
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggle(); return }
    if (step === undefined || !ready) return
    event.preventDefault()
    send(fixed(clamp(current + step * node.step, node.min, node.max), node.step))
  }
  const shown = fixed(value, node.step)
  // On (its power, or any level without one) fills the glyph, like a lit switch.
  const on = tap ? truthy(evaluate(tap.value, context.scope)) : fraction > 0
  return <Shell region={region} {...article} data-control="slider" data-axis={node.axis ?? 'horizontal'} data-dragging={dragging !== null || undefined}
    data-interactive={interactive || undefined} data-level={fraction > 0 || undefined} style={{ ...article.style, '--hd2-level': String(fraction) } as CSSProperties}>
    <span className="hd2-level" aria-hidden><span className="hd2-level-fill" /><span className="hd2-level-edge" /><span className="hd2-level-edge" data-end /></span>
    <div className="hd2-surface" role={interactive ? 'slider' : 'meter'} tabIndex={interactive ? 0 : undefined} aria-label={label} aria-orientation={vertical ? 'vertical' : 'horizontal'}
      aria-valuemin={node.min} aria-valuemax={node.max} aria-valuenow={shown} aria-disabled={(interactive && !ready) || undefined} data-path={path}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={() => { gesture.current = null; setDragging(null) }}
      onKeyDown={onKeyDown}>
      <Content node={node} context={{ ...(dragging ?? settled.value) === null ? context : showing(context, shown, node.value), surface: { dragging: dragging === null ? undefined : shown, lit: on, closedCover: isNumber(reported) && shown === 0 } }} path={path}
        fallback={<div className="hd2-surface-content" data-fallback><span className="hd2-value" data-size="small">{display(shown)}</span></div>} />
    </div>
    {note}
  </Shell>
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
  const settled = useHeld(reported, context.feedback)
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
  const half = (direction: 1 | -1) => <button type="button" className="hd2-half" data-direction={direction > 0 ? 'increase' : 'decrease'}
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
    <Icon data={direction > 0 ? namedIcons.plus : namedIcons.minus} />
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
  const half = (direction: 1 | -1, tap: ReturnType<typeof useTap>) => <button type="button" className="hd2-half" data-direction={direction > 0 ? 'increase' : 'decrease'}
    aria-label={direction > 0 ? 'Next option' : 'Previous option'} aria-disabled={!ready || stepOption(options, value, direction) === undefined || undefined} {...tap}>
    <Icon data={direction > 0 ? namedIcons['chevron-up'] : namedIcons['chevron-down']} />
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
