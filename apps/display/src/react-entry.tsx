import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore, type PointerEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { DisplayBackground, DisplayGrid, DisplaySurface, HakuIcon, referenceCellPitch, renditionWidth, WidgetV2, type WidgetIntent } from '@haku/renderer-react'
import { displayV1 } from '@haku/browser/v1'
import { generateGrid, pageProfile, type GridProfile, type V1AppearanceSchedule, type V1Calibration, type V1DisplaySettings } from '@haku/contracts'
import '@haku/renderer-react/style.css'
import { displayStyle, isNight, pageBackground, screenBrightness } from './appearance.ts'
import { createV1DisplayController } from './v1-controller.ts'
import { createV1SettingsStore } from './v1-settings.ts'
import { clearV1Display } from './v1Cache.ts'
import { snapshotCapabilities } from './v1View.ts'
import { ScreenSaver, useScreenSaver } from './screen-saver.tsx'
// The settings page and its coss controls load when first opened; the service worker keeps the chunk for offline use.
const SettingsPage = lazy(() => import('./settings-page.tsx').then(module => ({ default: module.SettingsPage })))
import './react-runtime.css'

const displayId = location.pathname.split('/').filter(Boolean).at(-1) ?? ''

function ReactDisplay() {
  const [store] = useState(() => createV1SettingsStore(displayId))
  const [controller] = useState(() => createV1DisplayController(displayId, { onSettings: versions => void store.changed(versions) }))
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
  // Settings live on the server (ADR-030); the display shows its saved copy until it reads them again.
  const { settings, runtime, saving, error: settingsError } = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const save = (change: Partial<V1DisplaySettings>) => void store.save(change)
  const night = useNight(runtime?.schedule, settings.appearance)
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const [bounds, setBounds] = useState({ width: window.innerWidth, height: window.innerHeight })
  const [banners, setBanners] = useState(false)
  const [controls, setControls] = useState(false)
  // Settings is the last page (ADR-029), shown by the display itself rather than navigated on the server.
  const [onSettings, setOnSettings] = useState(false)
  const swipe = useRef<{ x: number; y: number; id: number; horizontal?: boolean } | null>(null)
  // Set when a pointer moved far enough to be a drag, so the click that ends it doesn't press what it ends on.
  const dragged = useRef(false)
  const [drag, setDrag] = useState(0)
  const [settling, setSettling] = useState(false)
  const peek = useRef<1 | -1>(1)
  // A page change slides the outgoing page off as the next one comes in (ADR-029), for swipes, edge buttons and keys.
  const [slide, setSlide] = useState<Slide | null>(null)
  const controlTimer = useRef<number | undefined>(undefined)
  const preference = settings.orientation
  const idleSeconds = settings.idleReturnSeconds
  const [calibrating, setCalibrating] = useState(false)
  useEffect(() => {
    function resize() { setBounds({ width: window.innerWidth, height: window.innerHeight }) }
    window.addEventListener('resize', resize)
    void controller.start()
    void store.refresh()
    // The schedule covers a week of sunrises and sunsets; read it again before it runs out.
    const schedule = window.setInterval(() => void store.refreshSchedule(), 3600_000)
    return () => {
      controller.stop()
      store.stop()
      window.clearInterval(schedule)
      window.removeEventListener('resize', resize)
      window.clearTimeout(controlTimer.current)
    }
  }, [controller])

  const config = state.snapshot?.configuration
  const page = config?.pages.find(item => item.id === state.pageId)
  const order = config?.pageOrder ?? []
  const index = order.indexOf(page?.id ?? '')
  // Positions run over the published pages, then Settings.
  const position = onSettings ? order.length : Math.max(0, index)
  const wanted = preference === 'auto' ? bounds.height > bounds.width ? 'portrait' : 'landscape' : preference
  const orientation = config?.profiles[wanted] && page?.layouts[wanted] ? wanted : (config?.defaultOrientation ?? 'landscape')
  const profile = config?.profiles[orientation]
  const layout = page?.layouts[orientation]
  const live = Boolean(page && profile && layout)

  // Every page's background image is fetched and decoded up front, so a page change shows its image at once.
  const preloaded = useRef(new Map<string, HTMLImageElement>())
  const longSide = profile ? Math.max(profile.widthCssPx, profile.heightCssPx) : 0
  useEffect(() => {
    if (!config || !longSide) return
    const width = renditionWidth(longSide, window.devicePixelRatio || 1, settings.lowPower)
    const wanted = new Map<string, HTMLImageElement>()
    for (const item of config.pages) {
      const background = pageBackground(settings, item)
      if (background?.type !== 'image') continue
      const src = displayV1.imageUrl(background.imageId, width)
      const image = preloaded.current.get(src) ?? Object.assign(new Image(), { decoding: 'async', src })
      if (!preloaded.current.has(src)) void image.decode().catch(() => undefined)
      wanted.set(src, image)
    }
    preloaded.current = wanted
  }, [config, longSide, settings.lowPower, settings.background])

  /** Edge controls show for 3 seconds after a tap at an edge, or while they have focus (ADR-029). */
  function showControls() {
    setControls(true)
    window.clearTimeout(controlTimer.current)
    controlTimer.current = window.setTimeout(() => setControls(false), 3000)
  }
  function goTo(target: number, offset = 0) {
    const from: SlideView | undefined = onSettings ? settingsView : page?.id
    if (target === order.length) setOnSettings(true)
    else {
      const next = order[target]
      if (!next) return
      setOnSettings(false)
      if (next !== page?.id) controller.navigate(next)
    }
    if (from === undefined || target === position || reducedMotion) return
    // The track starts where the finger left it, then on the next frame moves one screen over.
    setSlide({ from, step: target > position ? 1 : -1, offset, moving: false, key: Date.now() })
    requestAnimationFrame(() => requestAnimationFrame(() => setSlide(current => current && { ...current, moving: true })))
  }
  function move(step: number, offset = 0) {
    const target = position + step
    if (target < 0 || target > order.length) return false
    goTo(target, offset)
    return true
  }
  function goHome() {
    setOnSettings(false)
    controller.navigate(config?.homePageId ?? undefined)
  }
  useEffect(() => {
    function keyboard(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || document.querySelector('dialog[open]')) return
      const target = event.target as HTMLElement
      if (target.closest('button,input,select,a')) return
      if (event.key === 'ArrowLeft') move(-1)
      else if (event.key === 'ArrowRight') move(1)
      else if (event.key === 'Home') goHome()
      else if (event.key.toLowerCase() === 's') setOnSettings(true)
      else return
      showControls()
      event.preventDefault()
    }
    window.addEventListener('keydown', keyboard)
    return () => window.removeEventListener('keydown', keyboard)
  })

  // Swipes and mouse drags slide the page and snap (ADR-029). A drag may start on a widget button; it then pages instead
  // of pressing it. Sliders, fields and the toolbar keep their own pointer events, so dragging a slider never pages.
  const edge = 32
  function startSwipe(event: PointerEvent<HTMLElement>) {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    if ((event.target as HTMLElement).closest('select, input, textarea, dialog, .react-display-toolbar')) return
    dragged.current = false
    swipe.current = { x: event.clientX, y: event.clientY, id: event.pointerId }
  }
  function moveSwipe(event: PointerEvent<HTMLElement>) {
    if (event.pointerType === 'mouse' && !swipe.current && event.clientY > bounds.height - 72) showControls()
    const first = swipe.current
    if (!first || first.id !== event.pointerId || !live) return
    const x = event.clientX - first.x
    const y = event.clientY - first.y
    if (first.horizontal === undefined && Math.hypot(x, y) > 10) {
      first.horizontal = Math.abs(x) > Math.abs(y) * 1.2
      dragged.current = true
      // Keep following a mouse that leaves the window mid-drag.
      if (first.horizontal) event.currentTarget.setPointerCapture?.(event.pointerId)
    }
    if (!first.horizontal) return
    // Past the first page or Settings the page resists.
    const blocked = (x > 0 && position === 0) || (x < 0 && position === order.length)
    setDrag(blocked ? x * 0.25 : x)
  }
  function finishSwipe(event: PointerEvent<HTMLElement>) {
    const first = swipe.current
    swipe.current = null
    if (!first || first.id !== event.pointerId) return
    // The click that follows this release is swallowed below; later clicks, such as from a key, are not.
    window.setTimeout(() => { dragged.current = false })
    const x = event.clientX - first.x
    const y = event.clientY - first.y
    if (first.horizontal && Math.abs(x) >= Math.min(120, bounds.width * 0.18)) {
      const step = x < 0 ? 1 : -1
      // The dragged page carries on off screen as the next one follows it in.
      if (move(step, x)) {
        setSettling(false)
        setDrag(0)
        return
      }
    }
    setSettling(true)
    setDrag(0)
    if (Math.hypot(x, y) < 10) {
      const atEdge = event.clientX < edge || event.clientX > bounds.width - edge || event.clientY > bounds.height - edge
      if (atEdge) showControls()
    }
  }
  useEffect(() => {
    if (state.mode !== 'retired') return
    store.clear()
    // Retiring clears the background images saved for offline use, with the pages.
    if ('caches' in window) void caches.delete('haku-display-images').catch(() => undefined)
  }, [state.mode, store])
  // Studio offers this screen's size as a preset when it lays out pages (ADR-028).
  useEffect(() => {
    if (state.mode === 'live' || state.mode === 'waiting') store.reportViewport(bounds.width, bounds.height)
  }, [state.mode, bounds.width, bounds.height, store])

  async function unpair() {
    await displayV1.unpair()
    store.clear()
    await clearV1Display().catch(() => undefined)
    if ('caches' in window) await caches.delete('haku-display-images').catch(() => undefined)
    location.reload()
  }

  // Full-screen states (Haku Flows R6, R7, R16, R17, R19, F8–F10): eyebrow, title, one sentence, and a quiet footnote.
  const address = `${location.host}${location.pathname}`
  const message = state.firstLoad ? {
    title: state.displayName ?? 'Haku display', body: 'Getting pages ready for the first time.', note: 'Saving pages for offline use', progress: true,
  } : {
    starting: { title: 'Connecting to Haku', body: 'Checking this browser’s pairing.', note: address },
    pairing: { title: 'Pair this display', body: 'Open a pairing link from Studio on this browser.', note: address },
    waiting: { title: 'Waiting for a publication', body: 'Publish a Grid page in Studio to show it here.', note: state.displayName ?? address },
    live: { title: 'Haku display', body: '', note: address },
    offline: { title: 'Haku is offline', body: 'This browser has no saved pages yet. Connect to Haku to load this display.', note: address },
    update: { title: 'Update this display', body: 'Haku was updated and needs a newer display version. Reload to update. Your pages stay as they are.', note: state.status },
    retired: { title: 'This display was retired',
      body: `The Owner retired ${state.displayName ?? 'this display'} in Studio, and its saved pages were cleared from this browser.`,
      note: 'Ask the Owner for a new pairing link' },
  }[state.mode]
  // Idle return, Smart rotate and the screen saver never land on Settings; idle return leaves it for Home.
  const idle = useIdleReturn({
    seconds: idleSeconds,
    active: idleSeconds > 0 && state.mode === 'live' && !state.ruleActive
      && Boolean(onSettings || (page && config?.homePageId && page.id !== config.homePageId)),
    onReturn: goHome,
  })
  const [saverOn, wake] = useScreenSaver(Boolean(settings.screenSaver.enabled && runtime?.screenSaver && live && !calibrating), settings.screenSaver.idleMinutes)
  useEffect(() => { if (saverOn) setOnSettings(false) }, [saverOn])
  useEffect(() => { if (state.ruleActive) setOnSettings(false) }, [state.ruleActive, state.pageId])
  const mismatch = useMismatch(profile, bounds)
  const rotationShown = useRotationLabel(state.ruleActive, state.pageId, state.rotationSignal)
  const notice = idle !== undefined ? `Returning to Home 0:${String(idle).padStart(2, '0')}`
    : state.ruleActive && rotationShown && !onSettings ? rotationLabel(state.rotationSignal)
    : (page && !state.ready) || banners ? state.status
    : mismatch && profile && !onSettings ? `Screen size changed ${bounds.width} × ${bounds.height} vs ${profile.widthCssPx} × ${profile.heightCssPx}` : ''
  const frames = new Map(state.snapshot?.widgets.map(widget => [widget.instanceId, widget]))
  const versions = new Map(state.snapshot?.definitions.map(version => [version.definitionId, version.package] as const))
  const capabilities = snapshotCapabilities(state.snapshot)
  // Page overrides apply to the page on screen; light and dark stay per display (ADR-027). Behind the screen saver
  // shaders hold still.
  // Night dimming lowers brightness and shows widgets' Ambient variants (ADR-030), and lit tiles take their night tint
  // with no glows (ADR-032).
  const { brightness, dimmed } = screenBrightness(settings, night)
  const style = { ...displayStyle(settings, night, onSettings ? undefined : page, reducedMotion || saverOn), cellPitch: referenceCellPitch, night: dimmed }
  // The settings page's coss controls and their portals take the display's appearance and key colour from <html>.
  useEffect(() => {
    document.documentElement.dataset.hdUi = style.appearance
    document.documentElement.style.setProperty('--hd-ui-key', style.keyColor)
  }, [style.appearance, style.keyColor])
  const current: SlideView = onSettings ? settingsView : page?.id ?? ''
  // While a drag pulls the page aside, the page it would go to follows it in from that side, and stays while the
  // page snaps back.
  if (drag !== 0) peek.current = drag < 0 ? 1 : -1
  const peekAt = position + peek.current
  const neighbour: SlideView | undefined = (drag !== 0 || settling) && !slide && peekAt >= 0 && peekAt <= order.length
    ? peekAt === order.length ? settingsView : order[peekAt] : undefined
  // Pages on the display default background share one layer behind the pager, so it stays put while their content
  // slides; a page with its own background carries it along.
  const fixedBackground = Boolean(settings.background && profile)
  /** The settings page, or a published page laid out for this orientation. */
  function viewContent(view: SlideView) {
    if (view === settingsView) return <Suspense fallback={<section className="react-display-settings-page" aria-label="Display settings" />}><SettingsPage settings={settings} runtime={runtime} save={save} saving={saving} error={settingsError}
          displayName={state.displayName ?? 'Haku display'}
          details={[state.snapshot && `Revision ${state.snapshot.revisionId.slice(0, 7)}`, state.cacheAvailable ? 'offline cache on' : 'offline cache unavailable'].filter(Boolean).join(' · ')}
          bounds={bounds} profile={profile} orientations={Boolean(config?.profiles.landscape && config.profiles.portrait)}
          banners={banners} onBanners={setBanners} onCalibrate={() => setCalibrating(true)} onUnpair={unpair} /></Suspense>
    const shown = config?.pages.find(item => item.id === view)
    const shownLayout = shown?.layouts[orientation]
    if (!shown || !shownLayout) return null
    const content = <Viewport profile={profile!} bounds={bounds} mismatch={mismatch}>
          <DisplayGrid page={shown} layout={shownLayout} profile={pageProfile(config!, shown, orientation) ?? profile!} background={fixedBackground && !shown.background ? null : pageBackground(settings, shown)}
            transparent={fixedBackground && !shown.background} imageUrl={displayV1.imageUrl} renderWidget={(widget, rows, cols) => {
            const live = frames.get(widget.id)
            const data = live && !state.ready ? {
              ...live, availableActions: [],
              inputs: Object.fromEntries(Object.entries(live.inputs).map(([key, input]) =>
                [key, input.availability === 'ready' ? { ...input, availability: 'stale' as const } : input])),
            } : live
            const manifest = versions.get(widget.definitionId)
            // Commands go through the server, which checks each action and its arguments against the capability.
            const onIntent = state.ready ? (intent: WidgetIntent) => { void controller.command(intent) } : undefined
            if (manifest) {
              return <WidgetV2 widget={widget} manifest={manifest} cols={cols} rows={rows} state={data} capabilities={capabilities} variant={dimmed ? 'ambient' : undefined}
                feedback={state.feedback.get(widget.id)} onIntent={onIntent} />
            }
            const title = widget.settings.label
            return <article className="react-display-placeholder">{typeof title === 'string' && title ? title : 'Widget'}<small>Preview unavailable</small></article>
          }} />
        </Viewport>
    // A page leaving or arriving keeps its own surface and colour overrides.
    return shown.id === page?.id ? content
      : <DisplaySurface style={{ ...displayStyle(settings, night, shown, true), cellPitch: referenceCellPitch }}>{content}</DisplaySurface>
  }
  return <DisplaySurface style={style}>
    <main className="react-display" data-dimmed={dimmed || undefined} style={brightness < 100 ? { filter: `brightness(${brightness / 100})` } : undefined}
      onPointerDown={startSwipe} onPointerMove={moveSwipe} onPointerUp={finishSwipe}
      onPointerCancel={() => { swipe.current = null; dragged.current = false; setSettling(true); setDrag(0) }}
      onClickCapture={event => { if (dragged.current) { event.stopPropagation(); event.preventDefault() } }}
      onDragStart={event => event.preventDefault()}>
      {live && fixedBackground && <div className="react-display-fixed-background" aria-hidden>
        <Viewport profile={profile!} bounds={bounds} mismatch={false}>
          <div style={{ position: 'relative', width: profile!.widthCssPx, height: profile!.heightCssPx }}>
            <DisplayBackground background={settings.background} sizeCssPx={longSide} imageUrl={displayV1.imageUrl} />
          </div>
        </Viewport>
      </div>}
      {live ? <div className="react-display-pager" data-settling={settling || undefined} style={drag ? { transform: `translateX(${drag}px)` } : undefined}
        onTransitionEnd={() => setSettling(false)}>
        {slide ? <div key={slide.key} className="react-display-slide" data-moving={slide.moving || undefined}
          style={{ transform: slide.moving ? `translateX(${-slide.step * 100}%)` : `translateX(${slide.offset}px)` }}
          onTransitionEnd={event => { if (event.target === event.currentTarget) setSlide(null) }}>
          <div className="react-display-slide-pane" aria-hidden inert>{viewContent(slide.from)}</div>
          <div className="react-display-slide-pane" style={{ left: `${slide.step * 100}%` }}>{viewContent(current)}</div>
        </div> : <>{viewContent(current)}{neighbour && <div className="react-display-slide-pane" style={{ left: `${peek.current * 100}%` }} aria-hidden inert>{viewContent(neighbour)}</div>}</>}
      </div> : <section className="react-display-message" data-mode={state.firstLoad ? 'first-load' : state.mode}>
        <p className="react-display-eyebrow">Haku display</p>
        <h1>{message.title}</h1>
        {message.body && <p>{message.body}</p>}
        {state.pairError && <p role="alert">{state.pairError}</p>}
        {state.mode === 'pairing' && state.token && <button type="button" disabled={state.pairing}
          onClick={() => void controller.redeem().then(paired => { if (paired) setCalibrating(true) })}>{state.pairing ? 'Pairing…' : 'Confirm pairing'}</button>}
        {state.mode === 'offline' && <button type="button" onClick={() => void controller.connect()}>Retry connection</button>}
        {state.mode === 'update' && <button type="button" onClick={() => location.reload()}>Reload</button>}
        {'progress' in message && <div className="react-display-progress" role="progressbar" aria-label="Saving pages for offline use" />}
        {message.note && <p className="react-display-note">{message.note}</p>}
      </section>}
      {notice && <div className="react-display-status" role="status" key={state.ruleActive && rotationShown ? `rotation-${state.pageId}` : 'status'} data-kind={idle !== undefined ? 'idle'
        : state.ruleActive && rotationShown && !onSettings ? 'rotation' : mismatch && !(page && !state.ready) && !banners ? 'mismatch' : 'connection'}>{notice}</div>}
      <nav className="react-display-toolbar" data-visible={controls || drag !== 0 || !live || undefined} aria-label="Display controls"
        onFocus={showControls}>
        {live && <button type="button" disabled={position <= 0} aria-label="Previous page" onClick={() => { move(-1); showControls() }}>
          <HakuIcon name="caret-left" /></button>}
        {order.length > 1 && <button type="button" aria-label="Home"
          onClick={() => { goHome(); showControls() }}>
          {/* Fill marks where you are: Home on the first page, Settings on its page. */}
          <HakuIcon name="home" weight={position === 0 && !onSettings ? 'fill' : 'regular'} /></button>}
        {live && order.length > 0 && <span className="react-display-dots" aria-hidden>
          {order.map((id, at) => <span key={id} data-current={at === position || undefined} />)}
        </span>}
        <button type="button" aria-label="Settings" aria-pressed={onSettings} onClick={() => { setOnSettings(true); showControls() }}>
          <HakuIcon name="settings" weight={onSettings ? 'fill' : 'regular'} /></button>
        {live && <button type="button" disabled={position >= order.length} aria-label={position === order.length - 1 ? 'Next: Settings' : 'Next page'}
          onClick={() => { move(1); showControls() }}><HakuIcon name="caret-right" /></button>}
      </nav>
      {calibrating && <Calibration profile={profile} bounds={bounds}
        onClose={() => setCalibrating(false)} />}
      {saverOn && runtime?.screenSaver && <ScreenSaver saver={runtime.screenSaver}
        settings={settings.screenSaver.widget?.settings ?? {}} onWake={wake} />}
    </main>
  </DisplaySurface>
}

