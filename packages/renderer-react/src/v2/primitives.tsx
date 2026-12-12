// Version 2 primitives beyond the core text and value nodes (HAK-113): layout, icons, images,
// repeats, drawing and controls. Each reads the display style variables, so Tinted and Low power apply.
import { useEffect, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { v2SettingDefaults, type V2IconRef, type V2WidgetNode } from '@haku/contracts'
import { ArtworkImage, isMediaArtwork } from './artwork.tsx'
import { display, evaluate, repeatEntries, truthy, type RepeatEntry, type Scope } from './expressions.ts'
import { HakuIcon, NamedIconSvg } from './haku-icon.tsx'
import { chromeIcons, namedIcons, transportIconViewBoxes, type IconData, type IconWeight } from './icons.ts'
import { listOptions, optionLabel, stepOption } from './list-stepper.ts'
import { fixed, sliderBounds, useRangeGesture } from './range-gesture.ts'
import { warmthGradient } from './style.ts'
import { RangeTrack, type RangeState, type RangeStyle } from './range-track.tsx'
import { available, controlArgument, renderNode, resolveColor, Transition, type Context } from './widget.tsx'
import { feedbackFor } from '../index.tsx'

const gapStyle = (gap: number | undefined, fallback = 1.5): CSSProperties => ({ gap: `calc(var(--hd2-space) * ${gap ?? fallback})` })
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const percent = (value: unknown) => isNumber(value) ? Math.min(100, Math.max(0, value)) : 0

/** The items a repeat or chart reads: an array from an input or setting, capped at the node's limit. */
function list(bind: string, context: Context, limit: number): unknown[] {
  const value = evaluate({ bind }, context.scope)
  return Array.isArray(value) ? value.slice(0, limit) : []
}
/** A chart point: a number, or an object with a numeric `value`. */
function numeric(item: unknown): number | null {
  if (isNumber(item)) return item
  if (item && typeof item === 'object' && isNumber((item as { value?: unknown }).value)) return (item as { value: number }).value
  return null
}
function within(context: Context, item: unknown, index: number, entry?: RepeatEntry): Context {
  const scope: Scope = { ...context.scope, item, index, itemLabel: entry?.itemLabel, itemIcon: entry?.itemIcon }
  return { ...context, scope }
}

/** Controls stop the page swipe while they're being used (ADR-029). */
const holdGesture = { onPointerDown: (event: PointerEvent) => event.stopPropagation() }

/**
 * A named 24-unit Material icon or a bundled SVG with its own viewBox.
 */
export function Icon({ data, weight = 'regular', label, color, size, switchCue, viewBox }: { data: IconData | string | undefined; weight?: IconWeight; label?: string; color?: string; size?: 'small'; switchCue?: boolean; viewBox?: string }) {
  if (!data) return null
  // Named Material glyphs leave a 1×1 switch's state to its surface or chip (ADR-037). Bundled assets
  // and the always-filled transport glyphs cannot change, so they keep the small on-state check.
  const needsMark = switchCue && (typeof data === 'string' || transportIconViewBoxes.has(data))
  if (needsMark) return <span className="hd2-icon hd2-switch-glyph" data-size={size}>
    <Icon data={data} weight={weight} label={label} color={color} size={size} />
    <HakuIcon name="check-small" className="hd2-switch-mark" />
  </span>
  if (typeof data === 'string') {
    // Bundled icons were checked at import (no scripts, handlers or external links) and draw in currentColor.
    return <span className="hd2-icon" data-size={size} role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}
      style={{ color }} dangerouslySetInnerHTML={{ __html: data }} />
  }
  return <NamedIconSvg className="hd2-icon" paths={data[weight]} viewBox={viewBox} data-weight={weight} data-size={size} label={label} style={{ color }} />
}

