import { ChartRenderer } from './chart-renderer.tsx'
import { chartResources } from './chart-scope.ts'
import { widgetAspectRatio, calendarRangeCapability, checkCalendarRange, civilDateOf, rangeCoverage, spanRange, type CalendarRangeReport, checkHistory, conditionMatches, historyCapabilityKind, historyDerived, historyRequestAt } from '@haku/contracts/widgets'
import { Grid, Modified, useFitting } from './layout-react.tsx'
import { drawsModifiers, offerAttributes } from './offered.ts'
import { UnitRun } from './unit-run.tsx'
import { Component, Fragment, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { blockedReason } from './blocked.ts'
import { NoticeContext } from './confirm.ts'
import { useContinuousCapsule } from '../capsule.ts'
import { useConcentric } from './concentric.ts'
import { typeAttributes } from './typography.ts'
import type { WidgetNode } from '@haku/contracts/widgets'
import { isIconName } from '@haku/contracts'
import { mappedIcon, mappedTint, standardRegistry, widgetFootprintCorners, isFootprintGroup } from '@haku/contracts/widgets'
import { clampBackground } from '../display/style.ts'
import { Columns } from './columns.tsx'
import { Repeat, Span } from './repeat.tsx'
import { entryIntent, entryResource } from './list-entries.ts'
import { entryList, isListInput } from '@haku/contracts/widgets'
import { iconData, iconsVersion, subscribeIcons, transportIconViewBoxes } from '../display/icons.ts'
import { extensionImage, extensionImageSource, imagesVersion, subscribeImages } from '../display/extension-images.ts'
import { NamedIconSvg } from '../display/haku-icon.tsx'
import { PhotoLayers } from '../display/background.tsx'
import { StyleContext, useDisplayStyle } from '../display/surface.tsx'
import { photoFields } from './photo.ts'
import { WidgetBackgroundLayer, widgetBackground } from './page-background.tsx'
import { CannotShow, CannotShowTile } from './cannot-show.tsx'
import { retryImage } from '../display/image-retry.ts'
import { paleKey, themedKey } from '../oklch.ts'
import { AppearContext, FadingText, FrameClock, MotionProvider, RollingText, SwappingIcon, useMotionHost } from './motion.tsx'
import { warmthColor } from './warmth.ts'
import { commandFailure, type WidgetCommandFailure } from './failure.ts'
import { MoreButton, MoreDrawer, useLongPress } from './drawer.tsx'
import { drawerTitle, visibleDrawer } from './drawer-model.ts'
import { Choice } from './choice.tsx'
import { useCommand } from './command.ts'
import { HoldContext, nextHeld, overlayHeld, type Held } from './held.ts'
import { choiceChips } from './choice-model.ts'
import { Control, raisesLevel } from './control.tsx'
import { ListPages, Pager, PagesContext } from './paged-list.tsx'
import { FittedList } from './fitted-list.tsx'
import { DateGrid, DayColumns } from './calendar-views.tsx'
import { Timeline } from './timeline.tsx'
import { itemTone } from './tones.ts'
import { Marquee, MarqueeGroup, MarqueeProvider, Progress, artworkSurface, artworkUrl, useArtworkColor } from './media.tsx'
import { Turning } from './still.tsx'
import { countdownText, environment, tilePaint, layoutFor, motionLevel, formatValue, read, valueOf, sceneClockCaption, sceneClockDemand, scenePaletteColors, showsBackground, tileStatus, widgetHourCycle, type Scope, type WidgetEnvironment, type WidgetIntent, type WidgetProps } from './model.ts'
import { SceneRenderer } from './scene-renderer.tsx'
import { chosenBy, isLine, drawsOwnLoading, readsInputs, redacts, useLoadingPhase, type Redaction } from './skeleton.ts'
import { previewData } from '@haku/contracts/widgets'
import { clockText } from './chart-text.ts'
import { deriveSceneClock, deriveSun, deriveSweepAngles, type SweepAngles } from './scene-time.ts'

export type { WidgetEnvironment, WidgetResource, WidgetIntent, WidgetProps, WidgetCoverContext } from './model.ts'
export { sceneClockDemand, motionLevel, showsBackground, showsTextOnBackground, tileStatus, widgetHourCycle, type WidgetMotionLevel, type WidgetInputStatus, type WidgetTileStatus } from './model.ts'
// Studio's size note counts a choice's options as the tile draws them (HAK-366).
export { choiceOptions, type ChoiceOption } from './choice-model.ts'
export { commandFailure, type WidgetCommandFailure, type WidgetStatusTone } from './failure.ts'

/** `accentSecondary` text: the key in a secondary tone, mixed with the secondary ink where the text sits. */
const accentSecondaryInk = 'color-mix(in oklch, var(--hw-color) 62%, var(--hw-secondary, currentColor))'
type Context = WidgetProps & { env: WidgetEnvironment; hasClockCaption:boolean; scenePaints:Record<string,string>; sweep:{angles?:SweepAngles;quiet:boolean}
  /** The inputs' own reports, without held optimistic values: controls read these to see the device confirm (HAK-376). */
  reports?: Scope
  /** The More drawer, when the widget has one with rows to show now. */
  drawer?: { title:string; open?:()=>void }
  /** While a loading skeleton shows (doc 30): what to draw as bars and blocks. */
  redaction?: Redaction
  /** The tile's prefix for view transition names: its pictures morph between variants. */
  morph?: string }

/**
 * The view transition name a picture or a text from a report takes in this tile, the same in every variant that shows
 * it, so the artwork and the song's title move into place when the cover wakes. Names are made unique per transition
 * (uniqueMorphs) in case a layout shows the same source twice.
 */
function morphName(context: Context, node: WidgetNode) {
  if (!context.morph) return undefined
  const source = node.type === 'image' ? node.source : node.type === 'text' ? node.text : undefined
  const refs = !source || typeof source !== 'object' ? [] : 'ref' in source ? [source.ref] : 'join' in source
    ? source.parts.flatMap(part => typeof part === 'object' && part && 'ref' in part ? [part.ref] : []) : []
  if (!refs.length) return undefined
  return context.morph + '-' + node.type[0] + '-' + refs.join('_').replace(/[^A-Za-z0-9_-]/g, '-')
}

/** Leaves one element per view transition name in this tile: a second one would abort the whole transition. */
function uniqueMorphs(prefix: string) {
  const seen = new Set<string>()
  for (const element of Array.from(document.querySelectorAll<HTMLElement>('.hw [style*="view-transition-name"]'))) {
    const name = element.style.viewTransitionName
    if (!name.startsWith(prefix)) continue
    const box = element.getBoundingClientRect()
    if (seen.has(name) || !box.width) element.style.viewTransitionName = 'none'
    else seen.add(name)
  }
}

class Boundary extends Component<{ children: ReactNode; fallback: ReactNode },{ failed:boolean }> {
  state = { failed:false }
  static getDerivedStateFromError() { return { failed:true } }
  render() { return this.state.failed ? this.props.fallback : this.props.children }
}

/**
 * An image's picture, or its fallback while there is no source or the source fails to load. A picture that failed is asked
 * for again a few times while it is the one to show, and afresh when it comes back (HAK-537).
 */
/**
 * One of the extension's own images (HAK-840). It measures its box first, so the display loads it at about the size it
 * is drawn, and draws the widget's fallback while the server hasn't said where the image is.
 */
function OwnImage({ name, theme, alt, fallback }: { name: string; theme: 'light' | 'dark'; alt: string; fallback: ReactNode }) {
  useSyncExternalStore(subscribeImages, imagesVersion, imagesVersion)
  const probe = useRef<HTMLSpanElement>(null)
  const [pixels, setPixels] = useState<number>()
  useLayoutEffect(() => {
    const box = probe.current?.parentElement?.getBoundingClientRect()
    if (box) setPixels(Math.max(box.width, box.height) * (globalThis.devicePixelRatio || 1))
  }, [])
  const image = extensionImage(name)
  if (!image) return <>{fallback}</>
  if (pixels === undefined) return <span ref={probe} hidden />
  return <ImageOrFallback src={extensionImageSource(image, theme, pixels)} alt={alt} fallback={fallback} />
}

function ImageOrFallback({ src, alt, fallback }: { src: string | undefined; alt: string; fallback: ReactNode }) {
  const [failed, setFailed] = useState<string>()
  // A new picture, such as the next song's artwork, fades in over the old one as it settles from a slight zoom.
  // The old picture stays fully shown until the new one has loaded, so a slow download never leaves a gap.
  const { level } = useMotionHost()
  const [leaving, setLeaving] = useState<string>()
  const [loaded, setLoaded] = useState<string>()
  const last = useRef(src)
  const image = useRef<HTMLImageElement>(null)
  if (last.current !== src) {
    // Only a picture that was on screen leaves; one still loading is simply replaced. It keeps its key, so the
    // same element stays on screen instead of loading the old picture again.
    const shown = loaded === last.current ? last.current : leaving
    setLeaving(level !== 'off' && shown && src && failed !== shown && shown !== src ? shown : undefined)
    last.current = src
    setFailed(undefined)
  }
  // A cached picture is complete before React sees its load event.
  useLayoutEffect(() => {
    const element = image.current
    if (src && element?.complete && element.naturalWidth > 0) setLoaded(src)
  }, [src])
  const missing = !!src && failed === src
  useEffect(() => missing ? retryImage(src, () => setFailed(undefined)) : undefined, [missing, src])
  if (!src || missing) return <>{fallback}</>
  const crossing = leaving !== undefined && leaving !== src
  const ready = loaded === src
  return <>
    {crossing && <img key={leaving} className={ready ? 'hw-image-out' : undefined} src={leaving} alt="" aria-hidden onAnimationEnd={() => setLeaving(undefined)}/>}
    <img key={src} ref={image} className={crossing ? (ready ? 'hw-image-in' : 'hw-image-wait') : undefined} src={src} alt={alt}
      onLoad={() => setLoaded(src)} onError={() => { setFailed(src); setLeaving(undefined) }}/>
  </>
}

/** The mark beside "Add" in an empty place, drawn here because a display never needs it. */
const AddMark = () => <svg aria-hidden="true" viewBox="0 0 24 24" width="1.2em" height="1.2em" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
  <circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/></svg>

/** Whether a node only holds places for complications, and rules between them, and none is filled (HAK-694). */
function emptyPlaces(node: WidgetNode, context: Context): boolean {
  if (node.type === 'slot') return !!context.cover || !context.complications?.[node.slot]
  if (node.type !== 'row' && node.type !== 'column' && node.type !== 'alternatives') return false
  return node.children.some(child => child.type !== 'rule') && node.children.every(child => child.type === 'rule' || emptyPlaces(child, context))
}

function render(node: WidgetNode, scope: Scope, context: Context, key: number|string = 0, path = ''): ReactNode {
  if (!conditionMatches(node.when,scope)) return null
  // Left out with its gaps and padding, so a page without complications looks as it does without places. Studio shows them.
  if ((context.cover || !context.slotTargets) && emptyPlaces(node,context)) return null
  const chosen = chosenBy(context.redaction,node.when)
  if (chosen !== context.redaction) context = {...context, redaction:chosen}
  const child = (n:WidgetNode,i:number,p:string) => render(n,scope,context,i,p)
  // A modified picture or text morphs itself, not its wrapper: a wrapper can be wider than the picture it
  // centres (a square cover in a wide row), and morphing that box would not resize the picture.
  if (drawsModifiers(node)) return <Modified key={key} node={node} path={path}
    render={child} tone={(index,keep) => itemTone(read(index,scope),context.env,keep)}
    opener={context.env.active && context.variant !== 'ambient' && !context.cover ? context.openCover : undefined}/>
  const font = node.type === 'text' || node.type === 'value' || node.type === 'countdown' ? node.typography : undefined
  const common = {
    'data-path':path, 'data-priority':node.priority, 'data-accent':node.accent,
    // Doc 37: whether and how soon this node gives way when its stack runs short of width (offered.css).
    ...offerAttributes(node),
    // Numbers that change in place use tabular figures; literal text keeps proportional ones.
    ...typeAttributes(font, node.type === 'value' || (node.type === 'text' && typeof node.text === 'object') ? 'tabular'
      : node.type === 'text' ? 'proportional' : node.type === 'countdown' ? 'tabular' : undefined),
  }
  // A painted text or value takes the key colour at full strength or a palette colour (HAK-273).
  const paint = (node.type === 'text' || node.type === 'value' || node.type === 'icon') ? node.paint : undefined
  // An icon standing in for a word takes the word's ink level.
  if (node.type === 'icon' && node.level) Object.assign(common, {'data-icon-level':node.level})
  if (paint !== undefined) Object.assign(common, {'data-paint':paint,
    style:{...common.style, color:paint === 'accent' ? 'var(--hw-accent-ink, var(--hw-color))'
      : paint === 'accentSecondary' ? accentSecondaryInk : context.scenePaints[paint]}})
  switch (node.type) {
    // With no rows to show the More button hides and takes no space (ADR-039).
    case 'more':
      return context.drawer ? <MoreButton key={key} title={context.drawer.title} disabled={!context.drawer.open} outset={node.outset}
        onOpen={() => context.drawer?.open?.()}/> : null
    case 'pager':
      return <Pager key={key} count={node.count !== false} locale={context.env.locale} path={path} placed
        live={!!(context.env.active && context.variant !== 'ambient' && context.onIntent)}/>
    case 'disc':
    {
      const disc = <span className="hw-disc" key={key} {...common} data-lit={node.lit === undefined ? undefined : read(node.lit,scope) === true}>{child(node.content,0,path+'/content')}</span>
      if (node.ring === undefined) return disc
      // v2's ring (HAK-310): just outside the chip, which keeps its place. A position fills it; none turns a quarter arc.
      const amount = read(node.ring,scope)
      const known = typeof amount === 'number' && Number.isFinite(amount)
      const filled = known ? Math.min(100,Math.max(0,amount)) : 28
      return <Turning key={key} className="hw-ring" data-indeterminate={known ? undefined : true}>
        {disc}
        <svg viewBox="0 0 36 36" role={known ? 'meter' : 'progressbar'} aria-valuenow={known ? Math.round(filled) : undefined}
          aria-valuemin={known ? 0 : undefined} aria-valuemax={known ? 100 : undefined} aria-valuetext={known ? undefined : 'In progress'}>
          <circle cx="18" cy="18" r="15.5" pathLength="100" strokeDasharray={filled+' 100'}/>
        </svg>
      </Turning>
    }
    case 'countdown':
      return context.cover?.endsAt === undefined ? null
        : <Countdown key={key} endsAt={context.cover.endsAt} returnTo={context.cover.returnTo ?? 'Home'} common={common}/>
    case 'coverAction':
      if (!context.cover) return null
      return <button key={key} type="button" className="hw-cover-action" aria-label={node.label} {...common}
        onClick={() => context.cover?.onDismiss?.()}>
        {node.style ? render(node.style,scope,context,0,path+'/style') : <span className="hw-text">{node.label}</span>}
      </button>
    case 'slot': {
      // Doc 29: an unfilled slot is absent, so the layout collapses it. An unavailable complication shows its short
      // form with the doc 27 fade, so a filled slot is never blank. The face only ever sees the resolved text.
      // A cover shows no slots: it keeps the face's own content only.
      if (context.cover) return null
      const resolved = context.complications?.[node.slot]
      if (!resolved) return context.slotTargets
        ? <span key={key} className="hw-slot" data-slot={node.slot} data-empty="true" role="button" aria-label="Add a complication" {...common}>
          <AddMark/><span aria-hidden="true">Add</span></span>
        : null
      const complication = { shape: resolved.shape, icon: resolved.icon, label: resolved.label,
        text: resolved.unavailable ? resolved.short : resolved.text, unavailable: resolved.unavailable }
      const inner = node.style ? render(node.style,{...scope,$complication:complication},context,0,path+'/style')
        : <>{resolved.icon && iconData(resolved.icon) && <NamedIconSvg width="1.2em" height="1.2em"
            paths={iconData(resolved.icon)!.regular}/>}<span className="hw-text">{complication.text}</span></>
      return <span key={key} className="hw-slot" data-slot={node.slot} data-shape={resolved.shape} data-faded={resolved.unavailable || undefined}
        role="group" aria-label={resolved.unavailable ? resolved.short + ', unavailable' : resolved.spoken} {...common}>
        <span aria-hidden="true" className="hw-slot-content">{inner}</span></span>
    }
    case 'rule':
      return <span aria-hidden key={key} {...common} className="hw-rule" data-axis={node.axis}/>
    case 'progress':
      return <Progress key={key} node={node} scope={scope} common={common} redacted={redacts(context.redaction,node,node.value)} context={{now:context.env.now, quiet:!!(context.env.lowPower || context.env.reducedMotion),
        resources:context.resources, onIntent:context.env.active && context.variant !== 'ambient' ? context.onIntent : undefined}}/>
    case 'grid': return <Grid key={key} node={node} path={path} render={child} zoom={context.env.zoom}/>
    case 'alternatives': return node.children.map((n,i)=>
      <div key={path+'/'+i} className="hw-choice" data-choice={i} hidden={i!==0}>{child(n,i,path+'/children/'+i)}</div>)
    case 'row': case 'column': {
      // A line of words with data in it ("Cool · now 33.5°") is one bar in a skeleton, separators and all (doc 30).
      const line = node.type === 'row' && isLine(node.children, context.redaction)
      const inner = line ? {...context, redaction:{...context.redaction!, chosen:true}} : context
      return <div key={key} data-align={node.arrange?.align ?? node.align} data-justify={node.arrange?.justify}
        data-fill={node.arrange?.fill} data-arranged={node.arrange ? true : undefined}
        className={'hw-'+node.type+(line ? ' hw-line-bar' : '')} {...common}
        style={node.arrange?.gap===undefined ? undefined : {gap:'calc('+node.arrange.gap+' * var(--u))','--hw-gap':'calc('+node.arrange.gap+' * var(--u))'} as CSSProperties}>
        {node.children.map((child,i) => render(child,scope,inner,i,path+'/children/'+i))}
      </div>
    }
    case 'image': {
      const ownImage = typeof node.source === 'string' ? node.source : undefined
      const src = ownImage ? undefined : context.resolveAsset?.(read(node.source,scope))
      const ratio = widgetAspectRatio(node.aspect)
      // The picture morphs itself, with or without modifiers, so the moving box is always the picture's own.
      const morph = morphName(context,node)
      const own = (common as {style?:CSSProperties}).style
      const style = {...own, ...(ratio ? {'--hw-aspect':ratio} : {}), ...(morph ? {viewTransitionName:morph, viewTransitionClass:'hw-morph'} : {})} as CSSProperties
      return <div key={key} className={redacts(context.redaction,node,node.source) ? 'hw-image hw-redact-block' : 'hw-image'} {...common}
        {...(ratio ? {'data-aspect':true} : {})} {...(ownImage ? {'data-own':true} : {})} style={style}>
        {ownImage ? <OwnImage name={ownImage} theme={context.env.theme} alt={node.label ?? ''} fallback={child(node.fallback,0,path+'/fallback')}/>
          : <ImageOrFallback src={src} alt={node.label ?? ''} fallback={child(node.fallback,0,path+'/fallback')}/>}
      </div>
    }
    case 'icon': {
      const size = node.size===undefined ? '1.2em' : node.size*context.env.zoom/100
      // A swapping icon keeps the node's attributes on its stable wrapper; a snapping one keeps them on the svg.
      const draw = (identity:string, attributes:object = {}) => {
        const [name,filled] = identity.split('|') as [string,string]
        // A valid name this renderer has no drawing for yet keeps its box, so the layout holds.
        const paths = iconData(name)
        // Transport glyphs (play, pause, skip) are drawn from v2's tighter crops, so they read at v2's height (HAK-312).
        const viewBox = paths ? transportIconViewBoxes.get(paths) : undefined
        return <NamedIconSvg {...attributes} label={node.label} width={size} height={size} viewBox={viewBox} paths={!paths ? [] : filled==='1' ? paths.fill : paths.regular} />
      }
      // A name from a setting or report (HAK-305), or a weather condition through the host's map. A name that isn't a
      // Material Symbols name draws an empty box; a slot style whose complication has no icon draws nothing.
      const named = typeof node.name === 'string' ? node.name
        : 'map' in node.name ? mappedIcon(node.name.map,read({ref:node.name.ref},scope)) : read(node.name,scope)
      if (named == null) return null
      const identity = `${isIconName(named) ? named : ''}|${read(node.filled,scope)===true ? 1 : 0}`
      // An icon chosen by the device (not a decorative or setting icon) is a block in a skeleton (doc 30).
      if (redacts(context.redaction,node,typeof node.name === 'string' ? undefined : node.name)) Object.assign(common,{className:'hw-redact-block'})
      const glyph = node.transition==='none' ? <Fragment key={key}>{draw(identity,common)}</Fragment>
        : <SwappingIcon key={key} identity={identity} attributes={common}>{icon => draw(icon)}</SwappingIcon>
      // A turning glyph (a fan that is on, HAK-311) turns inside a wrapper, so the glyph keeps its own size and colour.
      return node.spin !== undefined && read(node.spin,scope) === true ? <Turning key={key} className="hw-spin">{glyph}</Turning> : glyph
    }
    case 'text': {
      const value = typeof node.text === 'object' && 'join' in node.text
        ? node.text.parts.map(part => read(part,scope)).filter(part => part != null && part !== '').join(node.text.join) || undefined
        : read(node.text,scope)
      if (value == null) return null
      const text = String(value)
      // In a skeleton, text from an input becomes a rounded bar the width of the preview's text (doc 30).
      const bar = redacts(context.redaction,node,node.text)
      // A failed command's words lead with a dot in their tone, as v2's state line, so they never rest on colour alone.
      const tone = typeof node.text === 'object' && 'ref' in node.text && node.text.ref === '$status.message' ? read({ref:'$status.tone'},scope) : undefined
      const morph = morphName(context,node)
      const span = (fade:{className?:string;onAnimationEnd?:()=>void}) => <span className={fade.className ? 'hw-text '+fade.className : 'hw-text'}
        onAnimationEnd={fade.onAnimationEnd} data-role={node.role} data-level={node.level} data-status-tone={typeof tone === 'string' ? tone : undefined} data-lines={node.typography?.lines} data-marquee={(!bar && node.overflow === 'marquee') || undefined} {...common} title={bar ? undefined : text}
        {...(morph ? {style:{...(common as {style?:CSSProperties}).style, viewTransitionName:morph, viewTransitionClass:'hw-morph'} as CSSProperties} : {})}>
        {bar ? <span className="hw-bar">{text}</span> : node.overflow === 'marquee' ? <Marquee text={text}/> : text}</span>
      return node.transition==='none' ? <Fragment key={key}>{span({})}</Fragment> : <FadingText key={key} text={text}>{span}</FadingText>
    }
    case 'value': {
      const unit = node.unitStyle === 'compact' && read(node.unit,scope)
      const actual = valueOf(node,scope,context.env)
      const smallUnit = typeof unit === 'string' && unit && typeof actual === 'number' && !(actual===0 && node.words?.zero!==undefined)
      // Doc 37: a number's unit is its own run, so when the row runs short the unit drops out whole and the digits stay.
      const plainUnit = node.unitStyle !== 'compact' && !node.typography?.trim && typeof actual === 'number' && !(actual===0 && node.words?.zero!==undefined)
        ? read(node.unit,scope) : undefined
      // Spaces the unit brings of its own ("3,000" and " K") would show doubled in the run: HTML no longer collapses them.
      const bare = typeof plainUnit === 'string' ? plainUnit.trim() : undefined
      const unitRun = bare ? (bare === '%' || bare === '°' ? '' : ' ') + bare : undefined
      const formatted = formatValue(smallUnit || unitRun ? {...node,unit:undefined} : node,scope,context.env)
      const contentLength = formatted.length+(smallUnit ? unit.length : 0)
      const compact = node.unitStyle==='compact'
      // Numbers and digit strings (clock hours and minutes, HAK-287) roll their changed digits; words, dates and times
      // that are not numbers fade in. A digit string has no direction of its own: it rolls up, the way time moves.
      const rolls = node.transition!=='none' && (typeof actual==='number' || (typeof actual==='string' && /^\d+$/.test(actual)))
      const shown = rolls ? <RollingText text={formatted} numeric={typeof actual==='number' ? actual : undefined}/> : formatted
      const bar = redacts(context.redaction,node,node.value)
      const content = <>
        {compact ? <span className="hw-number">{shown}</span> : shown}
        {smallUnit && <small className="hw-unit" {...typeAttributes(node.unitTypography)}>{unit}</small>}
        {unitRun && <UnitRun text={unitRun}/>}
      </>
      const span = (fade:{className?:string;onAnimationEnd?:()=>void}) => <span className={fade.className ? 'hw-value '+fade.className : 'hw-value'}
        onAnimationEnd={fade.onAnimationEnd} data-unit-style={node.unitStyle} data-scale={node.scale} data-level={node.level}
        data-words={node.format === 'day' || node.format === 'relativeDay' || node.format === 'relativeTime' || undefined}
        data-unit-run={unitRun ? true : undefined}
        data-value-length={compact ? contentLength>=8 ? 'longer' : contentLength>=6 ? 'long' : undefined : undefined}
        {...common}>
        {bar ? <span className="hw-bar">{content}</span> : content}
      </span>
      return node.transition==='none' || rolls ? <Fragment key={key}>{span({})}</Fragment> : <FadingText key={key} text={formatted+(unitRun ?? '')}>{span}</FadingText>
    }
    case 'strip': {
      const color = itemTone(read(node.index,scope),context.env,node.tinted === 'keep')
      return <span key={key} aria-hidden className="hw-strip" style={{backgroundColor:color}}/>
    }
    case 'scene':
      return <SceneRenderer key={key} scene={node} width={context.env.width} height={context.env.height} unit={context.env.zoom/100} path={path}
        paints={context.scenePaints} scope={scope} sweep={context.sweep} className={!readsInputs(context.redaction,node) ? 'hw-scene' : node.size === 'fill' ? 'hw-scene hw-redact-hide' : 'hw-scene hw-redact-block'} decorative={'$control' in scope || (context.hasClockCaption &&
          typeof node.equivalent==='object' && 'ref' in node.equivalent && node.equivalent.ref==='$clock.shortTime')}/>
    case 'chart':
      // The Owner's settings are read by the chart (P-HAK-18); a repeated entry's own history is a resource of its own.
      return <ChartRenderer key={key} chart={node} settings={scope.$settings as Record<string, unknown> | undefined} resources={chartResources(node, context.manifest, scope, context.resources)} redacted={readsInputs(context.redaction,node)} now={context.env.now} env={context.env} paints={context.scenePaints} path={path}
        limits={Object.fromEntries(Object.entries(context.manifest.inputs).flatMap(([alias, input]) => { const history = historyRequestAt(input, context.footprint); return history ? [[alias, history.maxItems]] : [] }))}/>
    case 'dateGrid':
      return <DateGrid key={key} {...{node,scope,path}} env={context.env}
        render={(item,itemScope,itemPath)=>render(item,itemScope,rows(node.source,context),itemPath,itemPath)}/>
    case 'dayColumns':
      return <DayColumns key={key} {...{node,scope,path}} env={context.env}
        render={(item,itemScope,itemPath)=>render(item,itemScope,rows(node.source,context),itemPath,itemPath)}/>
    case 'timeline':
      return <Timeline key={key} {...{node,scope,path}} env={context.env}
        render={(item,itemScope,itemPath)=>render(item,itemScope,rows(node.source,context),itemPath,itemPath)}/>
    case 'columns':
      return <Columns key={key} {...{node,scope,path}} env={context.env}
        render={(item,itemScope,itemPath)=>render(item,itemScope,rows(node.source,context),itemPath,itemPath)}/>
    case 'repeat':
      return <Repeat key={key} {...{node,scope,path}} env={context.env}
        render={(item,itemScope,itemPath)=>render(item,itemScope,entryContext(node.source,itemScope,rows(node.source,context)),itemPath,itemPath)}/>
    case 'span':
      return <Span key={key} node={node} scope={scope} common={common}/>
    case 'fitList': {
      const alias = node.source.ref.split('.')[0]!
      const resource = context.resources[alias]
      // A calendar range answers for its span from today on: counts are exact only when that is covered (doc 25).
      const request = context.manifest.inputs[alias]?.range
      const report = scope[alias] as CalendarRangeReport | undefined
      const today = civilDateOf(context.env.now, context.env.timeZone)
      const window = request ? { start: today, end: spanRange(request.span, today, context.env.firstWeekday).end } : undefined
      // The host clock's week (HAK-302) is always whole: seven days, no resource behind it.
      const exact = !window || (!!report && rangeCoverage(report, window).exact)
      return <FittedList key={key} {...{node,scope,path}} env={context.env} until={window?.end}
        live={!!(context.env.active && context.variant !== 'ambient' && context.onIntent)}
        complete={alias === '$clock' || (resource?.availability === 'ready' && resource.complete && exact)}
        render={(item,itemScope,itemPath)=>render(item,itemScope,entryContext(node.source,itemScope,rows(node.source,context)),itemPath,itemPath)}/>
    }
    case 'range':
      // Glyphs at a groove's ends sit outside its drag area (Media's volume, HAK-312).
      if (node.ends) return <div key={key} className="hw-range-ends" data-path={path+'/ends'}>
        {render({type:'icon',name:node.ends.low,size:16,transition:'none'},scope,context,0,path+'/ends/low')}
        {render({...node,ends:undefined},scope,context,1,path)}
        {render({type:'icon',name:node.ends.high,size:16,transition:'none'},scope,context,2,path+'/ends/high')}
      </div>
      if (node.chip) return <div key={key} className="hw-control-frame">
        {render({...node,chip:undefined},scope,context,0,path)}
        <div className="hw-chip" data-path={path+'/chip'}>{render(node.chip,scope,context,0,path+'/chip')}</div>
      </div>
      // falls through
    case 'stepper': case 'button': case 'toggle': {
      const styled = controlled(node.action.input, context)
      return <Control key={key} node={node} scope={reported(scope,context)} resource={context.resources[node.action.input]} redacted={styled !== context}
        {...(node.type === 'button' && node.color ? {color:context.scenePaints[node.color]} : {})}
        onIntent={context.env.active && context.variant !== 'ambient' ? context.onIntent : undefined}>
        {(state,part) => part && node.type === 'stepper' && node[part]
          ? render(node[part],{...scope,$control:state},styled,0,path+'/'+part)
          : part ? part === 'decrement' ? '−' : '+'
          : node.type === 'range' && typeof state.value === 'boolean' && node.tapStyle
          ? render(node.tapStyle,{...scope,$control:state},styled,0,path+'/tapStyle')
          // A groove shows its level by its fill alone (HAK-312).
          : node.type === 'range' && node.track === 'groove' && !node.style ? null
          : node.style && (node.type !== 'range' || typeof state.value !== 'boolean')
          ? render(node.style,{...scope,$control:state},styled,0,path+'/style')
          : <span className="hw-switch">{typeof state.value === 'boolean'
            ? state.value ? 'On' : 'Off' : String(state.value ?? '—')}</span>}
      </Control>
    }
    case 'choice':
      // Chips (HAK-352) are v2's mode chips: a row of the host's round buttons, one per shown option.
      if (node.appearance === 'chips') return <ChoiceChips key={key} node={node} scope={scope} context={context} path={path}/>
      return <Choice key={key} node={node} scope={reported(scope,context)} path={path} redacted={context.redaction?.inputs.has(node.action.input)}
        context={{resources:context.resources,onIntent:context.env.active && context.variant !== 'ambient' ? context.onIntent : undefined}}/>
    default: return <span key={key} role="status">Unavailable</span>
  }
}

/**
 * A chips choice (HAK-352): one command for the whole row, as the segmented choice has, so the policy decides which chip is
 * lit. With optimistic feedback the tapped chip lights at once and stays lit until the device reports it; a refusal (or
 * no matching report 5 s after the device took it) lights the reported one again. Each chip's tap goes through that
 * command rather than straight to the device.
 */
function ChoiceChips({node,scope,context,path}:{node:Extract<WidgetNode,{type:'choice'}>; scope:Scope; context:Context; path:string}) {
  const onIntent = context.env.active && context.variant !== 'ambient' ? context.onIntent : undefined
  const command = useCommand({resources:context.resources,onIntent},node.action,node.policy,read(node.value,reported(scope,context)),node.value.ref)
  const send = command.send
  const routed = useCallback(async (intent:WidgetIntent) => {
    const option = intent.args[node.arg]
    if (typeof option === 'string') send(intent.args,option)
  },[send,node.arg])
  // v2 lit the unit's mode only while it was on (`selected`); an option just tapped lights whatever the conditions say.
  const current = command.requested !== undefined && command.shown === command.requested ? command.requested
    : node.selected && !conditionMatches(node.selected,scope) ? null : command.shown
  const chips = choiceChips(node,scope,context.redaction?.inputs.has(node.action.input) ? undefined : current)
  return render(chips,scope,{...context,onIntent:onIntent ? routed : undefined},0,path)
}

/**
 * A cell of a repeat over a list input's entries (HAK-482): the input reads as that entry alone, so a control in the cell
 * acts on the entry's resource, with its own grants and state, and its intents name the entry.
 */
function entryContext(source: {ref:string}, scope: Scope, context: Context): Context {
  const alias = entryList(context.manifest.inputs, source.ref)
  const list = alias ? context.resources[alias] : undefined
  const resource = list && entryResource(list, scope.$item)
  if (!alias || !resource) return context
  return {...context, resources:{...context.resources,[alias]:resource},
    onIntent:context.onIntent ? entryIntent(alias,resource.id,context.onIntent) : undefined}
}

/** The scope with the inputs' own reports, for a control to read what the device says (HAK-376). */
const reported = (scope: Scope, context: Context): Scope => context.reports ? {...scope, ...context.reports} : scope

/** Rows of a list whose source is being redacted draw every data field as a bar (doc 30). */
function rows(source: {ref:string}, context: Context): Context {
  const redaction = context.redaction
  return redaction && !redaction.rows && redaction.inputs.has(source.ref.split('.')[0]!) ? {...context, redaction:{...redaction, rows:true}} : context
}

/** A control's style reads its state through `$control`; while the control's input is redacted, so is that state. */
function controlled(input: string, context: Context): Context {
  const redaction = context.redaction
  return redaction?.inputs.has(input) && !redaction.inputs.has('$control')
    ? {...context, redaction:{...redaction, inputs:new Set([...redaction.inputs,'$control'])}} : context
}

/** "Back to Home in 0:42", ticking each second until the cover closes (doc 29). */
function Countdown({endsAt,returnTo,common}:{endsAt:number; returnTo:string; common:Record<string,unknown>}) {
  const [now,setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  },[endsAt])
  return <span className="hw-text hw-countdown" role="timer" {...common}>Back to {returnTo} in {countdownText(endsAt - now)}</span>
}

