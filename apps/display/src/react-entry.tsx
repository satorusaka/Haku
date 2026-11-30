import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { DisplayGrid, DisplaySurface, referenceCellPitch, WidgetV2, type DisplayIntent, type WidgetIntent } from '@haku/renderer-react'
import { displayV1 } from '@haku/browser/v1'
import type { GridProfile, V1AppearanceSchedule, V1DisplaySettings } from '@haku/contracts'
import '@haku/renderer-react/style.css'
import { displayStyle, isNight, pageBackground, screenBrightness } from './appearance.ts'
import { createV1DisplayController } from './v1-controller.ts'
import { createV1SettingsStore } from './v1-settings.ts'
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
  const swipe = useRef<{ x: number; y: number; id: number } | null>(null)
  const sheet = useRef<HTMLDialogElement>(null)
  const controlTimer = useRef<number | undefined>(undefined)
  const preference = settings.orientation
  const idleSeconds = settings.idleReturnSeconds
  const fill = settings.fill === 'screen'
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
  const wanted = preference === 'auto' ? bounds.height > bounds.width ? 'portrait' : 'landscape' : preference
  const orientation = config?.profiles[wanted] && page?.layouts[wanted] ? wanted : (config?.defaultOrientation ?? 'landscape')
  const profile = config?.profiles[orientation]
  const layout = page?.layouts[orientation]

  function showControls() {
    setControls(true)
    window.clearTimeout(controlTimer.current)
    controlTimer.current = window.setTimeout(() => setControls(false), 2500)
  }
  function move(step: number) {
    const next = order[index + step]
    if (next) { controller.navigate(next); showControls() }
  }
  useEffect(() => {
    function keyboard(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey || sheet.current?.open) return
      const target = event.target as HTMLElement
      if (target.closest('button,input,select,a')) return
      if (event.key === 'ArrowLeft') move(-1)
      else if (event.key === 'ArrowRight') move(1)
      else if (event.key === 'Home' && config?.homePageId) controller.navigate(config.homePageId)
      else if (event.key.toLowerCase() === 's') sheet.current?.showModal()
      else return
      event.preventDefault()
    }
    window.addEventListener('keydown', keyboard)
    return () => window.removeEventListener('keydown', keyboard)
  })

  function startSwipe(event: PointerEvent<HTMLElement>) {
    if (event.pointerType !== 'touch' || (event.target as HTMLElement).closest('button, select, dialog')) return
    swipe.current = { x: event.clientX, y: event.clientY, id: event.pointerId }
  }
  function finishSwipe(event: PointerEvent<HTMLElement>) {
    const first = swipe.current
    swipe.current = null
    if (!first || first.id !== event.pointerId) return
    const x = event.clientX - first.x
    const y = event.clientY - first.y
    if (first.y < 24 && y > 56 && Math.abs(y) > Math.abs(x)) sheet.current?.showModal()
    else if (Math.abs(x) >= 56 && Math.abs(x) > Math.abs(y) * 1.4) move(x < 0 ? 1 : -1)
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
  const idle = useIdleReturn({
    seconds: idleSeconds,
    active: idleSeconds > 0 && Boolean(page && config?.homePageId && page.id !== config.homePageId && !state.ruleActive && state.mode === 'live'),
    onReturn: () => controller.navigate(config?.homePageId ?? undefined),
  })
  const mismatch = useMismatch(profile, bounds)
  const notice = idle !== undefined ? `Returning to Home 0:${String(idle).padStart(2, '0')}`
    : (page && !state.ready) || banners ? state.status
    : mismatch && profile ? `Screen size changed ${bounds.width} × ${bounds.height} vs ${profile.widthCssPx} × ${profile.heightCssPx}` : ''
  const frames = new Map(state.snapshot?.widgets.map(widget => [widget.instanceId, widget]))
  const versions = new Map(state.snapshot?.definitions.map(version => [version.definitionId, version.package] as const))
  // Page overrides apply to the page on screen; light and dark stay per display (ADR-027).
  const style = { ...displayStyle(settings, night, page, reducedMotion), cellPitch: referenceCellPitch }
  // Night dimming lowers brightness and shows widgets' Ambient variants (ADR-030).
  const { brightness, dimmed } = screenBrightness(settings, night)
  return <DisplaySurface style={style}>
    <main className="react-display" data-dimmed={dimmed || undefined} style={brightness < 100 ? { filter: `brightness(${brightness / 100})` } : undefined} onPointerDown={startSwipe} onPointerUp={finishSwipe} onPointerCancel={() => { swipe.current = null }}
      onPointerMove={event => { if (event.pointerType === 'mouse' && event.clientY > bounds.height - 48) showControls() }}>
      {page && profile && layout ? <Viewport profile={profile} bounds={bounds} mismatch={mismatch && !fill} fill={fill}>
        <DisplayGrid page={page} layout={layout} profile={profile} background={pageBackground(config, page)} imageUrl={displayV1.imageUrl} renderWidget={(widget, rows, cols) => {
          const live = frames.get(widget.id)
          const data = live && !state.ready ? {
            ...live, availableActions: [],
            inputs: Object.fromEntries(Object.entries(live.inputs).map(([key, input]) =>
              [key, input.availability === 'ready' ? { ...input, availability: 'stale' as const } : input])),
          } : live
          const manifest = versions.get(widget.definitionId)
          // Commands go through the server's typed actions; power is the action the runtime supports today.
          const onIntent = state.ready ? (intent: WidgetIntent) => {
            if (intent.action === 'setPower' && typeof intent.args.isOn === 'boolean') controller.command(intent as DisplayIntent)
          } : undefined
          if (manifest) {
            return <WidgetV2 widget={widget} manifest={manifest} cols={cols} rows={rows} state={data} variant={dimmed ? 'ambient' : undefined}
              feedback={state.feedback.get(widget.id)} onIntent={onIntent} />
          }
          const title = widget.settings.label
          return <article className="react-display-placeholder">{typeof title === 'string' && title ? title : 'Widget'}<small>Preview unavailable</small></article>
        }} />
      </Viewport> : <section className="react-display-message" data-mode={state.firstLoad ? 'first-load' : state.mode}>
        <p className="react-display-eyebrow">Haku display</p>
        <h1>{message.title}</h1>
        {message.body && <p>{message.body}</p>}
        {state.pairError && <p role="alert">{state.pairError}</p>}
        {state.mode === 'pairing' && state.token && <button type="button" disabled={state.pairing}
          onClick={() => void controller.redeem()}>{state.pairing ? 'Pairing…' : 'Confirm pairing'}</button>}
        {state.mode === 'offline' && <button type="button" onClick={() => void controller.connect()}>Retry connection</button>}
        {state.mode === 'update' && <button type="button" onClick={() => location.reload()}>Reload</button>}
        {'progress' in message && <div className="react-display-progress" role="progressbar" aria-label="Saving pages for offline use" />}
        {message.note && <p className="react-display-note">{message.note}</p>}
      </section>}
      {notice && <div className="react-display-status" role="status" data-kind={idle !== undefined ? 'idle' : mismatch && !(page && !state.ready) && !banners ? 'mismatch' : 'connection'}>{notice}</div>}
      <nav className="react-display-controls" data-visible={controls || !page} aria-label="Display controls" onFocus={showControls}>
        {order.length > 1 && <>
          <button type="button" disabled={index <= 0} onClick={() => move(-1)}>Previous</button>
          <button type="button" onClick={() => { controller.navigate(config?.homePageId ?? undefined); showControls() }}>Home</button>
          <button type="button" disabled={index >= order.length - 1} onClick={() => move(1)}>Next</button>
        </>}
        <button type="button" onClick={() => sheet.current?.showModal()}>Settings</button>
      </nav>
      {/* Device settings (R13): a sheet from the top edge. Everything here is local to this browser. */}
      <dialog ref={sheet} className="react-display-settings" aria-labelledby="react-display-settings-title">
        <p className="react-display-eyebrow">Display settings{saving ? ' · saving' : ''}</p>
        <h2 id="react-display-settings-title">{state.displayName ?? 'Haku display'}</h2>
        <p className="react-display-note">{[page?.name, state.snapshot && `revision ${state.snapshot.revisionId.slice(0, 7)}`,
          state.cacheAvailable ? 'offline cache on' : 'offline cache unavailable'].filter(Boolean).join(' · ')}</p>
        <label className="react-display-setting">Brightness
          <input type="range" min={30} max={100} step={5} value={brightness} aria-valuetext={`${brightness}%`}
            onChange={event => save({ brightness: Number(event.target.value) })} />
        </label>
        <label className="react-display-setting">Appearance <select value={settings.appearance.mode}
          onChange={event => save({ appearance: { ...settings.appearance, mode: event.target.value as V1DisplaySettings['appearance']['mode'] } })}>
          <option value="dark">Dark</option>
          <option value="light">Light</option>
          <option value="automatic">Automatic</option>
        </select></label>
        <label className="react-display-setting"><span>Low power</span>
          <input type="checkbox" checked={settings.lowPower} onChange={event => save({ lowPower: event.target.checked })} /></label>
        <label className="react-display-setting">Return to Home <select value={idleSeconds} onChange={event => save({ idleReturnSeconds: Number(event.target.value) as V1DisplaySettings['idleReturnSeconds'] })}>
          {[60, 300].includes(idleSeconds) || idleSeconds === 0 ? null : <option value={idleSeconds}>After {idleSeconds} seconds</option>}
          <option value={60}>After 1 minute</option>
          <option value={300}>After 5 minutes</option>
          <option value={0}>Never</option>
        </select></label>
        {config?.profiles.landscape && config.profiles.portrait && <label className="react-display-setting">Orientation
          <select value={preference} onChange={event => save({ orientation: event.target.value as typeof preference })}>
            <option value="auto">Automatic</option>
            <option value="landscape">Landscape</option>
            <option value="portrait">Portrait</option>
          </select></label>}
        <div className="react-display-setting"><span>Screen</span>
          <span className="react-display-note">{bounds.width} × {bounds.height}{profile ? ` · ${profile.cols} × ${profile.rows}` : ''}</span></div>
        <label className="react-display-setting"><span>Show connection status</span>
          <input type="checkbox" checked={banners} onChange={event => setBanners(event.target.checked)} /></label>
        <div className="react-display-settings-actions">
          {profile && <button type="button" onClick={() => { sheet.current?.close(); setCalibrating(true) }}>Calibrate</button>}
          <button type="button" onClick={() => location.reload()}>Reload</button>
          <button type="button" onClick={() => sheet.current?.close()}>Done</button>
        </div>
        {settingsError && <p className="react-display-note" role="alert">{settingsError}</p>}
        <p className="react-display-note">Settings are saved on the server. Pairing is managed in Studio.</p>
      </dialog>
      {calibrating && profile && <Calibration profile={profile} bounds={bounds} fill={fill}
        onChoose={next => { save({ fill: next ? 'screen' : 'profile' }); setCalibrating(false) }} onClose={() => setCalibrating(false)} />}
    </main>
  </DisplaySurface>
}