/** An icon's drawing: a named Haku icon, a bundled asset, or the Haku icon a setting names (its default when unknown). */
export function iconFor(icon: V2IconRef, context: Context) {
  if ('name' in icon) return namedIcons[icon.name as keyof typeof namedIcons]
  if ('item' in icon) {
    // The Owner's pick for this item in an optionIcons setting, when the ref names one, else the fixed choice's icon.
    const picks = icon.setting === undefined ? undefined : context.scope.settings[icon.setting]
    const picked = picks && typeof picks === 'object' && !Array.isArray(picks) && typeof context.scope.item === 'string'
      ? (picks as Record<string, unknown>)[context.scope.item] : undefined
    const name = typeof picked === 'string' && Object.hasOwn(namedIcons, picked) ? picked : context.scope.itemIcon
    return name ? namedIcons[name as keyof typeof namedIcons] : undefined
  }
  if ('setting' in icon) {
    const named = (value: unknown) => typeof value === 'string' && Object.hasOwn(namedIcons, value) ? namedIcons[value as keyof typeof namedIcons] : undefined
    return named(context.scope.settings[icon.setting]) ?? named(v2SettingDefaults(context.manifest.settings)[icon.setting])
  }
  return context.manifest.assets?.icons?.[icon.asset]
}

function iconData(icon: V2IconRef | undefined, context: Context) {
  return icon ? iconFor(icon, context) : undefined
}

/** The action a button sends now: its case for the current value (a cover's state), else its own action. */
export function buttonAction(node: Extract<V2WidgetNode, { type: 'button' }>, context: Context) {
  if (!node.actionCases) return node.action
  const value = evaluate(node.actionCases.value, context.scope)
  const key = value === null || typeof value === 'object' ? undefined : String(value)
  return key !== undefined && Object.hasOwn(node.actionCases.cases, key) ? node.actionCases.cases[key]! : node.action
}

/** Keys an inline slider answers: arrows step, Page Up and Page Down step by ten. */
const sliderSteps: Record<string, number> = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }

/**
 * An inline slider (HAK-159): a range on a track inside a larger tile, such as Media's volume. A tap sets the value at
 * that point and a drag follows the finger (absolute mode); the hit box is 1u across whatever the drawn thickness.
 */
function Slider({ node: declared, context, path }: { node: Extract<V2WidgetNode, { type: 'slider' }>; context: Context; path: string }) {
  const node = sliderBounds(declared, context)
  const reported = evaluate(node.value, context.scope)
  const known = isNumber(reported)
  const arg = controlArgument(context, node.input, node.action)
  const interactive = !!context.onIntent && available(context, node.input, node.action) && known
  const ready = interactive && context.scope.inputs[node.input]?.availability === 'ready'
  const live = context.manifest.inputs[node.input]?.capability.startsWith('light.') ?? false
  const style: RangeStyle = node.presentation === 'bar' ? 'bar' : 'groove'
  const range = useRangeGesture({
    reported, min: node.min, max: node.max, step: node.step, axis: node.axis, mode: 'absolute',
    interactive, ready, canSend: !!arg, live, feedback: feedbackFor(context.feedback, node.input, node.action),
    onSend: next => context.onIntent?.({ instanceId: context.widget.id, inputKey: node.input, action: node.action, args: { [arg!]: next } }),
  })
  const shown = fixed(range.value, node.step)
  const label = `${display(context.scope.settings.label ?? context.manifest.title)} ${node.action === 'setVolume' ? 'volume' : node.action}`
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const steps = sliderSteps[event.key]
    const to = event.key === 'Home' ? node.min : event.key === 'End' ? node.max : undefined
    if (steps === undefined && to === undefined) return
    event.preventDefault()
    if (to !== undefined) range.setTo(to)
    else range.stepBy(steps!)
  }
  const state: RangeState = !known ? 'unknown' : range.dragging !== null ? 'active' : interactive ? 'rest' : 'disabled'
  const vertical = node.axis === 'vertical'
  const axis = vertical ? 'vertical' : 'horizontal'
  // A vertical groove is too narrow for the value beside its edge, so while dragging it shows in place of the high glyph.
  const swapHigh = vertical && style === 'groove' && state === 'active'
  return <div key={path} className="hd2-slider hd2-range" data-style={style} data-axis={axis} data-path={path}
    role="slider" tabIndex={interactive ? 0 : undefined} aria-label={label} aria-orientation={axis}
    aria-valuemin={node.min} aria-valuemax={node.max} aria-valuenow={known ? shown : undefined} aria-valuetext={known ? undefined : 'Unavailable'}
    aria-disabled={!interactive || !ready || undefined} onKeyDown={onKeyDown}>
    {node.icons && <span className="hd2-range-end" data-end="low" aria-hidden="true"><Icon data={iconData(node.icons.low, context)} size="small" /></span>}
    {/* Only the track takes the gesture, so a drag maps over the track's length and not the glyphs beside it. */}
    <span className="hd2-range-hit" {...range.handlers}>
      <RangeTrack fraction={range.fraction} style={style} axis={axis} state={state} label={display(shown)}
        gradient={node.gradient === 'warmth' ? warmthGradient(node.min, node.max, vertical ? 'to top' : 'to right') : undefined} />
    </span>
    {node.icons && <span className="hd2-range-end" data-end="high" aria-hidden="true">
      {swapHigh ? <span className="hd2-range-end-value">{display(shown)}</span> : <Icon data={iconData(node.icons.high, context)} size="small" />}
    </span>}
  </div>
}

