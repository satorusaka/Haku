// Surface controls (ADR-032): when a toggle, button, slider or stepper is a layout's root, the whole tile is the
// control and its surface shows the state. Content draws on the surface and never takes touches of its own.
import { useRef, useState, type CSSProperties, type HTMLAttributes, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import type { V2WidgetNode } from '@haku/contracts'
import { display, evaluate, truthy } from './expressions.ts'
import { Icon } from './primitives.tsx'
import { namedIcons } from './icons.ts'
import { available, controlArgument, renderNode, Transition, type Context } from './widget.tsx'

export type SurfaceNode = Extract<V2WidgetNode, { type: 'toggle' | 'button' | 'slider' | 'stepper' }>
type ArticleProps = HTMLAttributes<HTMLElement> & Record<`data-${string}`, unknown>

const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const snap = (value: number, min: number, step: number) => min + Math.round((value - min) / step) * step
const decimals = (step: number) => (String(step).split('.')[1] ?? '').length
const fixed = (value: number, step: number) => Number(value.toFixed(decimals(step)))

/** The label a surface control reads out: the widget's label setting, or its title. */
function controlLabel(context: Context) {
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
export function SurfaceArticle({ node, context, path, article, note }: { node: SurfaceNode; context: Context; path: string; article: ArticleProps; note?: ReactNode }) {
  switch (node.type) {
    case 'toggle': return <SurfaceToggle node={node} context={context} path={path} article={article} note={note} />
    case 'button': return <SurfaceButton node={node} context={context} path={path} article={article} note={note} />
    case 'slider': return <SurfaceSlider node={node} context={context} path={path} article={article} note={note} />
    case 'stepper': return <SurfaceStepper node={node} context={context} path={path} article={article} note={note} />
  }
}

type Props<T extends SurfaceNode['type']> = { node: Extract<SurfaceNode, { type: T }>; context: Context; path: string; article: ArticleProps; note?: ReactNode }

/** Whether the widget may send this control's action now. */
function control(context: Context, input: string, action: string) {
  const interactive = !!context.onIntent && available(context, input, action)
  const ready = interactive && context.scope.inputs[input]?.availability === 'ready' && context.feedback?.pending !== true
  return { interactive, ready }
}

function SurfaceToggle({ node, context, path, article, note }: Props<'toggle'>) {
  const reported = truthy(evaluate(node.value, context.scope))
  const isOn = context.feedback?.requested ?? reported
  const arg = controlArgument(context, node.input, node.action)
  const { interactive, ready: canSend } = control(context, node.input, node.action)
  const ready = canSend && !!arg && context.feedback?.requested === undefined
  const chip = node.presentation === 'chip'
  const inner: Context = { ...context, surface: { lit: isOn, chip } }
  const send = () => { if (ready && arg) context.onIntent?.({ instanceId: context.widget.id, inputKey: node.input, action: node.action, args: { [arg]: !isOn } }) }
  // A 1×1 switch changes its glyph as well as its fill, so state never rests on colour alone.
  const fallback = <Icon data={namedIcons.power} />
  return <article {...article} data-control="switch" data-lit={(!chip && isOn) || undefined} data-chip-lit={(chip && isOn) || undefined}
    data-interactive={interactive || undefined}>
    <button type="button" role="switch" className="hd2-surface" aria-checked={isOn} aria-label={controlLabel(context)}
      aria-disabled={!ready || undefined} data-path={path} onClick={send}>
      <Content node={node} context={inner} path={path} fallback={fallback} />
    </button>
    {note}
  </article>
}

function SurfaceButton({ node, context, path, article, note }: Props<'button'>) {
  const { interactive, ready } = control(context, node.input, node.action)
  const label = node.label === undefined ? undefined : display(evaluate(node.label, context.scope))
  const args = Object.fromEntries(Object.entries(node.args ?? {}).map(([name, arg]) => {
    const value = evaluate(arg, context.scope)
    return [name, value === null || typeof value !== 'object' ? value : null]
  }))
  const send = () => { if (ready) context.onIntent?.({ instanceId: context.widget.id, inputKey: node.input, action: node.action, args }) }
  const fallback = <>{node.icon && <Icon data={iconFor(node.icon, context)} />}{label && <span className="hd2-text" data-role="title">{label}</span>}</>
  return <article {...article} data-control="button" data-interactive={interactive || undefined}>
    <button type="button" className="hd2-surface" aria-label={label ?? controlLabel(context)} aria-disabled={!ready || undefined}
      data-path={path} onClick={send}>
      <Content node={node} context={{ ...context, surface: {} }} path={path} fallback={<div className="hd2-surface-content" data-fallback>{fallback}</div>} />
    </button>
    {note}
  </article>
}

export function iconFor(icon: { name: string } | { asset: string }, context: Context) {
  if ('name' in icon) return namedIcons[icon.name as keyof typeof namedIcons]
  return context.manifest.assets?.icons?.[icon.asset]
}

/** A drag must travel this far (CSS px) before it counts as a drag rather than a tap. */
const dragSlop = 6

function SurfaceSlider({ node, context, path, article, note }: Props<'slider'>) {
  const reported = evaluate(node.value, context.scope)
  const [dragging, setDragging] = useState<number | null>(null)
  const gesture = useRef<{ x: number; y: number; start: number; size: number; moved: boolean; id: number } | null>(null)
  const arg = controlArgument(context, node.input, node.action)
  const { interactive, ready } = control(context, node.input, node.action)
  const tap = node.tap
  const tapArg = tap ? controlArgument(context, node.input, tap.action) : undefined
  const tapReady = !!tap && !!tapArg && control(context, node.input, tap.action).ready
  const vertical = node.axis === 'vertical'
  const current = isNumber(reported) ? reported : node.min
  const value = dragging ?? current
  const fraction = (clamp(value, node.min, node.max) - node.min) / (node.max - node.min)
  const label = controlLabel(context)
  const send = (next: number) => {
    if (ready && arg && next !== reported) context.onIntent?.({ instanceId: context.widget.id, inputKey: node.input, action: node.action, args: { [arg]: next } })
  }
  const toggle = () => {
    if (!tap || !tapReady || !tapArg) return
    context.onIntent?.({ instanceId: context.widget.id, inputKey: node.input, action: tap.action, args: { [tapArg]: !truthy(evaluate(tap.value, context.scope)) } })
  }
  const valueAt = (event: PointerEvent) => {
    const g = gesture.current!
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
    if (ready) setDragging(valueAt(event))
  }
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const g = gesture.current
    gesture.current = null
    if (!g || g.id !== event.pointerId) return
    if (!g.moved) { toggle(); return }
    const next = ready ? valueAt(event) : current
    setDragging(null)
    send(next)
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[event.key]
    if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggle(); return }
    if (step === undefined || !ready) return
    event.preventDefault()
    send(fixed(clamp(current + step * node.step, node.min, node.max), node.step))
  }
  const shown = fixed(value, node.step)
  return <article {...article} data-control="slider" data-axis={node.axis ?? 'horizontal'} data-dragging={dragging !== null || undefined}
    data-interactive={interactive || undefined} data-level={fraction > 0 || undefined} style={{ ...article.style, '--hd2-level': String(fraction) } as CSSProperties}>
    <span className="hd2-level" aria-hidden><span className="hd2-level-fill" /><span className="hd2-level-edge" /><span className="hd2-level-edge" data-end /></span>
    <div className="hd2-surface" role="slider" tabIndex={interactive ? 0 : -1} aria-label={label} aria-orientation={vertical ? 'vertical' : 'horizontal'}
      aria-valuemin={node.min} aria-valuemax={node.max} aria-valuenow={shown} aria-disabled={!ready || undefined} data-path={path}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={() => { gesture.current = null; setDragging(null) }}
      onKeyDown={onKeyDown}>
      <Content node={node} context={{ ...context, surface: { dragging: dragging === null ? undefined : shown } }} path={path}
        fallback={<div className="hd2-surface-content" data-fallback><span className="hd2-value" data-size="small">{display(shown)}</span></div>} />
    </div>
    {dragging !== null && <span className="hd2-drag-value" aria-hidden>{display(shown)}</span>}
    {note}
  </article>
}