function Tree({root,scope,context}:{root:WidgetNode;scope:Scope;context:Context}) {
  const index = context.manifest.layouts.indexOf(layoutFor(context.manifest,context.footprint,context.env.orientation,context.env.pageSize)!)
  const variant = context.variant ?? 'interactive'
  const branch = context.manifest.layouts[index]?.[variant] ? variant : 'root'
  return render(root,scope,context,0,'/layouts/'+index+'/'+branch)
}

/** The name the household gave a widget in its label setting, if it did. */
function labelled(settings: unknown) {
  const label = (settings as Record<string, unknown> | undefined)?.label
  return typeof label === 'string' && label.trim() ? label.trim() : undefined
}

type Notice = { id: number; text: string; top: number; left: number; above: boolean; lasts: number }

/**
 * The latest notice for this tile, "why can't I" or "tap again": one at a time, by default gone after 2.4 s. `explain`
 * puts it under the element it is about and returns a way to take that notice down early.
 */
function useNotice(): [Notice | undefined, (text: string, about: HTMLElement, lasts?: number) => () => void] {
  const [notice, setNotice] = useState<Notice>()
  const count = useRef(0)
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(undefined), notice.lasts)
    return () => clearTimeout(timer)
  }, [notice])
  const explain = useCallback((text: string, about: HTMLElement, lasts = 2400) => {
    const box = about.getBoundingClientRect()
    const above = box.bottom + 48 > (globalThis.innerHeight ?? Infinity)
    const id = ++count.current
    setNotice({ id, text, left: box.left + box.width / 2, top: above ? box.top - 8 : box.bottom + 8, above, lasts })
    return () => setNotice(current => current?.id === id ? undefined : current)
  }, [])
  return [notice, explain]
}