export function renderPrimitive(node: V2WidgetNode, context: Context, path: string): ReactNode {
  const common = { 'data-priority': node.priority, 'data-accent': node.accent || undefined, 'data-grow': node.grow || undefined }
  switch (node.type) {
    case 'grid':
      return <div key={path} {...common} className="hd2-grid" style={{ gridTemplateColumns: `repeat(${node.columns}, minmax(0, 1fr))`, ...gapStyle(node.gap) }}>
        {node.children.map((child, index) => renderNode(child, context, `${path}.${index}`))}
      </div>
    case 'overlay':
      return <div key={path} {...common} className="hd2-overlay">
        {node.children.map((child, index) => renderNode(child, context, `${path}.${index}`))}
      </div>
    case 'icon': {
      const filled = node.fill === undefined ? context.surface?.lit : truthy(evaluate(node.fill, context.scope))
      let data = iconData(node.icon, context)
      if (context.surface?.closedCover) {
        if (data === namedIcons.blinds) data = chromeIcons['blinds-closed']
        if (data === namedIcons.curtains) data = chromeIcons['curtains-closed']
      }
      const label = node.label === undefined ? null : evaluate(node.label, context.scope)
      const glyph = <Icon key={path} data={data} weight={filled ? 'fill' : 'regular'} size={node.size} label={typeof label === 'string' ? label : undefined}
        color={resolveColor(node.color, context, node.accent, 'fill')} switchCue={context.surface?.switchCue} />
      // A spinning glyph (a fan that is on) turns inside a wrapper, so the glyph keeps its own size and colour.
      const icon = node.spin !== undefined && truthy(evaluate(node.spin, context.scope)) ? <span key={path} className="hd2-spin">{glyph}</span> : glyph
      // On an icon switch, or where the icon asks for one, the glyph sits in a 40 px chip, lit with the key when the switch
      // or the tile is lit (ADR-032).
      return context.surface?.chip || node.chip ? <span key={path} {...common} className="hd2-chip" data-lit={context.surface?.lit || undefined}>{icon}</span> : icon
    }
    case 'image': {
      const source = 'asset' in node.source
        ? context.manifest.assets?.images?.[node.source.asset]?.path
        : evaluate(node.source, context.scope)
      if (isMediaArtwork(node.source, context.manifest.inputs)) {
        const src = typeof source === 'string' ? source.trim() : ''
        return <span key={path} className="hd2-image" data-artwork="" data-fit={node.fit ?? 'fill'} data-aspect={node.aspect} aria-hidden>
          <Icon data={namedIcons.music} />
          {src && <ArtworkImage src={src} lazy transition={node.transition ?? 'crossfade'} />}
        </span>
      }
      if (typeof source !== 'string' || !source) return <span key={path} className="hd2-image" data-empty data-aspect={node.aspect} aria-hidden />
      const src = 'asset' in node.source ? context.assetUrl(source) : source
      return <Transition key={path} kind={node.transition ?? 'crossfade'} value={src}>
        <img className="hd2-image" src={src} alt="" data-fit={node.fit ?? 'fill'} data-aspect={node.aspect} loading="lazy" decoding="async" />
      </Transition>
    }
    case 'repeat': {
      const entries = repeatEntries(node, context.manifest, context.scope)
      return <div key={path} {...common} className="hd2-stack" data-axis={node.axis ?? 'vertical'} data-repeat="" data-justify={(node as { justify?: string }).justify} style={gapStyle(node.gap, 1)}>
        {entries.flatMap((entry, position) => {
          const scope = within(context, entry.item, entry.index, entry)
          const row = renderNode(node.template, scope, `${path}.${entry.index}`)
          if (!node.groupBy) return [row]
          // A heading opens each run of items that share a group value: an agenda's day.
          const group = evaluate(node.groupBy.value, scope.scope)
          const previous = position === 0 ? undefined : entries[position - 1]
          const opens = !previous || evaluate(node.groupBy.value, within(context, previous.item, previous.index, previous).scope) !== group
          return opens ? [renderNode(node.groupBy.heading, scope, `${path}.${entry.index}.heading`), row] : [row]
        })}
      </div>
    }
    case 'gridRepeat': {
      const entries = repeatEntries(node, context.manifest, context.scope)
      // Cells are square, like a contribution graph or a month grid: column width sets the size.
      const lines = node.flow === 'column' ? { gridTemplateRows: `repeat(${node.lines}, auto)`, gridAutoFlow: 'column', gridAutoColumns: 'minmax(0, 1fr)' }
        : { gridTemplateColumns: `repeat(${node.lines}, minmax(0, 1fr))` }
      return <div key={path} {...common} className="hd2-grid-repeat" style={{ ...lines, gap: `calc(var(--hd2-space) * ${(node.gap ?? 1) * 0.25})` } as CSSProperties}>
        {entries.map(entry => <div key={entry.index} className="hd2-cell">{renderNode(node.cell, within(context, entry.item, entry.index, entry), `${path}.${entry.index}`)}</div>)}
      </div>
    }
    case 'shape':
      return <span key={path} {...common} className="hd2-shape" data-shape={node.shape} style={node.shape === 'rule' ? undefined : { background: resolveColor(node.fill, context, node.accent, 'fill') }} />
    case 'ring': {
      const value = percent(evaluate(node.value, context.scope))
      const color = resolveColor(node.color, context, node.accent ?? true, 'fill') ?? 'var(--hd2-accent)'
      // Moving with no known progress: a quarter arc that turns (a still arc with reduced motion or Low power).
      const indeterminate = node.indeterminate !== undefined && truthy(evaluate(node.indeterminate, context.scope))
      if (indeterminate) return <svg key={path} {...common} className="hd2-ring" data-indeterminate="" viewBox="0 0 36 36" role="progressbar" aria-valuetext="In progress">
        <circle cx="18" cy="18" r="15.5" pathLength={100} className="hd2-ring-track" />
        <circle cx="18" cy="18" r="15.5" pathLength={100} stroke={color} strokeDasharray="28 100" className="hd2-ring-value" />
      </svg>
      return <svg key={path} {...common} className="hd2-ring" viewBox="0 0 36 36" role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
        <circle cx="18" cy="18" r="15.5" pathLength={100} className="hd2-ring-track" />
        <circle cx="18" cy="18" r="15.5" pathLength={100} stroke={color} strokeDasharray={`${value} 100`} className="hd2-ring-value" />
      </svg>
    }
    case 'bar': {
      const color = resolveColor(node.color, context, node.accent ?? true, 'fill') ?? 'var(--hd2-accent)'
      const vertical = node.axis === 'vertical'
      if (node.from !== undefined) {
        // A span on a scale: low to high across the week's range. Both ends must be known.
        const number = (expr: typeof node.value | undefined, otherwise: number) => {
          const value = expr === undefined ? otherwise : evaluate(expr, context.scope)
          return typeof value === 'number' && Number.isFinite(value) ? value : null
        }
        const [min, max, from, to] = [number(node.min, 0), number(node.max, 100), number(node.from, 0), number(node.value, 0)]
        if (min === null || max === null || from === null || to === null) return <span key={path} {...common} className="hd2-bar" data-axis={node.axis ?? 'horizontal'} data-empty="" aria-hidden />
        const span = max - min || 1
        const start = Math.min(100, Math.max(0, (Math.min(from, to) - min) / span * 100))
        const end = Math.min(100, Math.max(start, (Math.max(from, to) - min) / span * 100))
        return <span key={path} {...common} className="hd2-bar" data-axis={node.axis ?? 'horizontal'} data-span="" role="meter"
          aria-valuenow={to} aria-valuemin={min} aria-valuemax={max} aria-valuetext={`${from} to ${to}`}>
          <span style={vertical ? { bottom: `${start}%`, height: `${end - start}%`, background: color }
            : { left: `${start}%`, width: `${end - start}%`, background: color }} />
        </span>
      }
      const value = percent(evaluate(node.value, context.scope))
      return <span key={path} {...common} className="hd2-bar" data-axis={node.axis ?? 'horizontal'} role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
        <span style={{ [vertical ? 'height' : 'width']: `${value}%`, background: color }} />
      </span>
    }
    case 'progress':
      return <Progress key={path} node={node} context={context} common={common} />
    case 'sparkline': case 'chart': {
      const bind = node.type === 'sparkline' ? node.points.bind : node.series.bind
      const values = list(bind, context, node.limit).map(numeric)
      const color = resolveColor(node.color, context, node.accent ?? true, 'fill') ?? 'var(--hd2-accent)'
      const kind = node.type === 'sparkline' ? 'line' : node.kind
      return <Chart key={path} values={values} kind={kind} color={color} area={node.type === 'chart'} />
    }
    case 'button': {
      const action = buttonAction(node, context)
      // Without a display to send to (a Studio preview) the target still draws, inert, so the layout matches the device.
      if (context.onIntent && !available(context, node.input, action)) return null
      const label = node.label === undefined ? undefined : display(evaluate(node.label, context.scope))
      const ready = !!context.onIntent && context.scope.inputs[node.input]?.availability === 'ready'
        && (node.disabled === undefined || !truthy(evaluate(node.disabled, context.scope)))
      // Arguments are scalars; anything else is sent as null and the server rejects it if the action needs a value.
      const args = Object.fromEntries(Object.entries(node.args ?? {}).map(([name, arg]) => {
        const value = evaluate(arg, context.scope)
        return [name, value === null || typeof value !== 'object' ? value : null]
      }))
      const name = label ?? `${display(context.scope.settings.label ?? context.manifest.title)} ${action}`
      // A chip is a bare glyph: its label names it for screen readers, and `accent` marks the selected one.
      const chip = node.presentation === 'chip'
      const icon = iconData(node.icon, context)
      const transport = !node.presentation && label === undefined && context.manifest.inputs[node.input]?.capability === 'media.playback.v1'
      const viewBox = transport && icon && typeof icon !== 'string' ? transportIconViewBoxes.get(icon) : undefined
      return <button key={path} {...common} type="button" className="hd2-button" data-presentation={chip ? 'chip' : node.presentation === 'pill' ? (label ? 'pill' : 'round') : undefined}
        disabled={!ready} aria-label={label && !chip ? undefined : name} aria-pressed={chip ? !!node.accent : undefined}
        onClick={() => { if (ready) context.onIntent?.({ instanceId: context.widget.id, inputKey: node.input, action, args }) }}>
        {icon && <Icon data={icon} viewBox={viewBox} color={resolveColor(node.color, context)} />}{label && !chip && <span>{label}</span>}
      </button>
    }
    case 'slider':
      if (!controlArgument(context, node.input, node.action)) return null
      // A slider with a presentation keeps its place while unavailable, drawn disabled; one without hides.
      if (node.presentation === undefined && (!context.onIntent || !available(context, node.input, node.action))) return null
      return <Slider key={path} node={node} context={context} path={path} />
    case 'stepper': {
      const arg = controlArgument(context, node.input, node.action)
      if (!context.onIntent || !arg || !available(context, node.input, node.action)) return null
      const reported = evaluate(node.value, context.scope)
      const ready = context.scope.inputs[node.input]?.availability === 'ready'
      const label = display(context.scope.settings.label ?? context.manifest.title)
      if (node.options) {
        // A list stepper: up is the next option, down the previous, no wrap; the option is the action's argument.
        const options = listOptions(evaluate(node.options, context.scope))
        const go = (direction: 1 | -1) => {
          const next = stepOption(options, reported, direction)
          if (ready && next !== undefined) context.onIntent?.({ instanceId: context.widget.id, inputKey: node.input, action: node.action, args: { [arg]: next } })
        }
        const text = typeof reported === 'string' ? optionLabel(reported, node.labels) : '—'
        return <div key={path} {...common} className="hd2-stepper" data-long-press="off" role="group" aria-label={`${label} ${node.action}`} {...holdGesture}>
          <button type="button" disabled={!ready || stepOption(options, reported, -1) === undefined} aria-label="Previous option" onClick={() => go(-1)}>
            <Icon data={namedIcons['chevron-down']} /></button>
          <span className="hd2-stepper-value"><Transition kind={node.transition ?? 'numberRoll'} value={text}>{text}</Transition></span>
          <button type="button" disabled={!ready || stepOption(options, reported, 1) === undefined} aria-label="Next option" onClick={() => go(1)}>
            <Icon data={namedIcons['chevron-up']} /></button>
        </div>
      }
      const [min, max, stepSize] = [node.min, node.max, node.step]
      const value = isNumber(reported) ? reported : min
      const send = (next: number) => {
        const clamped = Math.min(max, Math.max(min, next))
        if (ready && clamped !== value) context.onIntent?.({ instanceId: context.widget.id, inputKey: node.input, action: node.action, args: { [arg]: clamped } })
      }
      return <div key={path} {...common} className="hd2-stepper" data-long-press="off" role="group" aria-label={`${label} ${node.action}`} {...holdGesture}>
        <button type="button" disabled={!ready || value <= min} aria-label="Decrease" onClick={() => send(value - stepSize)}>
          <Icon data={namedIcons.minus} /></button>
        <span className="hd2-stepper-value"><Transition kind={node.transition ?? 'numberRoll'} value={String(value)}>{display(value)}</Transition></span>
        <button type="button" disabled={!ready || value >= max} aria-label="Increase" onClick={() => send(value + stepSize)}>
          <Icon data={namedIcons.plus} /></button>
      </div>
    }
    case 'slot':
      return <div key={path} className="hd2-slot" data-slot={node.slot}>{context.slots?.[node.slot] ?? null}</div>
    default:
      return null
  }
}