/** The R11 label for a page Smart rotate chose (ADR-026). */
/** How long the Smart rotate label shows after a switch; its CSS fade matches this. */
const rotationLabelMs = 5000
/** True for a few seconds after Smart rotate moves the display, so its label says why and then gets out of the way. */
function useRotationLabel(active: boolean, pageId: string | undefined, signal: unknown) {
  const [shown, setShown] = useState(false)
  useEffect(() => {
    setShown(active)
    if (!active) return
    const timer = window.setTimeout(() => setShown(false), rotationLabelMs)
    return () => window.clearTimeout(timer)
  }, [active, pageId, signal])
  return shown
}

function rotationLabel(signal: 'mediaPlaying' | 'calendarEvent' | undefined) {
  return signal === 'mediaPlaying' ? 'Smart rotate · Media playing' : signal === 'calendarEvent' ? 'Smart rotate · Event starting' : 'Smart rotate'
}

function Viewport({ profile, bounds, mismatch, children }: {
  profile: GridProfile; bounds: { width: number; height: number }; mismatch: boolean; children: React.ReactNode
}) {
  // The grid never grows past its profile; calibrating fits the profile to the screen (ADR-028).
  const fit = Math.min(bounds.width / profile.widthCssPx, bounds.height / profile.heightCssPx)
  const scale = Math.min(1, fit)
  return <div className="react-display-viewport" data-mismatch={mismatch || undefined}
    style={{ width: profile.widthCssPx * scale, height: profile.heightCssPx * scale }}>
    <div style={{ transformOrigin: 'top left', transform: `scale(${scale})` }}>{children}</div>
  </div>
}