/** Portalled so a small tile's clip can't cut it; spoken politely, never focused. */
function TileNotice({ id, text, top, left, above, lasts, theme }: Notice & { theme: string }) {
  const element = useRef<HTMLDivElement>(null)
  // Centred under what it is about, but kept 8 px inside the screen when that sits at an edge.
  useLayoutEffect(() => {
    const notice = element.current
    if (!notice) return
    const half = notice.offsetWidth / 2, edge = globalThis.innerWidth ?? Infinity
    notice.style.left = Math.max(half + 8, Math.min(edge - half - 8, left)) + 'px'
  }, [id, left, text])
  if (typeof document === 'undefined') return null
  return createPortal(<div ref={element} key={id} className="hw-notice" role="status" data-theme={theme} data-above={above || undefined}
    style={{ top, left, animationDuration: lasts + 'ms' }}>{text}</div>, document.body)
}

/**
 * The tile's commands, from its controls and its drawer: the last one that failed, in the host's words, until the tile
 * sends another (v2's state line). The rejection still reaches the control, which drops what it showed.
 */
function useFailureFeedback(onIntent: WidgetProps['onIntent']) {
  const [failure, setFailure] = useState<WidgetCommandFailure>()
  const sink = useRef(onIntent)
  useLayoutEffect(() => { sink.current = onIntent }, [onIntent])
  const send = useCallback(async (intent: WidgetIntent) => {
    setFailure(undefined)
    try { await sink.current!(intent) }
    catch (error) { setFailure(commandFailure(error)); throw error }
  }, [])
  return { failure, send: onIntent ? send : undefined }
}

