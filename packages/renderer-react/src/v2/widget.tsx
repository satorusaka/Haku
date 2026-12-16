import { useEffect, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import { MoreDrawer } from './drawer.tsx'
import { visibleDrawer } from './drawer-rows.tsx'
import { useLongPress } from './long-press.ts'
import { Marquee } from './marquee.tsx'
import { isPaletteRef, v2ControlArgument, v2IsSurfaceControl, v2LayoutShape, v2ShowsBackground, v2StandardCapabilities } from '@haku/contracts'
import type { V1CommandRequest, V1RuntimeWidgetState, V2CapabilityRegistry, V2Color, V2WidgetNode, V2WidgetPackage } from '@haku/contracts'
import { requestedFor, statusTone, type DisplayWidget, type LightFeedback, type StatusTone } from '../index.tsx'

/** A control's request: an action its input's capability declares, with arguments the server checks against that action's schema. */
export type WidgetIntent = Pick<V1CommandRequest, 'instanceId' | 'inputKey' | 'action' | 'args'>
import { display, evaluate, settingValues, truthy, type Scope } from './expressions.ts'
import { dateFormat, effectiveLocale, resolvedHourCycle, usableTimeZone, wallClock, type DisplayFormats } from './formats.ts'
import { ArtworkImage, isMediaArtwork } from './artwork.tsx'
import { renderPrimitive } from './primitives.tsx'
import { SurfaceArticle } from './surface-control.tsx'
import { Segmented } from './segmented.tsx'
import { Icon, iconFor } from './primitives.tsx'
import { iconsVersion, namedIcons, subscribeIcons } from './icons.ts'
import { useDisplayStyle } from './surface.tsx'
import { useContinuousCapsule } from '../capsule.ts'
import { artworkTone, clampBackground, litVariables, rampColor, withAlpha, tintColor, typeRoles, warmthColor, type DisplayStyle } from './style.ts'

export type Context = {
  widget: DisplayWidget
  manifest: V2WidgetPackage
  style: DisplayStyle
  state?: V1RuntimeWidgetState
  feedback?: LightFeedback
  onIntent?: (intent: WidgetIntent) => void
  assetUrl: (path: string) => string
  scope: Scope
  slots?: Record<string, ReactNode>
  /** Capability contracts, for the argument each control sends. */
  capabilities: V2CapabilityRegistry
  /** Set inside a surface control's content: whether the surface is lit, draws icons in a chip, or is being dragged. */
  surface?: { lit?: boolean; chip?: boolean; dragging?: number; switchCue?: boolean; closedCover?: boolean }
  /** The tone of the widget's status, for a line that shows it. */
  statusTone?: StatusTone
  /**
   * The More drawer (HAK-143), when it has rows to show: its title, and `open` when a person can open it (not in an
   * inert Studio preview, where the More button still draws so the layout matches the device).
   */
  drawer?: { title: string; open?: () => void }
}

function useMinuteClock(fixed?: Date) {
  const [now, setNow] = useState(() => fixed ?? new Date())
  useEffect(() => {
    if (fixed) { setNow(fixed); return }
    let timer: ReturnType<typeof setTimeout>
    const schedule = () => {
      const current = new Date()
      setNow(current)
      timer = setTimeout(schedule, 60_000 - (current.getSeconds() * 1000 + current.getMilliseconds()) + 50)
    }
    schedule()
    return () => clearTimeout(timer)
  }, [fixed?.getTime()])
  return now
}

const kebab = (value: string) => value.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`)

/** Resolves a package colour for the display's appearance and rendering mode. */
export function resolveColor(color: V2Color | undefined, context: Context, accent?: boolean, use: 'text' | 'fill' = 'text'): string | undefined {
  const tinted = context.style.rendering === 'tinted'
  const accentColor = use === 'text' ? 'var(--hd2-accent-text)' : 'var(--hd2-accent)'
  if (accent && tinted) return accentColor
  if (color === undefined) return accent ? accentColor : undefined
  if (color === 'accent') return accentColor
  if (typeof color === 'string') return `var(--hd2-${kebab(color)})`
  if ('series' in color) {
    // Tinted rendering is one colour throughout, so every series takes the accent there.
    if (tinted) return accentColor
    const index = evaluate(color.series, context.scope)
    return `var(--hd2-series-${typeof index === 'number' && Number.isInteger(index) ? ((index % 6) + 6) % 6 : 0})`
  }
  const palette = (name: string) => {
    const entry = context.manifest.palette?.[name]
    if (!entry) return undefined
    const hex = entry[context.style.appearance]
    return tinted ? tintColor(hex, context.style.keyColor) : hex
  }
  if ('palette' in color) return palette(color.palette)
  const base = color.ramp === 'accent' || tinted ? 'var(--hd2-accent)' : palette(color.ramp.palette)
  const step = evaluate(color.step, context.scope)
  return base ? rampColor(base, typeof step === 'number' ? step : 0, color.steps) : undefined
}

/** The container background after the replacement rules: Glass and Tinted keep the system surface. */
const hexColor = /^#[0-9a-f]{6}$/i
const imageScrims = { low: '#0000 67%, #0007', edges: '#0008, #0000 30%, #0000 62%, #0008', default: '#0000 30%, #000a' }

type WidgetBackground = {
  style: CSSProperties
  on?: 'light' | 'dark' | 'custom'
  artwork?: { src: string; scrim: string }
}

/**
 * The widget's own background. A colour or gradient (ADR-032) is clamped to mid brightness and kept in every
 * appearance, Glass (at about 85%, blurred), Tinted and Low power; the satin sheen, rim and shadow go on top and text on
 * it is white. An image keeps a dark scrim.
 */
function background(context: Context, bg: V2WidgetPackage['layouts'][number]['background'], sampled?: string): WidgetBackground {
  const { surface, rendering, appearance } = context.style
  if (!bg || bg.kind === 'system') return { style: {} }
  // A background that applies only sometimes (Media while something plays) leaves the system surface the rest of the time.
  if ((bg.kind === 'color' || bg.kind === 'image') && bg.when !== undefined && !truthy(evaluate(bg.when, context.scope))) return { style: {} }
  if (bg.kind !== 'image') {
    const hex = (name: string) => context.manifest.palette?.[name]?.[appearance]
    const paint = (color: string | undefined) => {
      if (!color || !hexColor.test(color)) return undefined
      const clamped = clampBackground(color)
      return surface === 'glass' ? withAlpha(clamped, 0.85) : clamped
    }
    let base: string | undefined
    if (bg.kind === 'color') {
      const color = paint(isPaletteRef(bg.color) ? hex(bg.color.palette) : sampled ? artworkTone(sampled) : display(evaluate(bg.color, context.scope)))
        ?? (bg.fallback ? paint(hex(bg.fallback.palette)) : undefined)
      base = color && `linear-gradient(${color}, ${color})`
    } else {
      const from = paint(hex(bg.from.palette)), to = paint(hex(bg.to.palette))
      base = from && to ? `linear-gradient(${bg.angle ?? 180}deg, ${from}, ${to})` : undefined
    }
    return base ? { on: 'custom', style: { '--hd2-custom': base } as CSSProperties } : { style: {} }
  }
  if (rendering === 'tinted') return { style: {} }
  const url = 'asset' in bg.source ? context.manifest.assets?.images?.[bg.source.asset]?.path : evaluate(bg.source, context.scope)
  if (typeof url !== 'string' || !url) return { style: {} }
  const src = 'asset' in bg.source ? context.assetUrl(url) : url
  const scrim = `linear-gradient(${imageScrims[bg.scrim === 'low' || bg.scrim === 'edges' ? bg.scrim : 'default']})`
  if (isMediaArtwork(bg.source, context.manifest.inputs)) return { style: {}, artwork: { src: src.trim(), scrim } }
  return { on: 'dark', style: {
    backgroundImage: `${scrim}, url("${src.replace(/["\\]/g, '')}")`,
    backgroundSize: 'cover', backgroundPosition: 'center',
  } }
}