const settingsView = '#settings'
type SlideView = string
type Slide = { from: SlideView; step: 1 | -1; offset: number; moving: boolean; key: number }

/**
 * Calibrate screen (R15, ADR-028): corner marks and this screen's grid over the whole screen. "Use this screen" makes
 * the measured size the draft's grid for this orientation; it shows here once someone publishes in Studio. A new
 * display calibrates right after pairing, since it has no screen size until then.
 */
function Calibration({ profile, bounds, onClose }: {
  profile: GridProfile | undefined; bounds: { width: number; height: number }; onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  const [state, setState] = useState<{ kind: 'idle' | 'saving' } | { kind: 'done'; result: V1Calibration } | { kind: 'failed'; message: string }>({ kind: 'idle' })
  const screen = { widthCssPx: Math.round(bounds.width), heightCssPx: Math.round(bounds.height) }
  const grid = generateGrid(screen, profile?.zoom ?? 100)
  const matches = profile && profile.widthCssPx === screen.widthCssPx && profile.heightCssPx === screen.heightCssPx
  const cell = grid ? { width: bounds.width / grid.cols, height: bounds.height / grid.rows } : undefined
  async function use() {
    setState({ kind: 'saving' })
    try {
      const result = await displayV1.calibrate(screen.widthCssPx, screen.heightCssPx)
      setState({ kind: 'done', result })
    } catch (error) {
      setState({ kind: 'failed', message: error instanceof Error ? error.message : 'Calibration failed.' })
    }
  }
  return <dialog ref={dialog} className="react-display-calibration" aria-labelledby="react-display-calibration-title" onClose={onClose}
    style={cell ? { backgroundSize: `${cell.width}px ${cell.height}px` } : undefined}>
    {['top-left', 'top-right', 'bottom-left', 'bottom-right'].map(corner => <span key={corner} aria-hidden className="react-display-corner" data-corner={corner} />)}
    <section>
      <p className="react-display-eyebrow">Calibrate screen</p>
      {state.kind === 'done' ? <>
        <h2 id="react-display-calibration-title">Screen saved</h2>
        <p>The draft now lays out pages for {state.result.profile.widthCssPx} × {state.result.profile.heightCssPx}, a {state.result.profile.cols} × {state.result.profile.rows} grid.
          {state.result.unplaced > 0 && ` ${state.result.unplaced} ${state.result.unplaced === 1 ? 'widget' : 'widgets'} no longer fit and moved to Unplaced.`} Publish in Studio to show it here.</p>
        <div className="react-display-settings-actions"><button type="button" autoFocus onClick={() => dialog.current?.close()}>Done</button></div>
      </> : <>
        <h2 id="react-display-calibration-title">Check the edges</h2>
        <p>All four corner marks should be fully visible, with the grid filling the screen. Studio then lays out pages for exactly this screen.</p>
        {state.kind === 'failed' && <p role="alert">{state.message}</p>}
        <div className="react-display-settings-actions">
          <button type="button" aria-pressed={matches || undefined} disabled={state.kind === 'saving' || !grid} onClick={() => void use()}>
            {state.kind === 'saving' ? 'Saving…' : 'Use this screen'}</button>
          <button type="button" disabled={state.kind === 'saving'} onClick={() => dialog.current?.close()}>{profile ? 'Keep current size' : 'Not now'}</button>
        </div>
        <p className="react-display-note">Measured {screen.widthCssPx} × {screen.heightCssPx}{grid ? ` · grid ${grid.cols} × ${grid.rows}` : ''}
          {profile ? ` · current ${profile.widthCssPx} × ${profile.heightCssPx}` : ' · no screen size yet'}</p>
      </>}
    </section>
  </dialog>
}

/** Idle return to Home (R12): after the set time without touch or keys off Home, the last ten seconds count down, then go Home. */
const countdownSeconds = 10
function useIdleReturn({ seconds, active, onReturn }: { seconds: number; active: boolean; onReturn: () => void }) {
  const [remaining, setRemaining] = useState<number | undefined>(undefined)
  const latest = useRef(onReturn)
  latest.current = onReturn
  useEffect(() => {
    setRemaining(undefined)
    if (!active) return
    let idleTimer = 0
    let tick = 0
    const reset = () => {
      window.clearTimeout(idleTimer)
      window.clearInterval(tick)
      setRemaining(undefined)
      idleTimer = window.setTimeout(() => {
        let left = countdownSeconds
        setRemaining(left)
        tick = window.setInterval(() => {
          left -= 1
          if (left > 0) { setRemaining(left); return }
          window.clearInterval(tick)
          setRemaining(undefined)
          latest.current()
        }, 1000)
      }, (seconds - countdownSeconds) * 1000)
    }
    const events = ['pointerdown', 'keydown', 'wheel'] as const
    events.forEach(name => window.addEventListener(name, reset, { passive: true }))
    reset()
    return () => {
      events.forEach(name => window.removeEventListener(name, reset))
      window.clearTimeout(idleTimer)
      window.clearInterval(tick)
    }
  }, [active, seconds])
  return remaining
}

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const list = matchMedia(query)
    const changed = () => setMatches(list.matches)
    list.addEventListener('change', changed)
    return () => list.removeEventListener('change', changed)
  }, [query])
  return matches
}