/** Whether a layout shows `$status.message` itself. */
const showsFailure = (root: WidgetNode) => JSON.stringify(root).includes('"$status.message"')

/** v2's status mark: a triangle for a warning, a crossed circle for a failure, in the corner, the words in its name. */
function FailureMark({ message, tone }: WidgetCommandFailure) {
  const glyph = tone === 'warning' ? iconData('warning') : tone === 'danger' ? iconData('error') : undefined
  return <span className="hw-failure-mark" data-tone={tone} title={message} aria-hidden>
    {glyph && <NamedIconSvg width="calc(12 * var(--u))" height="calc(12 * var(--u))" paths={glyph.regular} />}
  </span>
}

/** The host has verified package digest, registry and validation before admission. */
/**
 * A tile. When its variant changes on an active display, such as a cover going from ambient to interactive, the two
 * layouts cross-fade and pictures shared between them (the same source) morph into place, with the View Transitions
 * API where the browser has it. Reduced motion only cross-fades, with nothing moving or resizing. Low power swaps at once.
 */
export function Widget(props: WidgetProps) {
  const [shown, setShown] = useState(props.variant)
  const id = 'hw' + useId().replace(/[^A-Za-z0-9_-]/g, '')
  const quiet = !props.env?.active || props.env.lowPower
  const morphs = !quiet && !props.env?.reducedMotion
  useEffect(() => {
    if (props.variant === shown) return
    const start = (document as Document & { startViewTransition?: (update: () => void) => unknown }).startViewTransition
    if (quiet || !start) { setShown(props.variant); return }
    if (morphs) uniqueMorphs(id)
    start.call(document, () => { flushSync(() => setShown(props.variant)); if (morphs) uniqueMorphs(id) })
  }, [props.variant])
  return <WidgetBody {...props} variant={props.variant === shown || quiet ? props.variant : shown} morph={morphs ? id : undefined}/>
}

