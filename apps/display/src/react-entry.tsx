import { lazy, memo, Suspense, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ComponentProps, type CSSProperties } from 'react'
import { createRoot } from 'react-dom/client'
import { BackgroundShade, DisplayBackground, DisplayGrid, DisplaySurface, HakuIcon, WidgetBackgroundLayer, defaultDisplayStyle, displayFirstWeekday, householdFormats, referenceCellPitch, coverSize } from '@haku/renderer-react'
import { complicationPackagesOf, packagesOf, registryOf, slotFills, undrawnName, widgetResources, type SlotFill } from '@haku/browser/widget-runtime'
import type { WidgetIntent } from '@haku/renderer-react/widgets'
import { showsTextOnBackground } from '@haku/renderer-react/widgets'
import { displayV1 } from '@haku/browser/v1'
import { pageProfile, withGutter, type GridProfile, type V1AppearanceSchedule, type V1DisplaySettings } from '@haku/contracts'
import '@haku/renderer-react/style.css'
import '@haku/renderer-react/widgets.css'
import { displayStyle, isNight, nextChange, pageBackground, screenBrightness } from './appearance.ts'
import { createV1DisplayController } from './v1-controller.ts'
import { createV1SettingsStore } from './v1-settings.ts'
import { resolveIdentity, type Identity } from './identity.ts'
import { PairingScreen } from './pairing-screen.tsx'
import { Calibration } from './calibration.tsx'
import { useScreenBounds } from './screen-bounds.ts'
import { screenProfile } from './screen-profile.ts'
import { clearV1Display } from './v1Cache.ts'
import { fullPageBackground, DisplayTile, UndrawnTile, type TileHost } from './display-tile.tsx'
import { useInUse, useResting } from './resting.ts'
import { CoverLayer, CoverPill } from './cover-layer.tsx'
import { EventCover, useEventCovers } from './event-covers.tsx'
import { Pager, useMoving, usePaging, type Motion } from './pager.tsx'
import { DisplayToolbar } from './toolbar.tsx'
import { useToolbar } from './toolbar-state.ts'
import { blends } from './background-fade.ts'
import { photosOnPage, photosShown } from './photo-owners.ts'
import { clearPhotos, useDisplayPhotos } from './photos.ts'
// The settings page and its coss controls load when first opened; the service worker keeps the chunk for offline use.
// Memoised: a page change re-renders the app, and the Settings page beside it shouldn't redraw for that.
const SettingsPage = lazy(() => import('./settings-page.tsx').then(module => ({ default: memo(module.SettingsPage) })))
import './react-runtime.css'

/** The caches of images kept for offline use (sw.js): backgrounds and extensions' own images. */
const savedImages = ['haku-display-images', 'haku-display-extension-images']

declare const __HAKU_BUILD_VERSION__: string
const appVersion = typeof __HAKU_BUILD_VERSION__ === 'string' ? __HAKU_BUILD_VERSION__ : 'dev'

/**
 * Every kiosk opens /display (HAK-406). The pairing cookie, or offline the display last shown, says which display this
 * browser is; a browser with neither shows the pairing screen. Approving it in Studio sizes the display from this screen.
 */
function DisplayApp() {
  const [phase, setPhase] = useState<Identity | { kind: 'resolving'; reason?: 'ended' | 'retired' }>({ kind: 'resolving' })
  useEffect(() => {
    if (phase.kind !== 'resolving' && phase.kind !== 'unreachable') return
    const stop = new AbortController()
    const reason = phase.kind === 'resolving' ? phase.reason : undefined
    const timer = window.setTimeout(() => void resolveIdentity(stop.signal).then(identity => {
      if (stop.signal.aborted) return
      setPhase(identity.kind === 'unpaired' ? { ...identity, reason: identity.reason ?? reason } : identity)
    }), phase.kind === 'unreachable' ? 5000 : 0)
    return () => { stop.abort(); window.clearTimeout(timer) }
  }, [phase])
  if (phase.kind === 'paired') {
    return <ReactDisplay key={phase.displayId} displayId={phase.displayId}
      onUnpaired={reason => setPhase({ kind: 'resolving', reason })} />
  }
  if (phase.kind === 'unpaired') {
    return <PairingScreen reason={phase.reason} onPaired={session => setPhase({ kind: 'paired', displayId: session.displayId })} />
  }
  return <DisplaySurface style={{ ...defaultDisplayStyle, appearance: 'dark' }}>
    <main className="react-display"><section className="react-display-message" data-mode="starting">
      <p className="react-display-eyebrow">Haku display</p>
      <h1>{phase.kind === 'unreachable' ? 'Can’t reach Haku' : 'Connecting to Haku'}</h1>
      <p>{phase.kind === 'unreachable' ? 'This browser has no saved pages yet. It keeps trying.' : 'Checking this browser’s pairing.'}</p>
      <p className="react-display-note">{location.host}</p>
    </section></main>
  </DisplaySurface>
}