/** Whether it's night by the server's schedule, checked each minute. */
function useNight(schedule: V1AppearanceSchedule | undefined, appearance: V1DisplaySettings['appearance']) {
  const check = () => isNight(schedule, appearance, new Date())
  const [night, setNight] = useState(check)
  useEffect(() => {
    setNight(check())
    const timer = window.setInterval(() => setNight(check()), 60_000)
    return () => window.clearInterval(timer)
  }, [schedule, appearance.lightAt, appearance.darkAt])
  return night
}

/** Screen size mismatch (R18): the screen differs from the calibrated profile. Shown for a while after load or resize. */
function useMismatch(profile: GridProfile | undefined, bounds: { width: number; height: number }) {
  const differs = Boolean(profile && (bounds.width !== profile.widthCssPx || bounds.height !== profile.heightCssPx))
  const [recent, setRecent] = useState(true)
  useEffect(() => {
    setRecent(true)
    const timer = window.setTimeout(() => setRecent(false), 8000)
    return () => window.clearTimeout(timer)
  }, [bounds.width, bounds.height, profile?.widthCssPx, profile?.heightCssPx])
  return differs && recent
}

const root = document.getElementById('app')
if (!root) throw new Error('Display needs an app root.')
if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/display/sw.js').catch(() => undefined)
createRoot(root).render(<ReactDisplay />)