/** Colours sampled on this page, so a remount (a page swiped back into view) is tinted from its first render. */
const sampledColors = new Map<string, string>()

/**
 * The average colour of an image as #rrggbb, or undefined until one loads (or when it can't be read). A new url keeps
 * the colour of the last one until its own is sampled, so a track change doesn't flash the untinted surface; a url
 * that can't be loaded or read has no colour.
 */
export function useImageColor(url: string | undefined) {
  const [color, setColor] = useState<string>()
  const [unreadable, setUnreadable] = useState<string>()
  const known = url ? sampledColors.get(url) : undefined
  useEffect(() => {
    if (!url || known || typeof Image === 'undefined') return
    let live = true
    const image = new Image()
    image.crossOrigin = 'anonymous'
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 8
        const draw = canvas.getContext('2d')
        if (!draw) return
        draw.drawImage(image, 0, 0, 8, 8)
        const data = draw.getImageData(0, 0, 8, 8).data
        let r = 0, g = 0, b = 0
        for (let i = 0; i < data.length; i += 4) { r += data[i]!; g += data[i + 1]!; b += data[i + 2]! }
        const n = data.length / 4
        const hex = '#' + [r, g, b].map(v => Math.round(v / n).toString(16).padStart(2, '0')).join('')
        sampledColors.set(url, hex)
        if (live) setColor(hex)
      } catch {
        // A cross-origin image without CORS can't be read: the system surface.
        if (live) setUnreadable(url)
      }
    }
    image.onerror = () => { if (live) setUnreadable(url) }
    image.src = url
    return () => { live = false }
  }, [url, known])
  return url && unreadable !== url ? known ?? color : undefined
}

