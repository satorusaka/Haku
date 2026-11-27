import { useEffect, useRef, useState, useSyncExternalStore, type PointerEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { DisplayGrid, DisplaySurface, LightWidget, PackageWidget } from '@haku/renderer-react'
import type { GridProfile, Orientation } from '@haku/contracts'
import '@haku/renderer-react/style.css'
import { createV1DisplayController } from './v1-controller.ts'
import './react-runtime.css'

const displayId = location.pathname.split('/').filter(Boolean).at(-1) ?? ''

function ReactDisplay() {
  const [controller] = useState(() => createV1DisplayController(displayId))
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot)
  const [bounds, setBounds] = useState({ width: window.innerWidth, height: window.innerHeight })
  const [banners, setBanners] = useState(false)
  const [controls, setControls] = useState(false)
  const swipe = useRef<{ x: number; y: number; id: number } | null>(null)
  const settings = useRef<HTMLDialogElement>(null)
  const controlTimer = useRef<number | undefined>(undefined)
  const [preference, setPreference] = useState<Orientation | 'auto'>(() => {
    try {
      const value = localStorage.getItem(`haku-orientation:${displayId}`)
      return value === 'portrait' || value === 'landscape' ? value : 'auto'
    } catch { return 'auto' }
  })
  useEffect(() => {
    function resize() { setBounds({ width: window.innerWidth, height: window.innerHeight }) }
    window.addEventListener('resize', resize)
    void controller.start()
    return () => {
      controller.stop()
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
      if (event.altKey || event.ctrlKey || event.metaKey || settings.current?.open) return
      const target = event.target as HTMLElement
      if (target.closest('button,input,select,a')) return
      if (event.key === 'ArrowLeft') move(-1)
      else if (event.key === 'ArrowRight') move(1)
      else if (event.key === 'Home' && config?.homePageId) controller.navigate(config.homePageId)
      else if (event.key.toLowerCase() === 's') settings.current?.showModal()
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
    if (first.y < 24 && y > 56 && Math.abs(y) > Math.abs(x)) settings.current?.showModal()
    else if (Math.abs(x) >= 56 && Math.abs(x) > Math.abs(y) * 1.4) move(x < 0 ? 1 : -1)
  }
  function changeOrientation(value: typeof preference) {
    setPreference(value)
    try { localStorage.setItem(`haku-orientation:${displayId}`, value) } catch { /* Optional preference. */ }
  }

  const statusTitle = {
    starting: 'Connecting to Haku', pairing: 'Pair this display', waiting: 'Waiting for a publication', live: 'Haku display', offline: 'Haku is offline',
  }[state.mode]
  const frames = new Map(state.snapshot?.widgets.map(widget => [widget.instanceId, widget]))
  const versions = new Map(state.snapshot?.definitions.map(version => [version.definitionId, version.package] as const))
  return <DisplaySurface>
    <main className="react-display" onPointerDown={startSwipe} onPointerUp={finishSwipe} onPointerCancel={() => { swipe.current = null }}
      onPointerMove={event => { if (event.pointerType === 'mouse' && event.clientY > bounds.height - 48) showControls() }}>
      {page && profile && layout ? <Viewport profile={profile} bounds={bounds}>
        <DisplayGrid page={page} layout={layout} profile={profile} renderWidget={(widget, rows) => {
          const live = frames.get(widget.id)
          const data = live && !state.ready ? {
            ...live, availableActions: [],
            inputs: Object.fromEntries(Object.entries(live.inputs).map(([key, input]) =>
              [key, input.availability === 'ready' ? { ...input, availability: 'stale' as const } : input])),
          } : live
          const manifest = versions.get(widget.definitionId)
          const onIntent = state.ready ? controller.command : undefined
          if (manifest?.key === 'haku.light') {
            return <LightWidget widget={widget} rows={rows} state={data} feedback={state.feedback.get(widget.id)} onIntent={onIntent} />
          }
          if (manifest) {
            const cols = layout.placements.find(item => item.instanceId === widget.id)?.cols
            return <PackageWidget widget={widget} manifest={manifest} rows={rows} cols={cols} state={data}
              feedback={state.feedback.get(widget.id)} onIntent={onIntent} />
          }
          const title = widget.settings.label
          return <article className="react-display-placeholder">{typeof title === 'string' && title ? title : 'Widget'}<small>Preview unavailable</small></article>
        }} />
      </Viewport> : <section className="react-display-message">
        <h1>{statusTitle}</h1>
        {state.mode === 'waiting' && <p>Publish a Grid page in Studio to show it here.</p>}
        {state.mode === 'pairing' && <p>Open a pairing link from Studio on this browser.</p>}
        {state.pairError && <p role="alert">{state.pairError}</p>}
        {state.mode === 'pairing' && state.token && <button type="button" disabled={state.pairing}
          onClick={() => void controller.redeem()}>{state.pairing ? 'Pairing…' : 'Confirm pairing'}</button>}
        {state.mode === 'offline' && <button type="button" onClick={() => void controller.connect()}>Retry connection</button>}
      </section>}
      {((page && !state.ready) || banners) && <div className="react-display-status" role="status">{state.status}</div>}
      <nav className="react-display-controls" data-visible={controls || !page} aria-label="Display controls" onFocus={showControls}>
        {order.length > 1 && <>
          <button type="button" disabled={index <= 0} onClick={() => move(-1)}>Previous</button>
          <button type="button" onClick={() => { controller.navigate(config?.homePageId ?? undefined); showControls() }}>Home</button>
          <button type="button" disabled={index >= order.length - 1} onClick={() => move(1)}>Next</button>
        </>}
        <button type="button" onClick={() => settings.current?.showModal()}>Settings</button>
      </nav>
      <dialog ref={settings} className="react-display-settings" aria-label="Device settings">
        <h2>Device settings</h2>
        <p>{bounds.width} × {bounds.height} CSS px · {state.cacheAvailable ? 'Offline cache available' : 'Offline cache unavailable'}</p>
        {profile && (bounds.width !== profile.widthCssPx || bounds.height !== profile.heightCssPx) &&
          <p>Calibrated for {profile.widthCssPx} × {profile.heightCssPx} CSS px.</p>}
        <label>Orientation <select value={preference} onChange={event => changeOrientation(event.target.value as typeof preference)}>
          <option value="auto">Automatic</option>
          {config?.profiles.landscape && <option value="landscape">Landscape</option>}
          {config?.profiles.portrait && <option value="portrait">Portrait</option>}
        </select></label>
        <label><input type="checkbox" checked={banners} onChange={event => setBanners(event.target.checked)} /> Show connection status</label>
        <div className="react-display-settings-actions">
          <button type="button" onClick={() => void controller.connect()}>Reconnect</button>
          <button type="button" onClick={() => settings.current?.close()}>Done</button>
        </div>
      </dialog>
    </main>
  </DisplaySurface>
}

function Viewport({ profile, bounds, children }: {
  profile: GridProfile; bounds: { width: number; height: number }; children: React.ReactNode
}) {
  const scale = Math.min(1, bounds.width / profile.widthCssPx, bounds.height / profile.heightCssPx)
  return <div className="react-display-viewport" style={{ width: profile.widthCssPx * scale, height: profile.heightCssPx * scale }}>
    <div style={{ transformOrigin: 'top left', transform: `scale(${scale})` }}>{children}</div>
  </div>
}

const root = document.getElementById('app')
if (!root) throw new Error('Display needs an app root.')
if ('serviceWorker' in navigator) void navigator.serviceWorker.register('/display/sw.js').catch(() => undefined)
createRoot(root).render(<ReactDisplay />)