function Viewport({ profile, bounds, mismatch, fill, children }: {
  profile: GridProfile; bounds: { width: number; height: number }; mismatch: boolean; fill: boolean; children: React.ReactNode
}) {
  // The grid never grows past its profile unless calibration chose to fill the screen.
  const fit = Math.min(bounds.width / profile.widthCssPx, bounds.height / profile.heightCssPx)
  const scale = fill ? fit : Math.min(1, fit)
  return <div className="react-display-viewport" data-mismatch={mismatch || undefined}
    style={{ width: profile.widthCssPx * scale, height: profile.heightCssPx * scale }}>
    <div style={{ transformOrigin: 'top left', transform: `scale(${scale})` }}>{children}</div>
  </div>
}

/** Calibrate screen (R15): corner marks and the grid over the whole screen, then keep the profile or fill this screen. */
function Calibration({ profile, bounds, fill, onChoose, onClose }: {
  profile: GridProfile; bounds: { width: number; height: number }; fill: boolean
  onChoose: (fill: boolean) => void; onClose: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  const cell = { width: bounds.width / profile.cols, height: bounds.height / profile.rows }
  return <dialog ref={dialog} className="react-display-calibration" aria-labelledby="react-display-calibration-title" onClose={onClose}
    style={{ backgroundSize: `${cell.width}px ${cell.height}px` }}>
    {['top-left', 'top-right', 'bottom-left', 'bottom-right'].map(corner => <span key={corner} aria-hidden className="react-display-corner" data-corner={corner} />)}
    <section>
      <p className="react-display-eyebrow">Calibrate screen</p>
      <h2 id="react-display-calibration-title">Check the edges</h2>
      <p>All four corner marks should be fully visible, with the grid filling the screen.</p>
      <div className="react-display-settings-actions">
        <button type="button" aria-pressed={fill} onClick={() => onChoose(true)}>Use this size</button>
        <button type="button" aria-pressed={!fill} onClick={() => onChoose(false)}>Keep profile</button>
      </div>
      <p className="react-display-note">Profile {profile.widthCssPx} × {profile.heightCssPx} · {profile.cols} × {profile.rows} · measured {bounds.width} × {bounds.height}</p>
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