function ReactDisplay({ displayId, onUnpaired }: {
  displayId: string; onUnpaired: (reason?: 'ended' | 'retired') => void
}) {
  const [store] = useState(() => createV1SettingsStore(displayId))
  const [controller] = useState(() => createV1DisplayController(displayId, { onSettings: versions => void store.changed(versions) }))
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
  // Settings live on the server (ADR-030); the display shows its saved copy until it reads them again.
  const { settings, runtime, saving, error: settingsError } = useSyncExternalStore(store.subscribe, store.getSnapshot)
  const save = useCallback((change: Partial<V1DisplaySettings>) => void store.save(change), [store])
  const night = useNight(runtime?.schedule, settings.appearance)
  // Times, dates and the clock follow the household (ADR-040); settings cached before it keep the device's own.
  const formats = useMemo(() => householdFormats(runtime?.household), [runtime?.household])
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)')
  const bounds = useScreenBounds()
  const [banners, setBanners] = useState(false)
  // Settings is the last page (ADR-029), shown by the display itself rather than navigated on the server.
  const [onSettings, setOnSettings] = useState(false)
  const idleSeconds = settings.idleReturnSeconds
  const [calibrating, setCalibrating] = useState(false)
  useEffect(() => {
    void controller.start()
    void store.refresh()
    // The schedule covers a week of sunrises and sunsets; read it again before it runs out.
    const schedule = window.setInterval(() => void store.refreshSchedule(), 3600_000)
    return () => {
      controller.stop()
      store.stop()
      window.clearInterval(schedule)
    }
  }, [controller])

  const config = state.snapshot?.configuration
  const page = config?.pages.find(item => item.id === state.pageId)
  const order = config?.pageOrder ?? []
  const index = order.indexOf(page?.id ?? '')
  // Positions run over the published pages, then Settings.
  const position = onSettings ? order.length : Math.max(0, index)
  // The layout matching the screen's shape, when the display has one (the Orientation setting is retired).
  const wanted = bounds.height > bounds.width ? 'portrait' : 'landscape'
  const orientation = config?.profiles[wanted] && page?.layouts[wanted] ? wanted : (config?.defaultOrientation ?? 'landscape')
  const profile = config?.profiles[orientation]
  const layout = page?.layouts[orientation]
  const live = Boolean(page && profile && layout)

  // Every page's background image is fetched and decoded up front, so a page change shows its image at once.
  const preloaded = useRef(new Map<string, HTMLImageElement>())
  const screenWidth = profile?.widthCssPx ?? 0
  const screenHeight = profile?.heightCssPx ?? 0
  // The same Low power as the display style, so the preloaded rendition is the one the page shows.
  const lowPower = settings.lowPower || reducedMotion
  useEffect(() => {
    if (!config || !screenWidth || !screenHeight) return
    const size = coverSize({ width: screenWidth, height: screenHeight }, window.devicePixelRatio || 1, lowPower)
    const wanted = new Map<string, HTMLImageElement>()
    for (const item of config.pages) {
      const background = pageBackground(settings, item)
      if (background?.type !== 'image') continue
      const src = displayV1.imageUrl(background.imageId, size, background.blur)
      const image = preloaded.current.get(src) ?? Object.assign(new Image(), { decoding: 'async', src })
      if (!preloaded.current.has(src)) void image.decode().catch(() => undefined)
      wanted.set(src, image)
    }
    preloaded.current = wanted
  }, [config, screenWidth, screenHeight, lowPower, settings.background])

  // The toolbar (HAK-414) opens on a swipe up from the bottom edge and shows the page dots on a page change. It stays
  // open on Settings and before any page is published, as the way out.
  const toolbar = useToolbar({ pinned: !live || onSettings, swipeEnabled: !calibrating })
  // Swipes, mouse drags, edge buttons and keys page through the published pages, then Settings (ADR-029). A drag may
  // start on a widget button; it then pages instead of pressing it. Sliders, fields and the toolbar keep their own
  // pointer events, so dragging a slider never pages.
  const views = [...order, settingsView]
  const paging = usePaging({
    order: views, position, home: config?.homePageId ?? undefined, live, reducedMotion,
    // A drag shows the dots too.
    onDrag: () => toolbar.dots(),
    navigate(target) {
      if (target === order.length) { setOnSettings(true); return }
      const next = order[target]
      if (!next) return
      setOnSettings(false)
      if (next !== page?.id) controller.navigate(next)
    },
  })
  // Every page change, however it came (a swipe, a key, Smart rotate, idle return), shows the dots, as does a drag.
  const shownPosition = useRef(position)
  useEffect(() => {
    if (shownPosition.current === position) return
    shownPosition.current = position
    toolbar.dots()
  }, [position])
  function move(step: number) {
    return paging.goTo(position + step)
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
      toolbar.open()
      event.preventDefault()
    }
    window.addEventListener('keydown', keyboard)
    return () => window.removeEventListener('keydown', keyboard)
  })

  useEffect(() => {
    if (state.mode !== 'retired' && state.mode !== 'pairing') return
    if (state.mode === 'retired') {
      store.clear()
      // Retiring clears the background images saved for offline use, with the pages.
      if ('caches' in window) for (const name of savedImages) void caches.delete(name).catch(() => undefined)
      void clearPhotos()
    }
    // Unpaired or retired, the browser goes back to the pairing screen to be added again.
    onUnpaired(state.unpaired)
  }, [state.mode, store])
  // What's on screen, for Studio's display overview (HAK-412): sent when the page changes and on each reconnect.
  const shownPage = state.mode === 'live' && !onSettings ? state.pageId ?? null : null
  const shownRevision = state.snapshot?.revisionId ?? null
  useEffect(() => {
    if (!state.ready) return
    const timer = window.setTimeout(() => void displayV1.reportPresence({
      revisionId: shownRevision, pageId: shownPage, appVersion,
      screen: {
        widthCssPx: Math.min(10000, Math.max(160, Math.round(bounds.width))), heightCssPx: Math.min(10000, Math.max(160, Math.round(bounds.height))),
        devicePixelRatio: Math.min(8, Math.max(0.5, window.devicePixelRatio || 1)),
      },
    }).catch(() => undefined), 1000)
    return () => window.clearTimeout(timer)
  }, [state.ready, shownRevision, shownPage, bounds.width, bounds.height])
  // Studio offers this screen's size as a preset when it lays out pages (ADR-028).
  useEffect(() => {
    if (state.mode === 'live' || state.mode === 'waiting') store.reportViewport(bounds.width, bounds.height)
  }, [state.mode, bounds.width, bounds.height, store])

  // The same functions every render, so the memoised Settings page skips renders that don't change it.
  const unpair = useCallback(async () => {
    await displayV1.unpair()
    store.clear()
    await clearV1Display().catch(() => undefined)
    if ('caches' in window) await Promise.all(savedImages.map(name => caches.delete(name).catch(() => undefined)))
    await clearPhotos()
    location.reload()
  }, [store])
  // The screen size notice opens Calibrate. With a settings PIN it goes to Settings first, which opens Calibrate once
  // the PIN is right (HAK-754).
  const [calibrateWanted, setCalibrateWanted] = useState(false)
  const calibrate = useCallback(() => { setCalibrateWanted(false); setCalibrating(true) }, [])
  useEffect(() => { if (!onSettings) setCalibrateWanted(false) }, [onSettings])
  const calibrateFromNotice = () => {
    if (!runtime?.pin) { calibrate(); return }
    setCalibrateWanted(true)
    setOnSettings(true)
  }

  // Full-screen states (Haku Flows R6, R7, R16, R17, R19, F8–F10): eyebrow, title, one sentence, and a quiet footnote.
  const address = location.host
  const message = state.firstLoad ? {
    title: state.displayName ?? 'Haku display', body: 'Getting pages ready for the first time.', note: 'Saving pages for offline use', progress: true,
  } : {
    starting: { title: 'Connecting to Haku', body: 'Checking this browser’s pairing.', note: address },
    pairing: { title: 'Pair this display', body: 'Showing the pairing screen.', note: address },
    waiting: { title: 'Waiting for a publication', body: 'Publish a Grid page in Studio to show it here.', note: state.displayName ?? address },
    live: { title: 'Haku display', body: '', note: address },
    offline: { title: 'Haku is offline', body: 'This browser has no saved pages yet. Connect to Haku to load this display.', note: address },
    update: { title: 'Update this display', body: 'Haku was updated and needs a newer display version. Reload to update. Your pages stay as they are.', note: state.status },
    retired: { title: 'This display was retired',
      body: `The Owner retired ${state.displayName ?? 'this display'} in Studio, and its saved pages were cleared from this browser.`,
      note: 'Showing the pairing screen' },
  }[state.mode]
  // Idle return and Smart rotate never land on Settings; idle return leaves it for Home.
  const idle = useIdleReturn({
    seconds: idleSeconds,
    active: idleSeconds > 0 && state.mode === 'live' && !state.ruleActive
      && Boolean(onSettings || (page && config?.homePageId && page.id !== config.homePageId)),
    onReturn: goHome,
  })
  // A Full Page Home is the screen saver (doc 35): after the idle time on Home the display rests, drawing the widget's
  // ambient variant, and the first touch only wakes it and shows the page dots.
  // Events this display shows as covers (HAK-326).
  const { showing: coverEvent, dismiss: dismissCover, minimise: minimiseCover, minimised, reopen: reopenCover } = useEventCovers(state.snapshot?.events ?? [], config)
  const homeIsFullPage = Boolean(page?.fullPage && page.id === config?.homePageId && !onSettings)
  // A cover above Home takes touches itself, so the display doesn't rest under it.
  const resting = useResting(homeIsFullPage && live && !calibrating && !coverEvent, idleSeconds, toolbar.dots)
  const coverMotion = settings.lowPower ? 'off' as const : reducedMotion ? 'reduced' as const : 'full' as const
  // Doc 35 (HAK-383): while someone uses the display, a normal event shows as a pill at the top. Tapping it, or the
  // display going idle, opens the full cover, which then stays until closed. Critical events always take over.
  // Swiping the cover away shrinks it back to the pill, which stays until someone opens it again or swipes it away.
  const inUse = useInUse(idleSeconds > 0 ? idleSeconds : 30)
  const coverKey = coverEvent && coverEvent.id + coverEvent.at
  const [opened, setOpened] = useState<string>()
  useEffect(() => { if (coverKey && !inUse && !minimised) setOpened(coverKey) }, [coverKey, inUse, minimised])
  const pill = Boolean(coverEvent && coverEvent.urgency !== 'critical' && (minimised || (inUse && opened !== coverKey)))
  // A Media widget's artwork brings its player's cover back (opensCover), full screen.
  // Kept the same function while the events are, so tiles (memoised) don't redraw for a new one each render: whether a
  // cover can come back only depends on the events.
  const latestReopen = useRef(reopenCover)
  latestReopen.current = reopenCover
  const events = state.snapshot?.events
  const openCoverFor = useMemo(() => (kind: string, resourceId: string) => {
    const reopen = latestReopen.current(kind, resourceId)
    return reopen && (() => setOpened(reopen()))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [events])
  useEffect(() => { if (state.ruleActive) setOnSettings(false) }, [state.ruleActive, state.pageId])
  const mismatch = useMismatch(profile, bounds)
  const rotationShown = useRotationLabel(state.ruleActive, state.pageId, state.rotationSignal)
  const notice = idle !== undefined ? `Returning to Home 0:${String(idle).padStart(2, '0')}`
    : state.ruleActive && rotationShown && !onSettings ? rotationLabel(state.rotationSignal)
    : (page && !state.ready) || banners ? state.status
    : mismatch && profile && !onSettings ? `Screen size changed ${bounds.width} × ${bounds.height} vs ${profile.widthCssPx} × ${profile.heightCssPx}` : ''
  const noticeKind = idle !== undefined ? 'idle' : state.ruleActive && rotationShown && !onSettings ? 'rotation'
    : mismatch && !(page && !state.ready) && !banners ? 'mismatch' : 'connection'
  const frames = new Map(state.snapshot?.widgets.map(widget => [widget.instanceId, widget]))
  // Each placed widget's package, checked against the registry once per published revision (HAK-323).
  const registry = useMemo(() => state.snapshot ? registryOf(state.snapshot) : undefined, [state.snapshot?.revisionId])
  const versions = useMemo(() => state.snapshot && registry ? packagesOf(state.snapshot, registry) : new Map(), [state.snapshot?.revisionId, registry])
  const slotPackages = useMemo(() => state.snapshot ? complicationPackagesOf(state.snapshot) : new Map(), [state.snapshot?.revisionId])
  // Props that stay the same object while nothing they hold changes, so DisplayTile's memo can skip a tile on a state frame
  // that didn't touch it (the frame's unchanged widget states are already the earlier objects; see v1Sync).
  const intents = useMemo(() => new Map<string, (intent: WidgetIntent) => Promise<void>>(), [controller])
  const intentFor = (instanceId: string) => {
    let send = intents.get(instanceId)
    if (!send) intents.set(instanceId, send = intent => controller.command({ instanceId, inputKey: intent.input, action: intent.action, args: intent.args, ...(intent.entry ? { resourceId: intent.entry } : {}), ...(intent.row ? { row: intent.row } : {}) }))
    return send
  }
  const profiles = useMemo(() => new Map<string, GridProfile>(), [config, orientation, bounds, settings.gutter])
  /** What a page is drawn on: its grid at the calibrated size, or for a Full Page or cover the screen as it is (HAK-758). */
  const profileFor = (shown: NonNullable<typeof page>) => {
    let found = profiles.get(shown.id)
    if (!found) {
      const own = pageProfile(config!, shown, orientation) ?? profile!
      profiles.set(shown.id, found = shown.fullPage ? screenProfile(own, bounds) : withGutter(own, settings.gutter))
    }
    return found
  }
  // Photos backgrounds and widgets play while they are on screen and the pages rest (HAK-546, HAK-548).
  const photosOnDisplay = useMemo(() => config && screenWidth && screenHeight ? photosShown({
    background: settings.background, pages: config.pages, packages: versions, sources: runtime?.photos, orientation,
    screen: { width: screenWidth, height: screenHeight }, profileOf: item => withGutter(pageProfile(config, item, orientation) ?? profile!, settings.gutter),
  }) : undefined, [config, settings.background, settings.gutter, versions, runtime?.photos, orientation, screenWidth, screenHeight, profile])
  const { photoFor, nextPhotoFor } = useDisplayPhotos({
    displayId, shown: photosOnDisplay, motion: paging.motion,
    look: { pixelRatio: window.devicePixelRatio || 1, lowPower: settings.lowPower, smallImages: lowPower },
    current: live ? photosOnPage(onSettings ? undefined : page, versions) : [],
  })
  /** The photo behind a page: its own background's, or the display's. */
  const pagePhoto = (shown: NonNullable<typeof page>) => photoFor(shown.background ? shown.id : '')
  /** The background a page's Full Page widget asks for, drawn instead of the page's (HAK-569); undefined shows the page's. */
  const ownBackground = (shown: typeof page) => {
    const widget = shown?.fullPage && shown.widgets.find(item => item.id === shown.fullPage!.instanceId)
    const manifest = widget && versions.get(widget.definitionId)
    return manifest && registry ? fullPageBackground(manifest, widget, frames.get(widget.id), profileFor(shown!), photoFor(widget.id)) : undefined
  }
  /** Whether a page shows text right on its background, so a light one is shaded behind it. */
  const textOnBackground = (shown: NonNullable<typeof page>) => showsTextOnBackground(shown, shown.layouts[orientation]?.placements, id => versions.get(id))
  /** Pages with only a shade behind them: the display's background shows through it. */
  const shadeOnly = config?.pages.filter(item => !blends(item.background) && !ownBackground(item)).map(item => item.id) ?? []
  const slotCache = useRef(new Map<string, { deps: unknown[]; value: Record<string, SlotFill> | undefined }>())
  const slotsFor = (widget: NonNullable<typeof page>['widgets'][number]) => {
    const items = widget.complications ? Object.entries(widget.complications) : []
    const deps = [widget.complications, slotPackages, ...items.map(([, item]) => frames.get(item.id))]
    const cached = slotCache.current.get(widget.id)
    if (cached && cached.deps.length === deps.length && cached.deps.every((dep, index) => dep === deps[index])) return cached.value
    const value = slotFills(widget, slotPackages, id => frames.get(id))
    slotCache.current.set(widget.id, { deps, value })
    return value
  }
  const now = useMinute()
  const host = useMemo((): TileHost => {
    const zone = runtime?.household?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
    const locale = formats.locale ?? navigator.language
    const cycle = formats.hourCycle ?? new Intl.DateTimeFormat(locale, { hour: 'numeric' }).resolvedOptions().hourCycle
    return {
      locale, timeZone: zone, hourCycle: cycle === 'h11' || cycle === 'h12' ? 'h12' : 'h23', firstWeekday: displayFirstWeekday(formats),
      units: runtime?.household?.formats.units ?? 'auto', sun: runtime?.household?.sun, now, reducedMotion,
    }
  }, [formats, runtime?.household, now, reducedMotion])
  // Page overrides apply to the page on screen; light and dark stay per display (ADR-027).
  // Night dimming lowers brightness (ADR-030), and lit tiles take their night tint with no glows (ADR-032). Widgets
  // stay interactive: dimming no longer draws their Ambient variants.
  const { brightness, dimmed } = screenBrightness(settings, night)
  const style = { ...displayStyle(settings, night, onSettings ? undefined : page, reducedMotion), cellPitch: referenceCellPitch, night: dimmed }
  // The settings page's coss controls and their portals take the display's appearance and key colour from <html>.
  useEffect(() => {
    document.documentElement.dataset.hdUi = style.appearance
    document.documentElement.style.setProperty('--hd-ui-key', style.keyColor)
  }, [style.appearance, style.keyColor])
  // Backgrounds fill the whole screen, also when it isn't the calibrated size (HAK-753), as Full Pages and covers do;
  // only a grid keeps to its profile. Their images are still asked for at the profile's size, the one saved for offline use.
  // Pages on the display default background share one layer behind the pager, so it stays put while their content
  // slides; a page with its own background carries it along.
  const fixedBackground = Boolean(settings.background && profile)
  // A page's own image or shader background (not a solid colour) is drawn behind the pager instead, where it stays in
  // place and fades in as its page comes in rather than sliding in from the side.
  const paneStyle = (shown: typeof page) => ({ ...displayStyle(settings, night, shown, reducedMotion), cellPitch: referenceCellPitch, night: dimmed })
  /** A page's own background, or its Full Page widget's, for the stack behind the pager, over the whole screen. */
  function viewBackground(view: string, current: boolean) {
    // Settings sits on a see-through scrim over the display's background, fading in as the page comes in.
    if (view === settingsView) return <DisplaySurface style={paneStyle(undefined)}><div className="react-display-settings-scrim" /></DisplaySurface>
    const shown = config?.pages.find(item => item.id === view)
    if (!shown?.layouts[orientation]) return null
    const own = ownBackground(shown)
    // Text right on a light shader or image needs it shaded. A solid colour never does.
    const shade = !own && shown.background?.type !== 'solid' && textOnBackground(shown)
      && <BackgroundShade background={pageBackground(settings, shown)} imageUrl={displayV1.imageUrl} photo={pagePhoto(shown)} />
    if (!own && !blends(shown.background)) return shade ? <DisplaySurface style={paneStyle(shown)}>{shade}</DisplaySurface> : null
    return <DisplaySurface style={paneStyle(shown)}>
      <div style={{ position: 'absolute', inset: 0, background: 'var(--hd-canvas)' }}>
        {own ? <HeldWidgetBackground motion={paging.motion} background={own} paused={!current} /> : <HeldBackground motion={paging.motion} background={shown.background} screenCssPx={{ width: screenWidth, height: screenHeight }}
          imageUrl={displayV1.imageUrl} photo={photoFor(shown.id)} paused={!current} />}
        {shade}
      </div>
    </DisplaySurface>
  }
  /**
   * The settings page, or a published page laid out for this orientation, each on its own surface with its own colour
   * overrides and the display's real Low power setting, so a page looks the same beside the current one as when it is
   * current. Shaders hold their frame unless the page is current and still.
   */
  function viewContent(view: string, current: boolean) {
    const shown = config?.pages.find(item => item.id === view)
    return <DisplaySurface style={paneStyle(shown)}>{viewBody(view, shown)}</DisplaySurface>
  }
  function viewBody(view: string, shown: typeof page) {
    if (view === settingsView) return <Suspense fallback={<section className="react-display-settings-page" aria-label="Display settings" />}><SettingsPage settings={settings} runtime={runtime} save={save} saving={saving} error={settingsError}
          displayName={state.displayName ?? 'Haku display'}
          revision={state.snapshot ? state.snapshot.revisionId.slice(0, 7) : null} live={state.mode === 'live'} active={onSettings} server={location.host} appearance={style.appearance}
          bounds={bounds} profile={profile}
          banners={banners} onBanners={setBanners} onCalibrate={calibrate} calibrateWanted={calibrateWanted} onUnpair={unpair} /></Suspense>
    const shownLayout = shown?.layouts[orientation]
    if (!shown || !shownLayout) return null
    // Only a solid-colour page background is drawn in the pane, sliding with it. Everything else is behind the pages:
    // the display default in the fixed layer, a page's own image or shader in the fading stack, and the canvas under
    // both, so a page without a background of its own never slides a canvas over a wallpaper fading in.
    // So is what a Full Page widget asks for, which replaces them all.
    const own = ownBackground(shown)
    const solid = !own && shown.background?.type === 'solid' ? shown.background : null
    return <>
      {solid && <DisplayBackground background={solid} screenCssPx={bounds} />}
      <Viewport profile={profileFor(shown)} bounds={bounds}>
        <DisplayGrid page={shown} layout={shownLayout} profile={profileFor(shown)} background={null} backdrop={pageBackground(settings, shown)}
          widgetBackground={own} transparent imageUrl={displayV1.imageUrl} photo={pagePhoto(shown)} renderWidget={(widget, rows, cols) => {
          const live = frames.get(widget.id)
          const data = live && !state.ready ? {
            ...live, availableActions: [],
            inputs: Object.fromEntries(Object.entries(live.inputs).map(([key, input]) =>
              [key, input.availability === 'ready' ? { ...input, availability: 'stale' as const } : input])),
          } : live
          const manifest = versions.get(widget.definitionId)
          // Commands go through the server, which checks each action and its arguments against the capability.
          if (manifest && registry) {
            return <DisplayTile widget={widget} manifest={manifest} photo={photoFor(widget.id)} nextPhoto={nextPhotoFor(widget.id)} registry={registry} profile={profileFor(shown)}
              cols={cols} rows={rows} state={data} host={host} ambient={resting && shown.id === page?.id} live={state.ready}
              slots={slotsFor(widget)} onIntent={state.ready ? intentFor(widget.id) : undefined} openCover={openCoverFor} />
          }
          return <UndrawnTile name={undrawnName(state.snapshot!.definitions, widget)} profile={profileFor(shown)} cols={cols} rows={rows} host={host} />
        }} />
      </Viewport>
    </>
  }
  return <DisplaySurface style={style}>
    <main className="react-display" data-dimmed={dimmed || undefined} data-resting={resting || undefined}
      style={{ '--hd-zoom': (profile?.zoom ?? 100) / 100, ...(brightness < 100 ? { filter: `brightness(${brightness / 100})` } : {}) } as CSSProperties}
      {...paging.handlers}>
      {live && fixedBackground && <div className="react-display-fixed-background" aria-hidden>
        <HeldBackground motion={paging.motion} background={settings.background} screenCssPx={{ width: profile!.widthCssPx, height: profile!.heightCssPx }} imageUrl={displayV1.imageUrl} photo={photoFor('')}
          paused={!onSettings && !!ownBackground(page)} />
      </div>}
      {live ? <Pager ref={paging.pager} panes={paging.panes} order={views} render={viewContent} motion={paging.motion}
        background={viewBackground} seeThrough={[settingsView, ...shadeOnly]} onSettled={paging.settled} /> : <section className="react-display-message" data-mode={state.firstLoad ? 'first-load' : state.mode}>
        <p className="react-display-eyebrow">Haku display</p>
        <h1>{message.title}</h1>
        {message.body && <p>{message.body}</p>}
        {state.mode === 'offline' && <button type="button" onClick={() => void controller.connect()}>Retry connection</button>}
        {state.mode === 'update' && <button type="button" onClick={() => location.reload()}>Reload</button>}
        {'progress' in message && <div className="react-display-progress" role="progressbar" aria-label="Saving pages for offline use" />}
        {message.note && <p className="react-display-note">{message.note}</p>}
      </section>}
      <DisplayToolbar toolbar={toolbar} live={live} position={position} pages={order} onSettings={onSettings}
        onMove={step => move(step)} onHome={goHome} onOpenSettings={() => setOnSettings(true)} />
      {calibrating && <Calibration configuration={config ?? undefined} bounds={bounds}
        onClose={() => setCalibrating(false)} />}
      {config && profile && <CoverLayer id={pill ? undefined : coverEvent?.id} motion={coverMotion}
        cover={coverEvent && !pill ? <EventCover event={coverEvent} configuration={config} packages={versions} registry={registry} frames={frames}
          profile={profile} profileFor={profileFor} host={host} returnTo={page?.name ?? 'Home'} background={settings.background} photoFor={photoFor} imageUrl={displayV1.imageUrl} resting={!inUse} onDismiss={() => minimiseCover(coverEvent.id)}
          onIntent={state.ready ? (instanceId, intent) => controller.command({ instanceId, inputKey: intent.input, action: intent.action, args: intent.args, ...(intent.entry ? { resourceId: intent.entry } : {}), ...(intent.row ? { row: intent.row } : {}) }) : undefined} /> : null} />}
      <div className="react-display-notices">
        {pill && coverEvent && <CoverPill key={coverKey} kind={coverEvent.kind} title={coverEvent.title} source={coverEvent.source} motion={coverMotion}
          onOpen={() => setOpened(reopenCover(coverEvent.kind, coverEvent.resourceId)?.() ?? coverKey)} onDismiss={() => dismissCover(coverEvent.id)} />}
        {notice && <div className="react-display-status" role="status" key={state.ruleActive && rotationShown ? `rotation-${state.pageId}` : 'status'} data-kind={noticeKind}>
          {noticeKind === 'mismatch' ? <button type="button" className="react-display-status-action" onClick={calibrateFromNotice}>{notice}<HakuIcon name="chevron_right" width={16} height={16} /></button> : notice}</div>}
      </div>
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

/**
 * A background whose shader holds its frame while the pages move. It reads the motion itself, so a swipe starting or
 * ending redraws only the backgrounds, not every page.
 */
function HeldBackground({ motion, paused, ...props }: ComponentProps<typeof DisplayBackground> & { motion: Motion }) {
  const moving = useMoving(motion)
  return <DisplayBackground {...props} paused={paused || moving} />
}

/** A Full Page widget's background, whose shader holds its frame while the pages move. */
function HeldWidgetBackground({ motion, paused, background }: ComponentProps<typeof WidgetBackgroundLayer> & { motion: Motion }) {
  const moving = useMoving(motion)
  return <WidgetBackgroundLayer background={background} paused={paused || moving} />
}

function Viewport({ profile, bounds, children }: {
  profile: GridProfile; bounds: { width: number; height: number }; children: React.ReactNode
}) {
  // The grid never grows past its profile; calibrating fits the profile to the screen (ADR-028).
  const fit = Math.min(bounds.width / profile.widthCssPx, bounds.height / profile.heightCssPx)
  const scale = Math.min(1, fit)
  return <div className="react-display-viewport"
    style={{ width: profile.widthCssPx * scale, height: profile.heightCssPx * scale }}>
    <div style={{ transformOrigin: 'top left', transform: `scale(${scale})` }}>{children}</div>
  </div>
}

const settingsView = '#settings'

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

/** The time to the minute, for the tiles' ordinary formatting; checked again whenever the page wakes. */
function useMinute() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    let timer = 0
    const tick = () => {
      setNow(Date.now())
      window.clearTimeout(timer)
      timer = window.setTimeout(tick, 60_000 - Date.now() % 60_000 + 50)
    }
    tick()
    const wake = () => { if (document.visibilityState === 'visible') tick() }
    document.addEventListener('visibilitychange', wake)
    return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', wake) }
  }, [])
  return now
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