function SurfaceStepper({ node, context, path, article, note }: Props<'stepper'>) {
  const reported = evaluate(node.value, context.scope)
  const value = isNumber(reported) ? reported : node.min
  const arg = controlArgument(context, node.input, node.action)
  const { interactive, ready } = control(context, node.input, node.action)
  const vertical = node.axis === 'vertical'
  const send = (next: number) => {
    const clamped = fixed(clamp(next, node.min, node.max), node.step)
    if (ready && arg && clamped !== value) context.onIntent?.({ instanceId: context.widget.id, inputKey: node.input, action: node.action, args: { [arg]: clamped } })
  }
  const label = controlLabel(context)
  const shown = <span className="hd2-value" data-size={vertical ? 'medium' : 'small'}>
    <Transition kind={node.transition ?? 'numberRoll'} value={String(value)}>{new Intl.NumberFormat(context.scope.locale, {
      minimumFractionDigits: decimals(node.step), maximumFractionDigits: decimals(node.step) }).format(value)}{node.unit ?? ''}</Transition>
  </span>
  const half = (direction: 1 | -1) => <button type="button" className="hd2-half" data-direction={direction > 0 ? 'increase' : 'decrease'}
    aria-label={direction > 0 ? 'Increase' : 'Decrease'} aria-disabled={!ready || (direction > 0 ? value >= node.max : value <= node.min) || undefined}
    onClick={() => send(value + direction * node.step)}>
    <Icon data={direction > 0 ? namedIcons.plus : namedIcons.minus} />
  </button>
  return <article {...article} data-control="stepper" data-axis={node.axis ?? 'horizontal'} data-interactive={interactive || undefined}>
    <div className="hd2-surface" role="spinbutton" tabIndex={interactive ? 0 : -1} aria-label={label} aria-valuemin={node.min} aria-valuemax={node.max}
      aria-valuenow={value} aria-disabled={!ready || undefined} data-path={path}
      onKeyDown={event => {
        const step = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[event.key]
        if (step === undefined) return
        event.preventDefault()
        send(value + step * node.step)
      }}>
      {vertical ? <>{half(1)}{half(-1)}</> : <>{half(-1)}{half(1)}</>}
      <div className="hd2-stepper-face" aria-hidden>
        {vertical && <Content node={node} context={{ ...context, surface: {} }} path={path} />}
        {shown}
      </div>
    </div>
    {note}
  </article>
}