export function Transition({ kind, value, children }: { kind?: V2WidgetNode['transition']; value: string; children: ReactNode }) {
  if (!kind) return <>{children}</>
  return <span key={value} className="hd2-tr" data-transition={kind}>{children}</span>
}

export function available(context: Context, input: string, action: string) {
  return context.state?.availableActions.some(item => item.inputKey === input && item.action === action) ?? false
}

/** The argument name a toggle, slider or stepper sends its value in, from the input's capability. */
export function controlArgument(context: Context, input: string, action: string) {
  const capability = context.manifest.inputs[input]?.capability
  return v2ControlArgument(capability && Object.hasOwn(context.capabilities, capability) ? context.capabilities[capability] : undefined, action)
}

export function renderNode(node: V2WidgetNode, context: Context, path: string): ReactNode {
  if (node.when !== undefined && !truthy(evaluate(node.when, context.scope))) return null
  const common = { 'data-priority': node.priority, 'data-accent': node.accent || undefined, 'data-grow': node.grow || undefined }
  switch (node.type) {
    case 'stack': case 'well':
      return <div key={path} {...common} className={node.type === 'well' ? 'hd2-stack hd2-well' : 'hd2-stack'}
        data-axis={node.axis ?? 'vertical'} data-align={node.align} data-justify={node.justify}
        style={{ gap: `calc(var(--hd2-space) * ${node.gap ?? 1.5})`, ...(node.type === 'stack' && node.inset !== undefined ? { paddingInline: `calc(var(--hd2-space) * ${node.inset})` } : {}) }}>
        {node.children.map((child, index) => renderNode(child, context, `${path}.${index}`))}
      </div>
    case 'spacer':
      return <span key={path} className="hd2-spacer" aria-hidden />
    case 'text': {
      const text = display(evaluate(node.text, context.scope))
      const role = typeRoles[node.role]
      // A line showing the widget's status takes the status tone (a red dot for Rejected, amber for Stale).
      const tone = isStatusBind(node.text) && context.scope.status ? context.statusTone : undefined
      const lines = node.lines ?? (node.role === 'body' ? 6 : node.role === 'title' ? 2 : 1)
      // A format's pad (a leading figure space) draws as a hidden digit, so "8 AM" keeps the width of "10 AM".
      const pad = text.startsWith('\u2007')
      return <span key={path} {...common} className="hd2-text" data-role={node.role} data-status-tone={tone} data-overflow={node.overflow} data-case={node.case} data-tabular={node.tabular || undefined} title={pad ? text.slice(1) : text} style={{
        color: resolveColor(node.color, context, node.accent), fontWeight: node.weight === 'bold' ? 650 : node.weight === 'medium' ? 500 : role.weight,
        WebkitLineClamp: node.role === 'title' && node.lines === 2 ? 'var(--hd2-name-lines, 2)' : lines,
      }}>{node.overflow === 'marquee'
        ? <Marquee key={text} text={text} />
        : pad ? <><span className="hd2-pad" aria-hidden="true">0</span>{text.slice(1)}</>
        : <Transition kind={node.transition} value={text}>{text}</Transition>}</span>
    }
    case 'value': {
      const shown = display(evaluate(node.value, context.scope))
      const unit = node.unit === undefined || shown === '—' ? '' : display(evaluate(node.unit, context.scope)).replace('—', '')
      return <div key={path} {...common} className="hd2-value" role="status" data-role={node.role ?? 'display'} data-tabular={node.tabular !== false} data-chars={valueLength(shown + unit)}
        style={{ color: resolveColor(node.color, context, node.accent), fontWeight: node.weight === 'bold' ? 650 : node.weight === 'medium' ? 500 : node.weight === 'regular' ? 400 : undefined }}>
        <Transition kind={node.transition} value={shown}><span>{shown}</span></Transition>{unit && <small>{unit}</small>}
      </div>
    }
    case 'time': {
      // auto, or no hourCycle, is the household's Time format (ADR-040), and 24-hour when nothing says otherwise.
      const chosen = node.hourCycle === undefined ? 'auto' : evaluate(node.hourCycle, context.scope)
      const cycle = chosen === 'h12' || chosen === 'h23' ? chosen : context.scope.hourCycle ?? 'h23'
      const parts = dateFormat(context.scope.locale, context.scope.timeZone, cycle === 'h12'
        ? { hour: 'numeric', minute: '2-digit', hourCycle: 'h12' } : { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(context.scope.now)
      const time = parts.filter(part => part.type !== 'dayPeriod').map(part => part.value).join('').trim()
      const period = parts.find(part => part.type === 'dayPeriod')?.value
      return <time key={path} {...common} className="hd2-value" data-role="display" data-tabular dateTime={context.scope.now.toISOString()}
        style={{ color: resolveColor(undefined, context, node.accent) }}>
        <Transition kind={node.transition} value={time}><span>{time}</span></Transition>{period && <small>{period}</small>}
      </time>
    }
    case 'date': {
      const options: Record<typeof node.style, Intl.DateTimeFormatOptions> = {
        long: { weekday: 'long', day: 'numeric', month: 'short' }, short: { weekday: 'short', day: 'numeric' },
        weekday: { weekday: 'long' }, day: { day: 'numeric' }, monthYear: { month: 'long', year: 'numeric' },
      }
      const roles = { long: 'label', short: 'title', weekday: 'caption', day: 'display', monthYear: 'label' } as const
      const text = dateFormat(context.scope.locale, context.scope.timeZone, options[node.style]).format(context.scope.now)
      return <time key={path} {...common} className="hd2-text" data-role={node.role ?? roles[node.style]} data-date={node.style} dateTime={isoDate(context.scope.now, context.scope.timeZone)}
        style={{ color: resolveColor(undefined, context, node.accent) }}>{node.transition ? <Transition kind={node.transition} value={text}>{text}</Transition> : text}</time>
    }
    case 'segmented':
      return <Segmented key={path} node={node} context={context} path={path} common={common} />
    case 'more': {
      // The More button (HAK-143): a glyph button that opens the drawer. With no rows to show it takes no space.
      const drawer = context.drawer
      if (!drawer) return null
      const glyph = <Icon data={namedIcons.more_horiz} />
      if (!drawer.open) return <span key={path} {...common} className="hd2-button" data-more aria-hidden>{glyph}</span>
      return <button key={path} {...common} type="button" className="hd2-button" data-more aria-label={`More settings for ${drawer.title}`}
        onClick={drawer.open}>{glyph}</button>
    }
    case 'toggle': case 'button': case 'slider': case 'stepper':
      // A region: a control with content, or a split stepper (which draws its own caption), owns its part of the tile to the edges (HAK-144).
      // Only a list stepper (the Climate fan mode) whose action the unit doesn't take is hidden, leaving its quadrant empty so the row keeps
      // its shape; range steppers and other regions stay as read-only readouts.
      if (node.type === 'stepper' && node.options && (node.content || node.presentation === 'split') && context.onIntent && !available(context, node.input, node.action)) return <div key={path} className="hd2-region" aria-hidden />
      if (node.content || (node.type === 'stepper' && node.presentation === 'split')) return <SurfaceArticle key={path} node={node} context={context} path={path} article={{ ...common }} region />
      if (node.type === 'toggle' && node.icon) return <ChipToggle key={path} node={node} context={context} common={common} />
      if (node.type !== 'toggle') return renderPrimitive(node, context, path)
      return renderToggle(node, context, path, common)
    default:
      return renderPrimitive(node, context, path)
  }
}

/**
 * A round icon chip inside a tile (a climate unit's power, ADR-032): lit when on. Without its action it is a readout
 * that shows the state and takes no touches.
 */
function ChipToggle({ node, context, common }: { node: Extract<V2WidgetNode, { type: 'toggle' }>; context: Context; common: Record<string, unknown> }) {
  const reported = truthy(evaluate(node.value, context.scope))
  const isOn = requestedFor(context.feedback, node.input, node.action) ?? reported
  const arg = controlArgument(context, node.input, node.action)
  const interactive = !!context.onIntent && !!arg && available(context, node.input, node.action)
  const ready = interactive && context.scope.inputs[node.input]?.availability === 'ready'
  const glyph = <Icon data={iconFor(node.icon!, context)} weight={isOn ? 'fill' : 'regular'} />
  if (!interactive) return <span {...common} className="hd2-chip" data-lit={isOn || undefined} aria-hidden>{glyph}</span>
  return <button {...common} type="button" role="switch" className="hd2-chip" data-lit={isOn || undefined} aria-checked={isOn} aria-disabled={!ready || undefined}
    aria-label={`${display(context.scope.settings.label ?? context.manifest.title)} ${node.action === 'setPower' ? 'power' : node.action}`}
    onClick={() => { if (ready && arg) context.onIntent?.({ instanceId: context.widget.id, inputKey: node.input, action: node.action, args: { [arg]: !isOn } }) }}>
    {glyph}
  </button>
}

function renderToggle(node: Extract<V2WidgetNode, { type: 'toggle' }>, context: Context, path: string, common: Record<string, unknown>): ReactNode {
  const current = context.scope.inputs[node.input]
  const reported = truthy(evaluate(node.value, context.scope))
  const isOn = requestedFor(context.feedback, node.input, node.action) ?? reported
  const ready = current?.availability === 'ready'
  const arg = controlArgument(context, node.input, node.action)
  if (!context.onIntent || !arg || !available(context, node.input, node.action)) return null
  return <button key={path} {...common} type="button" role="switch" className="hd2-toggle" aria-checked={isOn} disabled={!ready}
    aria-label={`${display(context.scope.settings.label ?? context.manifest.title)} ${node.action === 'setPower' ? 'power' : node.action}`}
    onClick={() => { if (ready) context.onIntent?.({ instanceId: context.widget.id, inputKey: node.input, action: node.action, args: { [arg]: !isOn } }) }}>
    <span className="hd2-toggle-led" aria-hidden data-lit={isOn} />
    <span>{isOn ? 'On' : 'Off'}</span>
  </button>
}

function status(context: Context) {
  const keys = Object.keys(context.manifest.inputs)
  if (keys.some(key => !context.widget.bindings[key])) return 'Setup'
  const inputs = keys.map(key => context.state?.inputs[key])
  if (inputs.some(current => !current || current.availability === 'unavailable')) return 'No data'
  if (inputs.some(current => current?.availability === 'stale')) return 'Stale'
  if (context.feedback?.pending) return 'Sending'
  // Read-only (ADR-025): the widget has controls, but none of their actions is available.
  const controls = controlInputs(context.manifest)
  if (controls.size && ![...controls].some(input => context.state?.availableActions.some(action => action.inputKey === input))) return 'Read-only'
  return undefined
}

const isStatusBind = (expr: unknown) => typeof expr === 'object' && expr !== null && 'bind' in expr && (expr as { bind: string }).bind === 'status'

/** Whether a layout has a text line bound to the widget's status. */
function showsStatus(node: V2WidgetNode): boolean {
  if (node.type === 'text' && isStatusBind(node.text)) return true
  const children = 'children' in node ? node.children : 'content' in node && node.content ? node.content : []
  return children.some(showsStatus)
}

/** Inputs that a control node in any layout sends actions to. */
function controlInputs(manifest: V2WidgetPackage) {
  const inputs = new Set<string>()
  const walk = (node: V2WidgetNode) => {
    if ('input' in node && 'action' in node) inputs.add(node.input)
    const children = 'children' in node ? node.children : 'content' in node && node.content ? node.content
      : node.type === 'repeat' ? [node.template, ...(node.groupBy ? [node.groupBy.heading] : [])] : node.type === 'gridRepeat' ? [node.cell] : []
    children.forEach(walk)
  }
  for (const layout of manifest.layouts) [layout.root, layout.ambient, layout.interactive].forEach(root => { if (root) walk(root) })
  return inputs
}

/** A long number steps its type down so it fits its slot: "long" from 6 characters, "longer" from 8. */
export function valueLength(text: string) {
  return text.length >= 8 ? 'longer' : text.length >= 6 ? 'long' : undefined
}

const travelling = new Set(['cover.position.v1'])

/**
 * An input's report with the action asked for laid over it while its command is in flight or queued (optimistic
 * rendering): each argument that names a field of the report, such as `mode`, `target` or `isOn`, shows the value asked
 * for, so a Mode option lights and a target reads its new value at once. The controller drops the intent when the
 * command finishes; a failure then shows the device's value again, with its tag.
 */
function asked(input: V1RuntimeWidgetState['inputs'][string] | undefined, key: string, feedback?: LightFeedback, capability?: string) {
  // A cover's position is where it physically is, and it takes a while to get anywhere: the position asked for is its
  // target (the Blind's target line), so the report stands until Home Assistant says the cover moved.
  if (capability && travelling.has(capability)) return input
  const intents = Object.values(feedback?.intents ?? {}).filter(intent => intent.inputKey === key)
  if (!input || !intents.length || !input.value || typeof input.value !== 'object' || Array.isArray(input.value)) return input
  const value = input.value as Record<string, unknown>
  // Every action in flight on this input lays its arguments over the report, in the order they were asked for.
  const fields = intents.flatMap(intent => Object.entries(intent.args).filter(([name]) => Object.hasOwn(value, name)))
  return fields.length ? { ...input, value: { ...value, ...Object.fromEntries(fields) } } : input
}

function isoDate(date: Date, timeZone: string | undefined) {
  const { year, month, day } = wallClock(date, timeZone)
  return `${String(year).padStart(4, '0')}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/** The scope's language, clock and time zone from what the host passed. */
function scopeFormats(formats: DisplayFormats): Pick<Scope, 'locale' | 'hourCycle' | 'timeZone'> {
  const locale = effectiveLocale(formats)
  const hourCycle = resolvedHourCycle(locale, formats.hourCycle)
  const timeZone = usableTimeZone(formats.timeZone)
  return { ...(locale ? { locale } : {}), ...(hourCycle ? { hourCycle } : {}), ...(timeZone ? { timeZone } : {}) }
}

/**
 * Renders a version 2 widget package with the display's style (ADR-031). The layout is chosen by
 * footprint, and the system owns the frame, type, spacing and motion; the package supplies structure,
 * palette and content.
 */
export function WidgetV2({ widget, manifest, cols, rows, variant, style: styleOverride, state, feedback, onIntent, now, locale, formats, assetUrl = path => path, slots, capabilities = v2StandardCapabilities }: {
  widget: DisplayWidget
  manifest: V2WidgetPackage
  cols: number
  rows: number
  variant?: 'ambient' | 'interactive'
  /** Defaults to the style of the surrounding StyledSurface. */
  style?: DisplayStyle
  state?: V1RuntimeWidgetState
  feedback?: LightFeedback
  onIntent?: (intent: WidgetIntent) => void
  now?: Date
  /** A language for times and dates; formats.locale wins when both are given. */
  locale?: string
  /** The household's language, clock and time zone (ADR-040). Without them the widget follows the browser and device. */
  formats?: DisplayFormats
  assetUrl?: (path: string) => string
  /** Content for a Full Page layout's named slots, supplied by the page (complications). */
  slots?: Record<string, ReactNode>
  /** Capability contracts for the bound inputs; defaults to Haku's standard capabilities. */
  capabilities?: V2CapabilityRegistry
}) {
  // Redraw when a drawing for one of its icons arrives after the bundle (Studio's catalog, or the server).
  useSyncExternalStore(subscribeIcons, iconsVersion, iconsVersion)
  const clock = useMinuteClock(now)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const contextStyle = useDisplayStyle()
  const style = styleOverride ?? contextStyle
  const footprint = rows === 0 || cols === 0 ? 'full' : `${cols}x${rows}`
  const layout = manifest.layouts.find(item => item.footprint === footprint)
  const scope: Scope = {
    inputs: Object.fromEntries(Object.keys(manifest.inputs).map(key => [key, widget.bindings[key] ? asked(state?.inputs[key], key, feedback, manifest.inputs[key]?.capability) : undefined])),
    settings: settingValues(manifest, widget.settings),
    now: clock, ...scopeFormats({ ...formats, locale: formats?.locale ?? locale }),
  }
  const context: Context = { widget, manifest, style, state, feedback, onIntent, assetUrl, scope, slots, capabilities }
  // A layout may override the package's background for its footprint (full-bleed artwork on a large Media tile).
  const backdrop = layout?.background ?? manifest.container?.background
  // A background bound to an image (album artwork) takes the image's average colour, clamped like any other (ADR-032).
  const boundBackground = backdrop?.kind === 'color' && !isPaletteRef(backdrop.color) ? evaluate(backdrop.color, scope) : null
  const sampled = useImageColor(typeof boundBackground === 'string' && !hexColor.test(boundBackground) ? boundBackground : undefined)
  const label = display(scope.settings.label ?? manifest.title)
  // The More drawer: titled by the tile's label unless the widget names it; offered only while it has rows to show.
  const drawerTitle = manifest.drawer?.title === undefined ? label : display(evaluate(manifest.drawer.title, scope))
  const drawerSections = manifest.drawer ? visibleDrawer(manifest.drawer, context) : []
  if (drawerSections.length) context.drawer = { title: drawerTitle, ...(onIntent ? { open: () => setDrawerOpen(true) } : {}) }
  // A long-press anywhere on the tile opens it too (not on a stepper's − and +, which repeat).
  const longPress = useLongPress(context.drawer?.open)
  // A drawer that can't draw (no rows left, the display gone) is closed, so it never pops back open on its own.
  const canDraw = !!onIntent && drawerSections.length > 0
  useEffect(() => { if (drawerOpen && !canDraw) setDrawerOpen(false) }, [drawerOpen, canDraw])
  // Mounted while it can draw, so Base UI plays its closing animation before taking it away.
  const drawer = manifest.drawer && canDraw &&
    <MoreDrawer title={drawerTitle} kind={manifest.title} sections={drawerSections} context={context} open={drawerOpen} onOpenChange={setDrawerOpen} dismissible={!longPress.holding} />
  const note = feedback?.message ?? status(context)
  const bg = background(context, backdrop, sampled)
  const root = layout ? (variant && layout[variant]) || layout.root : undefined
  const litWhen = manifest.container?.lit
  const lit = litWhen !== undefined && truthy(evaluate(litWhen, scope))
  // A light's warmth tints its lit surface (ADR-032 amendment, lights); a tile without one keeps the key's lit colour.
  const tint = manifest.container?.litTint === undefined ? undefined : evaluate(manifest.container.litTint, scope)
  const tinted = typeof tint === 'number' && Number.isFinite(tint) ? litVariables(warmthColor(tint), style) : undefined
  const dim = note === 'Stale' || note === 'No data' || note === 'Setup'
  if (litWhen !== undefined) context.surface = { lit: lit && !dim }
  // The attention tone turns the tile amber while its expression holds (ADR-032 amendment); stale data never warns.
  const attention = manifest.container?.attention !== undefined && !dim && truthy(evaluate(manifest.container.attention, scope))
  // A layout with a state line shows the status there, in place of the state, instead of a tag over the tile.
  if (note && note !== 'Read-only') { scope.status = note; context.statusTone = statusTone(note, feedback) }
  const inLine = !!root && !!scope.status && showsStatus(root)
  const shape = v2LayoutShape(manifest, footprint)
  // Capsules other than the 1×1 circle draw continuous ends (ADR-032): the outline follows the tile's size.
  // A bare tile (ADR-032 amendment) draws no surface: no fill, rim, blur or shadow, so no capsule clip either, which would
  // cut the text halo at the ends. Its content keeps the shape's inset. Full Page layouts are always bare.
  const bare = !v2ShowsBackground(manifest, widget.settings)
  const continuous = shape === 'capsule' && footprint !== '1x1' && !bare
  const capsuleRef = useContinuousCapsule(continuous)
  const capsuleShadow = continuous && <span className="hd2-capsule-shadow" aria-hidden />
  const article = {
    ref: capsuleRef,
    className: 'hd2', 'aria-label': label, 'data-shape': shape, 'data-footprint': footprint, 'data-on': bg.on, 'data-bare': bare || undefined, 'data-compact': cols === 1 || rows === 1,
    'data-stale': note === 'Stale',
    'data-lit': (lit && !dim) || undefined, 'data-lit-outline': (lit && dim) || undefined, 'data-tone': attention ? 'attention' : undefined,
    // ADR-032 states: stale and unavailable dim the tile and turn the lit tint into an outline; read-only drops pressed depth.
    'data-state': note === 'Stale' ? 'stale' : note === 'No data' ? 'unavailable' : note === 'Read-only' ? 'readonly' : undefined, 'data-thin': (cols === 1 || rows === 1) && footprint !== 'full' ? (rows === 1 ? 'row' : 'column') : undefined,
    style: { ...bg.style, ...tinted, ...(layout?.padding === undefined ? {} : { padding: `calc(var(--hd2-space) * ${layout.padding})` }) } as CSSProperties,
    ...longPress.handlers,
  }
  // Without a status line the status is a small mark in the corner, never over the content: a triangle for a warning, a
  // crossed circle for a failure, a dot for the rest, so it never rests on colour alone. The words stay in its name.
  const tone = note ? statusTone(note, feedback) : undefined
  const tag = note && !inLine && <StatusMark note={note} tone={tone} />
  // A read-only surface control keeps its state and drops the pressed depth instead of carrying a tag (ADR-032); the
  // switch still announces itself as unavailable.
  const artworkLayer = bg.artwork?.src && <span className="hd2-artwork-backdrop" aria-hidden
    style={{ '--hd2-artwork-scrim': bg.artwork.scrim } as CSSProperties}>
    <ArtworkImage src={bg.artwork.src} />
  </span>
  if (v2IsSurfaceControl(root)) return <>
    {capsuleShadow}
    <SurfaceArticle node={root} context={context} path="root" article={article}
      note={<>{artworkLayer}{note === 'Read-only' ? undefined : tag}{drawer}</>} />
  </>
  return <>
    {capsuleShadow}
    <article {...article}>
      {artworkLayer}
      {root ? renderNode(root, context, 'root') : <span className="hd2-text" data-role="caption">Unsupported size</span>}
      {tag}
      {drawer}
    </article>
  </>
}

/**
 * A status mark: a triangle for a warning, a crossed circle for a failure, a dot for the rest, so it never rests on
 * colour alone. The words stay in its name.
 */
export function StatusMark({ note, tone, className = 'hd-light-status' }: { note: string; tone?: StatusTone; className?: string }) {
  return <span className={className} role="status" title={note} data-tone={tone}>
    {tone === 'warning' || tone === 'danger' ? <Icon data={tone === 'warning' ? namedIcons.warning : namedIcons.error} /> : null}<span className="hd2-sr">{note}</span>
  </span>
}
