import { assetSource } from '@haku/browser/v3'
// Only imported in the isolated v3 development mode. No pairing or live device adapter.
import { useEffect, useState, useRef, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { connect, offlineSnapshot, remember, fixtureEnvironment, documentClock, slotContent, type Connection, type Revision } from '@haku/browser/v3'
import { WidgetV3, inspectLayout, motionLevel, sceneClockDemand } from '@haku/renderer-react/v3'
import '@haku/renderer-react/v3.css'
import { CoverLayer } from './cover-layer.tsx'
import { emptyCovers, raise, republished, tick, wake, type CoverState } from './cover-runtime.ts'

// The lab has one page. A real publication lists its pages and Home; restore falls back to Home (doc 29).
const publication = { pages: ['page'], home: 'page' }
const search = new URLSearchParams(location.search)
// ?idle=SECONDS sets the screen saver delay; the lab default is one minute.
const idleMs = Math.max(5, Number(search.get('idle') ?? 60)) * 1000

const subscribeViewport = (change: () => void) => {
  window.addEventListener('resize', change)
  return () => window.removeEventListener('resize', change)
}
// A string snapshot keeps the store stable between resizes.
const viewportSnapshot = () => window.innerWidth + 'x' + window.innerHeight
const viewportSize = (snapshot: string) => {
  const [width = 0, height = 0] = snapshot.split('x').map(Number)
  return { width, height }
}

function DevelopmentDisplay() {
  const [current, setCurrent] = useState<{ session: Connection; revision: Revision }>()
  const [saver, setSaver] = useState<Revision | null>(null)
  const [covers, setCovers] = useState<CoverState>(emptyCovers)
  const [error, setError] = useState('')
  useEffect(() => {
    let generation = 0
    function offline() {
      generation++
      setError('Offline · Last confirmed report')
    }
    async function refresh() {
      const ticket = ++generation
      try {
        const session = await connect()
        const [revision, screenSaver] = await Promise.all([session.active(), session.screenSaver()])
        if (ticket === generation) {
          // Keep the same objects when nothing was republished, so the face and the cover don't remount.
          setCurrent(previous => previous?.revision.revisionId === revision.revisionId ? previous : { session, revision })
          setSaver(previous => previous?.revisionId === screenSaver?.revisionId ? previous : screenSaver)
          setError('')
        }
      } catch (e) {
        if (ticket !== generation) return
        const last = e instanceof TypeError ? await offlineSnapshot().catch(() => undefined) : undefined
        if (ticket !== generation) return
        setCurrent(last)
        setError(last ? 'Offline · Last confirmed report' : String(e))
      }
    }
    void refresh()
    // Publications can change while the display shows a cover; the lab checks every ten seconds.
    const poll = setInterval(() => { if (navigator.onLine) void refresh() }, 10_000)
    window.addEventListener('online', refresh)
    window.addEventListener('offline', offline)
    return () => {
      generation++
      clearInterval(poll)
      window.removeEventListener('online', refresh)
      window.removeEventListener('offline', offline)
    }
  }, [])

  useEffect(() => {
    if (current && !error) remember(current.session, current.revision)
  }, [current, error])

  // Idle opens the screen saver as the lowest cover; any touch or key restarts the wait (HAK-262).
  const lastActivity = useRef(Date.now())
  useEffect(() => {
    const active = () => { lastActivity.current = Date.now() }
    window.addEventListener('pointerdown', active, true)
    window.addEventListener('keydown', active, true)
    const timer = setInterval(() => setCovers(state => {
      const now = Date.now()
      let next = tick(state, now, publication).state
      if (!next.showing && saver && now - lastActivity.current >= idleMs)
        next = raise(next, { id: 'screen-saver', rank: 'screenSaver', at: now }, 'page', now).state
      return next
    }), 1000)
    return () => {
      clearInterval(timer)
      window.removeEventListener('pointerdown', active, true)
      window.removeEventListener('keydown', active, true)
    }
  }, [saver])
  useEffect(() => { setCovers(state => republished(state, saver !== null, Date.now(), publication).state) }, [saver])

  const host = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState<Revision>()
  useEffect(() => {
    const article = host.current?.querySelector<HTMLElement>('.hv3')
    if (!current || !article) return
    let live = true
    let frame = 0
    void document.fonts.ready.then(() => {
      if (live) frame = requestAnimationFrame(() => {
        if (inspectLayout(article).status !== 'ok') setFailed(current.revision)
      })
    })
    return () => { live = false; cancelAnimationFrame(frame) }
  }, [current])
  const live = search.get('clock') === 'live' && current !== undefined && failed !== current.revision
  // A widget that reads only date fields wakes at the household's midnight, not every minute (HAK-287).
  const zone = current ? { ...fixtureEnvironment(current.session, current.revision.footprint, search), ...current.revision.environment }.timeZone : 'UTC'
  const clock = documentClock(document, live ? sceneClockDemand(current.revision.manifest, current.revision.footprint) : undefined, zone)
  const sceneNow = useSyncExternalStore(clock.subscribe,clock.getSnapshot)
  // A page fills this window at its real size; type and spacing scale to it (doc 29).
  const viewport = useSyncExternalStore(subscribeViewport, viewportSnapshot)

  // A live clock has no time until it is subscribed; drawing before that would show the fixture time, then jump.
  const clockPending = live && sceneClockDemand(current.revision.manifest, current.revision.footprint) !== undefined && !sceneNow
  if (!current || clockPending) return <p role="status">{error || 'Loading the development revision…'}</p>
  const { session, revision } = current
  const { revisionId, digest, manifest, resources, settings, footprint } = revision
  if (failed === revision) return <p role="status">{manifest.title} · Content cannot fit this display</p>
  const env = { ...fixtureEnvironment(session, footprint, search, viewportSize(viewport)), ...revision.environment, sceneNow }
  return <>
    <div ref={host} data-artifact={digest} data-revision={revisionId} style={{ width: env.width, height: env.height }}>
      <WidgetV3 resolveAsset={assetSource} key={revisionId} {...{ manifest, footprint, resources, settings, env }} complications={slotContent(revision, env)} registry={session.registry}
        onIntent={error ? undefined : async intent => {
          const { resource } = await session.send(revisionId, intent).catch(e => {
            if (e instanceof TypeError || /STALE_REVISION|ACTION_DENIED/.test(String(e))) {
              setError('Command unavailable · Refresh the development revision')
            }
            throw e
          })
          setCurrent(previous => previous?.session === session && previous.revision.revisionId === revisionId ? {
            session, revision: { ...previous.revision, resources: { ...previous.revision.resources, [intent.input]: resource } },
          } : previous)
        }} />
    </div>
    <CoverLayer id={covers.showing?.id} motion={motionLevel(env)} onTouch={() => {
      const woken = wake(covers, Date.now(), publication)
      if (woken.consumed) { lastActivity.current = Date.now(); setCovers(woken.state) }
      return woken.consumed
    }} cover={covers.showing?.rank === 'screenSaver' && saver ? <ScreenSaver session={session} revision={saver} /> : null} />
    <small style={{ position: 'absolute', bottom: 16 }}>{error || 'Development display · Simulated data · Uncalibrated'}</small>
  </>
}

/** The published screen saver: a Full Page widget drawn ambient, with its slots filled, that takes no input. */
function ScreenSaver({ session, revision }: { session: Connection; revision: Revision }) {
  const { revisionId, manifest, resources, settings, footprint } = revision
  const env = { ...fixtureEnvironment(session, footprint, search), ...revision.environment }
  return <div data-screen-saver={revisionId} style={{ width: env.width, height: env.height }}>
    <WidgetV3 resolveAsset={assetSource} key={revisionId} {...{ manifest, footprint, resources, settings, env }} variant="ambient"
      complications={slotContent(revision, env)} registry={session.registry} />
  </div>
}

document.body.style.cssText = 'margin:0;background:#101113;color:#bbc0c7;font:14px system-ui'
const root = document.getElementById('app')!
root.style.cssText = 'display:grid;place-items:center;height:100dvh;position:relative;overflow:hidden'
createRoot(root).render(<DevelopmentDisplay />)