/** Line, bar and heatmap charts, drawn as SVG in a 100 × 40 box. Missing points leave gaps. */
function Chart({ values, kind, color, area }: { values: (number | null)[]; kind: 'line' | 'bar' | 'heatmap'; color: string; area: boolean }) {
  const known = values.filter((value): value is number => value !== null)
  if (!known.length) return <span className="hd2-chart" data-empty aria-hidden />
  const min = Math.min(0, ...known), max = Math.max(...known)
  const span = max - min || 1
  const y = (value: number) => 40 - ((value - min) / span) * 38 - 1
  const step = values.length > 1 ? 100 / (values.length - 1) : 0
  if (kind === 'heatmap') {
    const width = 100 / values.length
    return <svg className="hd2-chart" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label={`${known.length} values`}>
      {values.map((value, index) => value === null ? null : <rect key={index} x={index * width} y={0} width={Math.max(width - 0.6, 0.2)} height={40}
        fill={color} fillOpacity={0.15 + 0.85 * ((value - min) / span)} rx={1} />)}
    </svg>
  }
  if (kind === 'bar') {
    const width = 100 / values.length
    return <svg className="hd2-chart" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label={`${known.length} values`}>
      {values.map((value, index) => value === null ? null : <rect key={index} x={index * width + width * 0.15} width={width * 0.7}
        y={y(value)} height={40 - y(value)} fill={color} rx={0.8} />)}
    </svg>
  }
  const segments: string[] = []
  let current = ''
  values.forEach((value, index) => {
    if (value === null) { if (current) segments.push(current); current = ''; return }
    current += `${current ? 'L' : 'M'}${(index * step).toFixed(2)},${y(value).toFixed(2)}`
  })
  if (current) segments.push(current)
  const line = segments.join(' ')
  return <svg className="hd2-chart" viewBox="0 0 100 40" preserveAspectRatio="none" role="img" aria-label={`${known.length} values`}>
    {area && segments.length === 1 && <path d={`${line} L100,40 L0,40 Z`} fill={color} fillOpacity={0.16} stroke="none" />}
    <path d={line} fill="none" stroke={color} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
  </svg>
}