/**
 * A widget outside a display's page, such as a preview or the widget lab: a Full Page widget gets the background it asks
 * for behind it, as the page's host would draw it. A tile is drawn as it is.
 */
export function WidgetPage(props: WidgetProps) {
  const surface = useDisplayStyle()
  if (props.footprint !== 'page') return <Widget {...props} />
  const env = environment('page', props.env)
  const background = widgetBackground({ ...props, env })
  const style = { ...surface, appearance: env.theme, keyColor: env.keyColor, lowPower: env.lowPower }
  return <div style={{ position: 'relative', isolation: 'isolate', overflow: 'hidden', width: env.width, height: env.height }}>
    {background && <StyleContext.Provider value={style}><WidgetBackgroundLayer background={background} /></StyleContext.Provider>}
    <Widget {...props} />
  </div>
}

function WidgetBody(props: WidgetProps & { morph?: string }) {
  const article = useRef<HTMLElement>(null)
  // Elements animating in this tile right now, shared by its motion components for the budget.
  const animating = useRef({count:0})
  // One frame request per tile drives all of its glides.
  const frames = useRef(new FrameClock())
  // The More drawer: open, and whether the long-press that opened it is still down (its release mustn't close it).
  const [drawerOpen,setDrawerOpen] = useState(false)
  const [pressing,setPressing] = useState(false)
  const canOpen = useRef(false)
  const longPress = useLongPress(() => canOpen.current, () => setDrawerOpen(true), setPressing)
  useFitting(article)
  // Settled a frame after the tile draws a layout, so glyphs drawn with it don't fade in (AppearContext).
  const settled = useRef(false)
  useEffect(() => {
    settled.current = false
    const frame = requestAnimationFrame(() => { settled.current = true })
    return () => cancelAnimationFrame(frame)
  }, [props.manifest, props.footprint, props.variant])
  const [notice, explain] = useNotice()
  const [pages] = useState(() => new ListPages())
  const onIntent = useFailureFeedback(props.onIntent)
  // HAK-376: values controls hold under optimistic feedback, laid over the reports the tile reads.
  const [held,setHeld] = useState<Held>(() => new Map())
  const hold = useCallback((owner: object, ref: string, value: unknown) => setHeld(current => nextHeld(current, owner, ref, value)), [])
  // Redraw when a drawing for one of its icons arrives after the bundle (Studio's catalog, or the server).
  useSyncExternalStore(subscribeIcons, iconsVersion, iconsVersion)
  const { manifest, variant, registry = standardRegistry } = props
  // A range or list key (doc 36) draws at its first size; a host passes the placed size.
  const footprint = isFootprintGroup(props.footprint) ? widgetFootprintCorners(props.footprint)[0]! : props.footprint
  const household = environment(footprint,props.env)
  // ADR-040: a widget's own Clock setting overrides the household's Time format for its clock, sun and time values.
  const cycle = widgetHourCycle(manifest, props.settings, household.hourCycle)
  const supplied = cycle === household.hourCycle ? household : Object.freeze({...household,hourCycle:cycle})
  const layout = layoutFor(manifest,footprint,supplied.orientation,supplied.pageSize)
  // Doc 35: a page never draws the tile surface, or any background: the host fills the screen behind it with the page's
  // wallpaper (the default), the plain theme canvas or a shader (page-background.tsx). On the wallpaper it sits like a bare tile: it takes the wallpaper's tone and a legibility halo.
  const wanted = footprint === 'page' ? layout?.background ?? 'page' : undefined
  const pageBackground = typeof wanted === 'object' ? wanted.type : wanted
  // Doc 31 §3: an Owner can turn the surface off. A bare tile's content sits on the page, so it takes the page's tone.
  const bare = pageBackground === 'page' || (!pageBackground && !showsBackground(manifest, props.settings))
  // Doc 30: a bound input with no report yet is loading. After 300 ms the host draws the layout from the widget's
  // preview with input data redacted, keeps it at least 300 ms, then fades the data in; after 10 s the input counts as
  // unavailable. A widget that reads `$status.loading` draws its own loading look instead.
  const waiting = Object.keys(manifest.inputs).filter(alias => props.resources[alias]?.availability === 'loading' && !props.resources[alias]?.report)
  const lastWaiting = useRef<string[]>([])
  if (waiting.length) lastWaiting.current = waiting
  const loading = useLoadingPhase(waiting.length > 0)
  const own = drawsOwnLoading(layout)
  const skeleton = !own && (loading.phase === 'skeleton' || loading.phase === 'waiting')
  let resources = props.resources
  let sample: ReturnType<typeof previewData> | undefined
  if (loading.phase === 'timedOut') resources = Object.fromEntries(Object.entries(resources).map(([alias, resource]) =>
    [alias, waiting.includes(alias) ? { ...resource, availability: 'unavailable' as const } : resource]))
  if (skeleton) {
    const { reports } = sample = previewData(manifest, footprint, registry)
    resources = { ...resources, ...Object.fromEntries(lastWaiting.current.flatMap(alias => {
      const resource = resources[alias]
      return resource ? [[alias, { ...resource, report: reports[alias] ?? null, availability: 'loading' as const, actions: [] }]] : []
    })) }
  }
  // Doc 35 (HAK-382): a shader background is tuned for white text, so the page's content draws in the dark theme on it.
  const onShader = pageBackground === 'shader'
  // HAK-548: words on a photo are white, on the widget's own or over the shade on the page's.
  const showsPhoto = layout?.artwork?.image.ref.startsWith('$photo.') === true
  const onPhoto = showsPhoto && !!(props.photo || (pageBackground === 'page' && props.backgroundPhoto && layout?.artwork?.scrim))
  const placed = onShader || onPhoto ? {...supplied,theme:'dark' as const} : bare && supplied.backdrop ? {...supplied,theme:supplied.backdrop === 'light' ? 'light' as const : 'dark' as const} : supplied
  const shaded = bare && !onPhoto && supplied.backdrop === 'shaded'
  // The key colour follows the theme the tile is drawn in: light themes darken a bright key so it stays readable.
  const toned = Object.freeze({...placed,keyColor:shaded ? paleKey(placed.keyColor) : themedKey(placed.keyColor,placed.theme)})
  // A skeleton is inert, draws every state colour neutral and stands at the preview's moment, so its sample lines up.
  // Clock and sun text would read that moment, so they are bars too.
  const env = sample ? Object.freeze({...toned,skeleton:true,active:false,now:sample.now,timeZone:sample.timeZone,sceneNow:undefined}) : toned
  const redaction = skeleton ? { inputs: new Set([...lastWaiting.current, '$clock', '$sun']), rows: false } : undefined
  // Doc 31 §2: a declared capsule takes the continuous outline (ADR-032), clipped to a path fitted to its size. A bare
  // tile draws no surface, so it needs no clip; a 1x1 stays a CSS circle (the hook leaves squares alone).
  const continuous = layout?.shape === 'capsule' && !bare
  const fitCapsule = useContinuousCapsule(continuous, 'hw')
  const attach = useCallback((element: HTMLElement | null) => {
    article.current = element
    const release = fitCapsule(element)
    return () => { article.current = null; release?.() }
  }, [fitCapsule])
  // Doc 31 §2b: concentric corners and tile clips follow the tile's corner, scaled like every radius.
  const squircle = typeof CSS !== 'undefined' && CSS.supports?.('corner-shape', 'squircle') === true
  useConcentric(article, { unit: env.zoom / 100 * (env.cornerScale ?? 1) * (squircle ? 1.75 : 1), squircle, capsule: layout?.shape === 'capsule', bare })
  const sampled = useArtworkColor(artworkUrl(layout, resources, props.resolveAsset))
  // HAK-342: the tile's marquee lines pause and start together.
  const [marquees] = useState(() => new MarqueeGroup())
  if (!layout) return <CannotShowTile env={env} title={labelled(props.settings) ?? manifest.title} footprint={footprint}>Can’t be shown at this size</CannotShowTile>
  const needsSceneClock=sceneClockDemand(manifest,footprint,variant ?? 'interactive',env.orientation,env.pageSize)!==undefined
  const clock=needsSceneClock ? deriveSceneClock(env.sceneNow ?? env.now,env.timeZone,env.locale,env.hourCycle,env.firstWeekday) : undefined
  const hasClockCaption=sceneClockCaption(manifest,footprint,variant ?? 'interactive',env.orientation,env.pageSize)
  // Sweeps run only on a live host clock: pinned previews and baselines stay deterministic and draw hands statically.
  const quiet=!!(env.lowPower||env.reducedMotion)
  const sweep={quiet,angles:needsSceneClock&&env.sceneNow!==undefined&&!quiet ? deriveSweepAngles(Date.now(),env.timeZone) : undefined}
  const scenePaints=scenePaletteColors(manifest.palette,env.theme,env.tinted,env.keyColor)
  // `$env.dark` is derived from the theme, so conditions and scenes can bind it as a boolean.
  let scope: Scope = { $env: {...env, dark: env.theme === 'dark'}, $clock:clock, $settings: Object.fromEntries(Object.entries(manifest.settings)
    .map(([name,setting]) => [name,props.settings?.[name] ?? setting.default])) }
  // Doc 29: next sunrise and sunset, read like any other host scope. Without a household location both are absent.
  // HAK-302: today's sunrise and sunset as hours, daylight and the wait for the next one are derived from host time.
  scope.$sun = deriveSun(env.sun,env.sceneNow ?? env.now,env.timeZone,env.locale,env.hourCycle)
  if (props.cover) scope.$event = props.cover.event
  for (const [alias,input] of Object.entries(manifest.inputs)) {
    const resource = resources[alias]
    if (resource && (resource.capability !== input.capability || !Object.hasOwn(registry,input.capability))) {
      return <CannotShowTile env={env} title={labelled(scope.$settings) ?? manifest.title} footprint={footprint} />
    }
    scope[alias] = resource?.availability === 'unavailable' ? undefined : resource?.report
    // History inputs also offer their latest, low, high and known total to text, from the checked report.
    // A list of histories (HAK-481) checks each entry's: an entry whose report fails reads as unavailable.
    const history = (report: unknown) => {
      const checked = checkHistory(report as never)
      return checked.report ? {...checked.report, summary: historyDerived(checked.report, env.now)} : undefined
    }
    if (scope[alias] && Object.hasOwn(historyCapabilityKind,input.capability)) {
      const report = scope[alias] as Record<string, unknown>
      scope[alias] = isListInput(input) ? {...report, entries: Array.isArray(report.entries) ? report.entries.map((item: Record<string, unknown>) => {
        const { entry, ...own } = item
        const checked = Object.keys(own).length ? history(own) : undefined
        return checked ? {...checked, entry} : {entry: {...entry as object, availability: 'unavailable'}}
      }) : []} : history(report)
    }
    // Calendar ranges are checked and normalised once; a report that needs guessing reads as unavailable.
    if (scope[alias] && input.capability === calendarRangeCapability) scope[alias] = checkCalendarRange(scope[alias] as never).report
  }
  // Doc 27: the widget owns how its content and states look. The host's only mark is one shared fade when a required
  // input is stale or unavailable, and screen readers hear why. `$status` lets a widget say more if it wants to.
  const status = tileStatus(manifest, resources, env.now)
  scope.$status = onIntent.failure ? {...status, ...onIntent.failure} : status
  scope.$surface = { bare }
  scope.$background = { tone: env.theme, photo: props.backgroundPhoto ? photoFields(props.backgroundPhoto, env.locale) : null }
  scope.$photo = props.photo ? { image: props.photo.src, ...photoFields(props.photo, env.locale) } : null
  // Controls and the drawer read the reports as the device gave them; everything else reads held values over them.
  const aliases = Object.keys(manifest.inputs)
  const reports: Scope = Object.fromEntries(aliases.map(alias => [alias, scope[alias]]))
  const raw = scope
  scope = skeleton ? scope : overlayHeld(scope, held, aliases)
  const faded = status.stale || status.unavailable
  const spoken = [skeleton ? 'Loading' : faded ? (status.unavailable ? 'Unavailable' : 'Stale') + (status.asOf ? ', updated ' + clockText(Date.parse(status.asOf), env) : '') : undefined,
    onIntent.failure?.message].filter(Boolean).join(', ') || undefined
  // The drawer reads the same scope as the tile. It opens only on an active, interactive display (never in Studio's canvas).
  const sections = manifest.drawer ? visibleDrawer(manifest.drawer, scope, resources) : []
  const titles = drawerTitle(manifest, scope, resources)
  // The tile is named as the household named it (its label setting), else by its device, else by the widget, as in v2.
  const name = labelled(scope.$settings) ?? drawerTitle({...manifest, drawer:undefined}, scope, resources).title
  canOpen.current = sections.length > 0 && !!env.active && variant !== 'ambient'
  const drawer = sections.length ? { title:titles.title, ...(canOpen.current ? { open:() => setDrawerOpen(true) } : {}) } : undefined
  const accent = manifest.palette?.accent
  // P-HAK-18: the Owner's colour for this widget, a categorical colour, paints its accent; `key` keeps the household's.
  const colorSetting = Object.entries(manifest.settings).find(([, setting]) => setting.kind === 'color')
  const chosenColor = colorSetting ? (scope.$settings as Record<string, unknown> | undefined)?.[colorSetting[0]] : undefined
  const ownColor = typeof chosenColor === 'string' && chosenColor !== 'key' ? chosenColor : undefined
  const style = {
    '--hw-corner-scale': env.cornerScale ?? 1,
    // A number is an explicit inset; a name (or nothing, meaning regular) comes from the stylesheet with the capsule allowance.
    '--hw-inset':typeof layout.padding==='number' ? 'calc('+layout.padding+' * var(--hw-unit))'
      : typeof layout.padding==='object' ? 'calc('+layout.padding.start+' * var(--hw-unit))' : undefined,
    ...(typeof layout.padding==='object' ? { '--hw-inset-block':'calc('+layout.padding.vertical+' * var(--hw-unit))',
      '--hw-inset-end':'calc('+layout.padding.end+' * var(--hw-unit))' } : {}),
    width: env.width, height: env.height, '--hw-unit': env.zoom / 100 + 'px',
    '--hw-color': skeleton ? 'var(--hw-skeleton)' : env.tinted && accent?.tinted === 'key' ? env.keyColor
      : ownColor ? itemTone(ownColor,env) : accent?.[env.theme] ?? env.keyColor,
    '--hw-digits': Math.max(10, Math.min(24*env.zoom/100,env.width/5.1)) + 'px',
  } as CSSProperties
  const root = layout[variant ?? 'interactive'] ?? layout.root
  const level = motionLevel(env)
  // A tile that takes no input (a catalog preview, an ambient face, an editor canvas, a skeleton) draws its controls live.
  const inert = !(env.active && variant !== 'ambient' && props.onIntent)
  // v2's lit tile (HAK-291): the widget says when; the host paints it, in the light's warmth when it gives a tint.
  // A partly-on group is half lit even though it reports on.
  // v2's attention tone (HAK-310): amber while the widget's conditions hold, such as a garage door left open.
  const attention = !!layout.attention && !faded && !skeleton && conditionMatches(layout.attention,scope)
  const lights = !layout.lit || faded || skeleton ? undefined : layout.lit.mixed && conditionMatches(layout.lit.mixed,scope) ? 'mixed' : conditionMatches(layout.lit.when,scope) ? 'on' : undefined
  // A slider's level is what lights, on a deep shade of the same colour (HAK-832).
  // The level keeps the light's warmth while the tile is faded.
  const raised = root.type === 'range' && raisesLevel(root,scope,resources[root.action.input])
  const lit = lights === 'on' && raised ? 'level' : lights
  const tint = (lit || raised) && layout.lit?.tint ? read(layout.lit.tint,scope) : undefined
  if (typeof tint === 'number') (style as Record<string,string>)['--hw-lit-key'] = warmthColor(tint)
  const art = artworkSurface(layout.artwork, scope, sampled, showsPhoto ? String : props.resolveAsset, pageBackground === 'page')
  // HAK-566: a tap anywhere on the photo shows the next one, unless it lands on a control.
  const nextPhoto = layout.artwork?.tap && showsPhoto && art?.image && env.active && variant !== 'ambient' ? props.nextPhoto : undefined
  // v2's artwork surface (HAK-312): the brand paint in the artwork's colour, or the artwork itself under the edge scrim.
  if (art?.brand) (style as Record<string,string>)['--hw-brand'] = art.brand
  // v2's condition tint (HAK-313): the host's colour for the value, such as the weather now, else the map's slate.
  const tinted = layout.tint ? clampBackground(mappedTint(layout.tint.map, read(layout.tint.value, scope))) : undefined
  if (tinted && !art) (style as Record<string,string>)['--hw-brand'] = tinted
  const paint = tilePaint({ artwork:art, conditionTint:tinted, surface:layout.surface, tinted:env.tinted })
  return <HoldContext.Provider value={hold}><NoticeContext.Provider value={explain}><PagesContext.Provider value={pages}>
  {/* The clip would cut the tile's shadow and focus ring, so this pill under the tile draws them (ADR-032). */}
  {continuous && <span className="hw-capsule-shadow" aria-hidden="true" data-theme={env.theme} data-surface={env.surface ?? 'solid'}
    data-quiet={env.lowPower || env.reducedMotion} style={{'--hw-color':style['--hw-color' as never]} as CSSProperties} />}
  <article ref={attach} className="hw" data-path={'/layouts/'+manifest.layouts.indexOf(layout)+'/'+(layout[variant ?? 'interactive'] ? variant ?? 'interactive' : 'root')} dir={env.direction} lang={env.locale} aria-label={name}
    data-paint={bare && !art?.image && !art?.scrim ? layout.surface : paint} data-page-background={pageBackground} data-lights={!!layout.lit || undefined} data-lit={lit} data-tone={attention ? 'attention' : undefined} data-surface={env.surface ?? 'solid'} data-shape={layout.shape ?? 'standard'} data-bare={bare || undefined} data-shaded={shaded || undefined}
    style={style} data-theme={env.theme} data-font={env.font} data-tinted={env.tinted} data-footprint={footprint}
    {...longPress}
    data-quiet={env.lowPower || env.reducedMotion} data-motion={level} data-faded={faded}
    data-inert={inert || undefined} data-shake={notice && level === 'full' ? notice.id % 2 : undefined}
    data-tap={nextPhoto ? true : undefined}
    onClick={inert && !nextPhoto ? undefined : (event: ReactMouseEvent<HTMLElement>) => {
      const control = (event.target as Element).closest?.('button, a, input, [role], .hw-control')
      if (nextPhoto && (!control || !article.current?.contains(control) || control.classList.contains('hw-next-photo'))) { nextPhoto(); return }
      if (inert) return
      // A dimmed control says why it can't act when tapped (Jimmy's option B). It never fires the action.
      const blocked = (event.target as Element).closest?.('[data-blocked]')
      if (!blocked || !article.current?.contains(blocked)) return
      const input = blocked.getAttribute('data-input') ?? ''
      const text = blockedReason(resources[input], blocked.getAttribute('data-action') ?? undefined)
      if (text) explain(text, article.current)
    }}
    data-skeleton={skeleton ? loading.phase : undefined} data-reveal={loading.phase === 'ready' && loading.reveal && !own ? true : undefined} data-inset={typeof layout.padding==='string' ? layout.padding : typeof layout.padding==='object' ? 'split' : layout.padding!==undefined ? undefined : 'regular'}>
    <MotionProvider value={{level,active:animating.current,clock:frames.current}}><AppearContext.Provider value={settled}><MarqueeProvider group={marquees}>
    {/* The next song's artwork fades in over the last, as an image node's picture does (HAK-256). */}
    {/* A photo crosses over more slowly, as a Photos background does. On a page the host draws it, and only its shade is here. */}
    {art && (art.scrim || art.image) && (showsPhoto || !bare) && <div className="hw-artwork" aria-hidden="true" data-scrim={art.scrim}>
      {!art.image || (showsPhoto && pageBackground) ? null : showsPhoto ? <PhotoLayers photo={props.photo!} cut={!!(env.lowPower || env.reducedMotion)} /> : <ImageOrFallback src={art.image} alt="" fallback={null}/>}
    </div>}
    {nextPhoto && <button type="button" className="hw-next-photo" aria-label="Next photo" />}
    {layout.backdrop && !bare && <div className="hw-backdrop" aria-hidden="true" data-path={'/layouts/'+manifest.layouts.indexOf(layout)+'/backdrop'}>
      <Boundary key={'backdrop:'+[manifest.key,manifest.release,footprint].join(':')} fallback={<span data-render-failed="true" hidden/>}>
        <Tree root={layout.backdrop} scope={scope} context={{...props,onIntent:onIntent.send,resources,env,hasClockCaption,scenePaints,sweep,drawer,redaction,reports,morph:undefined}} />
      </Boundary>
    </div>}
    <Boundary key={[manifest.key,manifest.release,footprint,variant].join(':')} fallback={<CannotShow title={name} footprint={footprint} renderFailed/>}>
      <Tree root={root} scope={scope} context={{...props,onIntent:onIntent.send,resources,env,hasClockCaption,scenePaints,sweep,drawer,redaction,reports}} />
    </Boundary>
    {/* A layout with no state line for it marks the failure in the corner instead, as v2's status mark. */}
    {onIntent.failure && !showsFailure(root) && <FailureMark {...onIntent.failure} />}
    </MarqueeProvider></AppearContext.Provider></MotionProvider>
    {spoken && <span className="hw-tile-status" role="status">{spoken}</span>}
  </article>
    {notice && <TileNotice {...notice} theme={env.theme} />}
    {/* A sibling, not a child: events inside the portalled drawer must not reach the tile's long-press. */}
    {manifest.drawer && <MoreDrawer title={titles.title} subtitle={titles.subtitle} sections={sections}
      context={{scope:raw,resources,env,onIntent:env.active && variant!=='ambient' ? onIntent.send : undefined}}
      open={drawerOpen && canOpen.current} onOpenChange={setDrawerOpen} dismissible={!pressing}/>}
  </PagesContext.Provider></NoticeContext.Provider></HoldContext.Provider>
}
export type { WidgetPhoto, WidgetPhotoDetails } from './photo.ts'
export { samplePhoto } from './photo.ts'
export { collapsedContent, inspectLayout } from './layout.ts'
export { toneDark, toneLight } from './tones.ts'
export { SceneRenderer, deriveSceneClock, deriveSweepAngles, sweepPeriods, type SceneRendererProps, type SweepAngles } from './scene-renderer.tsx'
export { widgetBackground, type WidgetBackground } from './page-background.tsx'
export { CannotShowTile } from './cannot-show.tsx'
export { HoldScrolling, StillWidgets } from './still.tsx'
export { WidgetResize, resizeTransition, type WidgetResizeProps } from './resize.tsx'
export { WidgetPreview, previewResources, type WidgetPreviewProps } from './preview.tsx'