/**
 * Whether it's night by the server's schedule. Checked at the next sunrise or sunset, each minute, and whenever the
 * page wakes: a browser can freeze or throttle a page whose screen is off or covered (a Raspberry Pi's blanked kiosk
 * screen, a sleeping tablet), so a timer due at sunrise may not run until long after it.
 */
function useNight(schedule: V1AppearanceSchedule | undefined, appearance: V1DisplaySettings['appearance']) {
  const check = () => isNight(schedule, appearance, new Date())
  const [night, setNight] = useState(check)
  useEffect(() => {
    let change: number | undefined
    function update() {
      const now = new Date()
      setNight(isNight(schedule, appearance, now))
      window.clearTimeout(change)
      const next = nextChange(schedule, appearance, now)
      // A little past the instant, so the check lands on the new side of it. Timers can't wait longer than ~24 days.
      if (next) change = window.setTimeout(update, Math.min(next.getTime() - now.getTime() + 1000, 2 ** 31 - 1))
    }
    function wake() {
      if (document.visibilityState === 'visible') update()
    }
    update()
    const timer = window.setInterval(update, 60_000)
    document.addEventListener('visibilitychange', wake)
    document.addEventListener('resume', wake)
    window.addEventListener('pageshow', wake)
    window.addEventListener('focus', wake)
    return () => {
      window.clearInterval(timer)
      window.clearTimeout(change)
      document.removeEventListener('visibilitychange', wake)
      document.removeEventListener('resume', wake)
      window.removeEventListener('pageshow', wake)
      window.removeEventListener('focus', wake)
    }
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
// Scoped to /display, the one kiosk address (HAK-406); the server allows it with Service-Worker-Allowed.
if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/display/sw.js', { scope: '/display' }).catch(() => undefined)
createRoot(root).render(<DisplayApp />)