/**
 * A progress bar that counts forward between reports (a track's position): the reported position plus the time since
 * it was measured, while running. Ticks once a second; Low power ticks every five.
 */
function trackTime(seconds: number) {
  const whole = Math.floor(seconds)
  const minutes = Math.floor(whole / 60)
  const tail = String(whole % 60).padStart(2, '0')
  return minutes < 60 ? `${minutes}:${tail}` : `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${tail}`
}

/** Keys a seekable progress answers, in seconds: arrows skip 5, Page Up and Page Down skip 30. */
const seekSteps: Record<string, number> = { ArrowUp: 5, ArrowRight: 5, ArrowDown: -5, ArrowLeft: -5, PageUp: 30, PageDown: -30 }

function Progress({ node, context, common }: { node: Extract<V2WidgetNode, { type: 'progress' }>; context: Context; common: Record<string, unknown> }) {
  const position = evaluate(node.position, context.scope)
  const duration = evaluate(node.duration, context.scope)
  const at = node.at === undefined ? null : evaluate(node.at, context.scope)
  const placeholder = truthy(evaluate(node.placeholder, context.scope))
  const timing = !placeholder && isNumber(position) && isNumber(duration) && duration > 0 ? { position, duration } : null
  const running = !!timing && truthy(evaluate(node.running, context.scope))
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!running) return
    const timer = setInterval(() => setNow(Date.now()), context.style.lowPower ? 5000 : 1000)
    return () => clearInterval(timer)
  }, [running, context.style.lowPower])
  const measured = typeof at === 'string' ? Date.parse(at) : NaN
  // A clock pinned far from real time (fixtures, previews) counts from the pinned time instead.
  const pinned = Math.abs(now - context.scope.now.getTime()) > 120_000
  const elapsed = running && Number.isFinite(measured) ? Math.max(0, ((pinned ? context.scope.now.getTime() : now) - measured) / 1000) : 0
  const reported = timing && Math.min(timing.duration, Math.max(0, timing.position + elapsed))

  // Seeking (HAK-161): with a seek action the player offers, the bar scrubs on the shared gesture in absolute mode and
  // sends one seek on release. Nothing loaded, no seek, or `seekable` false leaves it read-only.
  const seek = node.input !== undefined && node.seek !== undefined ? { input: node.input, action: node.seek } : null
  const arg = seek ? controlArgument(context, seek.input, seek.action) : undefined
  const seekable = !!timing && !!seek && !!arg && !!context.onIntent && available(context, seek.input, seek.action)
    && (node.seekable === undefined || truthy(evaluate(node.seekable, context.scope)))
  const range = useRangeGesture({
    reported, min: 0, max: timing?.duration ?? 1, step: 1, axis: node.axis, mode: 'absolute',
    interactive: seekable, ready: seekable && context.scope.inputs[seek!.input]?.availability === 'ready', canSend: !!arg, feedback: seek ? feedbackFor(context.feedback, seek.input, seek.action) : undefined,
    onSend: next => context.onIntent?.({ instanceId: context.widget.id, inputKey: seek!.input, action: seek!.action, args: { [arg!]: next } }),
  })
  // A released position holds until the player confirms it, and the clock counts on from it while playing.
  const [heldSince, setHeldSince] = useState<number | null>(null)
  useEffect(() => { setHeldSince(range.held === null ? null : Date.now()) }, [range.held])
  if (!timing && !placeholder) return null
  const current = !timing ? null : range.dragging !== null ? range.dragging
    : range.held !== null ? Math.min(timing.duration, range.held + (running && heldSince !== null ? Math.max(0, now - heldSince) / 1000 : 0))
    : reported
  const value = timing && current !== null ? current / timing.duration * 100 : null
  const scrubbing = range.dragging !== null
  // Progress draws the bar style (HAK-159): the content colour unless the author names one.
  const color = resolveColor(node.color, context, node.accent, 'fill')
  const played = current === null ? '--:--' : trackTime(current)
  const remaining = timing && current !== null ? trackTime(Math.ceil(timing.duration - current)) : '--:--'
  const tint = color ? { '--hd2-range-level-color': color } as CSSProperties : undefined
  const axis = node.axis === 'vertical' ? 'vertical' : 'horizontal'
  const onKeyDown = (event: KeyboardEvent<HTMLSpanElement>) => {
    const steps = seekSteps[event.key]
    const to = event.key === 'Home' ? 0 : event.key === 'End' ? timing?.duration : undefined
    if (steps === undefined && to === undefined) return
    event.preventDefault()
    if (to !== undefined) range.setTo(to)
    else range.stepBy(steps!)
  }
  const label = node.showTimes || seekable ? 'Playback position' : undefined
  const bar = value === null
    ? <span {...common} className="hd2-progress hd2-range" data-style="bar" data-axis={axis} role="img" aria-label="Playback timing unavailable" style={tint}>
      <RangeTrack fraction={0} style="bar" axis={axis} state="unknown" />
    </span>
    : seekable
      ? <span {...common} className="hd2-progress hd2-range" data-style="bar" data-axis={axis} data-seekable role="slider" tabIndex={0} aria-label={label}
        aria-orientation={axis} aria-valuemin={0} aria-valuemax={Math.round(timing!.duration)} aria-valuenow={Math.round(current!)}
        aria-valuetext={`${played} elapsed, ${remaining} remaining`} style={tint} onKeyDown={onKeyDown}>
        <RangeTrack fraction={value / 100} style="bar" axis={axis} state={scrubbing ? 'active' : 'rest'} />
        {/* A 1u target over the thin bar; the times beside it never take touches. */}
        <span className="hd2-range-hit" data-overlay {...range.handlers} />
      </span>
      : <span {...common} className="hd2-progress hd2-range" data-style="bar" data-axis={axis} role="progressbar" aria-label={label} style={tint}
        aria-valuetext={node.showTimes ? `${played} elapsed, ${remaining} remaining` : undefined} aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
        <RangeTrack fraction={value / 100} style="bar" axis={axis} />
      </span>
  if (!node.showTimes) return bar
  const left = <span>{timing ? `−${remaining}` : remaining}</span>
  // While scrubbing, the elapsed label is the time under the finger, at full strength.
  const elapsedLabel = <span data-scrubbing={scrubbing || undefined}>{played}</span>
  // Vertical: what's left above the bar, what's played below it, so each label sits at the end it describes.
  if (axis === 'vertical') return <div className="hd2-progress-group" data-axis="vertical">
    <span className="hd2-progress-time" aria-hidden="true">{left}</span>{bar}<span className="hd2-progress-time" aria-hidden="true">{elapsedLabel}</span>
  </div>
  return <div className="hd2-progress-group">
    {bar}
    <div className="hd2-progress-times" aria-hidden="true">{elapsedLabel}{left}</div>
  </div>
}
