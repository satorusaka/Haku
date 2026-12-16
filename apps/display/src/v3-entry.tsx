import { assetSource } from '@haku/browser/v3'
// Only imported in the isolated v3 development mode. No pairing or live device adapter.
import { memo, useCallback, useEffect, useState, useRef, useSyncExternalStore, type RefObject } from 'react'
import { createRoot } from 'react-dom/client'
import { connect, offlineSnapshot, remember, fixtureEnvironment, documentClock, slotContent, type Connection, type LabEvent, type Resource, type Revision } from '@haku/browser/v3'
import { WidgetV3, inspectLayout, motionLevel, sceneClockDemand } from '@haku/renderer-react/v3'
import '@haku/renderer-react/v3.css'
import { CoverLayer, HandleBar } from './cover-layer.tsx'
import { close, emptyCovers, eventSignal, raise, republished, tick, wake, type CoverState } from './cover-runtime.ts'

// The lab has one page. A real publication lists its pages and Home; restore falls back to Home (doc 29).
const publication = { pages: ['page'], home: 'page' }
const search = new URLSearchParams(location.search)
// ?idle=SECONDS sets the screen saver delay; the lab default is one minute.
const idleMs = Math.max(5, Number(search.get('idle') ?? 60)) * 1000
// ?display=living|kitchen picks which lab display this is, so it reacts only to events in its own Space (HAK-264).
const displayId = search.get('display') ?? 'living'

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
/** The window a page, screen saver or cover fills. */
const useViewport = () => viewportSize(useSyncExternalStore(subscribeViewport, viewportSnapshot))
// Polls return fresh arrays every time; keeping the old one when nothing changed keeps the page from redrawing.
const same = <T,>(previous: T, next: T) => JSON.stringify(previous) === JSON.stringify(next) ? previous : next

function DevelopmentDisplay() {
  const [current, setCurrent] = useState<{ session: Connection; revision: Revision }>()
  const [saver, setSaver] = useState<Revision | null>(null)
  const [covers, setCovers] = useState<CoverState>(emptyCovers)
  // HAK-263: published covers by event kind, live simulated events, and the resources events point at.
  const [coverRevisions, setCoverRevisions] = useState<(Revision & { event: string })[]>([])
  const [events, setEvents] = useState<LabEvent[]>([])
  const [eventResources, setEventResources] = useState<Resource[]>([])
  const dismissed = useRef(new Set<string>())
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
        const [revision, screenSaver, published] = await Promise.all([session.active(), session.screenSaver(), session.covers()])
        if (ticket === generation) {
          setCoverRevisions(previous => previous.map(item => item.revisionId).join() === published.map(item => item.revisionId).join() ? previous : published)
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

  // The lab's event source: poll every two seconds and raise each live occurrence on the cover layer. A repeat keeps
  // its id and extends the showing cover; resolving starts the kind's linger, after which the cover closes itself.
  useEffect(() => {
    const session = current?.session
    if (!session) return
    let live = true
    async function poll() {
      if (!session) return
      const [list, resources] = await Promise.all([session.events(displayId), session.resources()]).catch(() => [undefined, undefined])
      if (!live || !list || !resources) return
      setEvents(previous => same(previous, list))
      setEventResources(previous => same(previous, resources))
      setCovers(state => list.reduce((next, item) => {
        if (dismissed.current.has(item.id + item.at)) return next
        const expiresAt = item.resolvedAt ? Date.parse(item.resolvedAt) + item.lingerMs : undefined
        return raise(next, eventSignal({ ...item, reaction: item.reaction ?? 'cover', expiresAt }), 'page', Date.now()).state
      }, ended(state, list)))
    }
    // An event this display no longer lists ended, or someone turned its reaction off: close it here too.
    function ended(state: CoverState, list: LabEvent[]) {
      const ids = new Set(list.map(item => item.id))
      const gone = [state.showing, ...state.waiting].filter(signal => signal && signal.rank !== 'screenSaver' && !ids.has(signal.id))
      return gone.reduce((next, signal) => close(next, signal!.id, Date.now(), publication).state, state)
    }
    void poll()
    const timer = setInterval(poll, 2000)
    return () => { live = false; clearInterval(timer) }
  }, [current?.session])
  function dismiss(id: string) {
    const item = events.find(event => event.id === id)
    if (item) dismissed.current.add(item.id + item.at)
    lastActivity.current = Date.now()
    setCovers(state => close(state, id, Date.now(), publication).state)
  }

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
  // A command's answer replaces its input's resource; stable, so the memoized page skips cover and poll updates.
  const updateResource = useCallback((session: Connection, revisionId: string, input: string, resource: Resource) =>
    setCurrent(previous => previous?.session === session && previous.revision.revisionId === revisionId ? {
      session, revision: { ...previous.revision, resources: { ...previous.revision.resources, [input]: resource } },
    } : previous), [])

  // A live clock has no time until it is subscribed; drawing before that would show the fixture time, then jump.
  const clockPending = live && sceneClockDemand(current.revision.manifest, current.revision.footprint) !== undefined && !sceneNow
  if (!current || clockPending) return <p role="status">{error || 'Loading the development revision…'}</p>
  const { session, revision } = current
  const { manifest, footprint } = revision
  if (failed === revision) return <p role="status">{manifest.title} · Content cannot fit this display</p>
  const env = { ...fixtureEnvironment(session, footprint, search, viewportSize(viewport)), ...revision.environment, sceneNow }
  return <>
    <PageView host={host} session={session} revision={revision} sceneNow={sceneNow} viewport={viewport} offline={error !== ''} onError={setError} onResource={updateResource} />
    <CoverLayer id={covers.showing?.id} motion={motionLevel(env)} onTouch={() => {
      const woken = wake(covers, Date.now(), publication)
      if (woken.consumed) { lastActivity.current = Date.now(); setCovers(woken.state) }
      return woken.consumed
    }} standby={saver ? { id: 'screen-saver', node: <ScreenSaver session={session} revision={saver} /> } : undefined}
      cover={covers.showing && covers.showing.rank !== 'screenSaver' ? <EventCover session={session} showing={covers.showing.id} events={events}
        revisions={coverRevisions} resources={eventResources} onDismiss={dismiss} /> : null} />
    <small style={{ position: 'absolute', bottom: 16 }}>{error || 'Development display · Simulated data · Uncalibrated'}</small>
  </>
}

/**
 * The published page. Memoized: covers, events and polls change the Display's state often, and re-rendering a whole page
 * for them froze the Pi for a frame (doc 29, HAK-265).
 */
const PageView = memo(function PageView({ host, session, revision, sceneNow, viewport, offline, onError, onResource }: {
  host: RefObject<HTMLDivElement | null>; session: Connection; revision: Revision; sceneNow: number | undefined; viewport: string
  offline: boolean; onError: (message: string) => void
  onResource: (session: Connection, revisionId: string, input: string, resource: Resource) => void
}) {
  const { revisionId, digest, manifest, resources, settings, footprint } = revision
  const env = { ...fixtureEnvironment(session, footprint, search, viewportSize(viewport)), ...revision.environment, sceneNow }
  return <div ref={host} data-artifact={digest} data-revision={revisionId} style={{ width: env.width, height: env.height }}>
    <WidgetV3 resolveAsset={assetSource} key={revisionId} {...{ manifest, footprint, resources, settings, env }} complications={slotContent(revision, env)} registry={session.registry}
      onIntent={offline ? undefined : async intent => {
        const { resource } = await session.send(revisionId, intent).catch(e => {
          if (e instanceof TypeError || /STALE_REVISION|ACTION_DENIED/.test(String(e))) {
            onError('Command unavailable · Refresh the development revision')
          }
          throw e
        })
        onResource(session, revisionId, intent.input, resource)
      }} />
  </div>
})

/** The published screen saver: a Full Page widget drawn ambient, with its slots filled, that takes no input. */
const ScreenSaver = memo(function ScreenSaver({ session, revision }: { session: Connection; revision: Revision }) {
  const { revisionId, manifest, resources, settings, footprint } = revision
  const base = { ...fixtureEnvironment(session, footprint, search, useViewport()), ...revision.environment }
  // The screen saver keeps its own clock: the page's may be off (a weather page) or wake only at midnight.
  const clock = documentClock(document, search.get('clock') === 'live' ? sceneClockDemand(manifest, footprint) : undefined, base.timeZone)
  const sceneNow = useSyncExternalStore(clock.subscribe, clock.getSnapshot)
  const env = { ...base, sceneNow }
  return <div data-screen-saver={revisionId} style={{ width: env.width, height: env.height }}>
    <WidgetV3 resolveAsset={assetSource} key={revisionId} {...{ manifest, footprint, resources, settings, env }} variant="ambient"
      complications={slotContent(revision, env)} registry={session.registry} />
  </div>
})

/**
 * A cover for one event (doc 29): the published Full Page widget presenting its kind, with the presenting input filled
 * from the event's resource, or the plain built-in cover when no package presents it. Both get the system handle bar.
 */
function EventCover({ session, showing, events, revisions, resources, onDismiss }: {
  session: Connection; showing: string; events: LabEvent[]; revisions: (Revision & { event: string })[]; resources: Resource[]
  onDismiss: (id: string) => void
}) {
  const [simulated, setSimulated] = useState<Record<string, Resource>>({})
  const viewport = useViewport()
  const item = events.find(event => event.id === showing)
  if (!item) return null
  const endsAt = item.resolvedAt ? Date.parse(item.resolvedAt) + item.lingerMs : undefined
  // An alarm has no handle bar: it stays until its integration resolves it (doc 29).
  const critical = item.urgency === 'critical'
  const handle = critical ? null : <HandleBar onClose={() => onDismiss(item.id)} />
  const revision = revisions.find(cover => cover.event === item.kind)
  const resource = resources.find(entry => entry.id === item.resourceId)
  if (!revision || !resource) return <>
    <section className="plain-cover" data-critical={critical || undefined} role={critical ? 'alertdialog' : 'dialog'} aria-label={item.title}>
      <p className="plain-cover-kind">{item.title}</p>
      <h1>{item.source}</h1>
      {critical && <p className="plain-cover-detail">Check the {item.source.toLowerCase()} now.</p>}
      {endsAt !== undefined && <p>Back to Home soon</p>}
    </section>
    {handle}
  </>
  const { revisionId, manifest, settings, footprint } = revision
  const input = manifest.presents!.find(entry => entry.event === item.kind)!.input
  const env = { ...fixtureEnvironment(session, footprint, search, viewport), ...revision.environment }
  const resourcesForCover = { ...revision.resources, [input]: simulated[input] ?? resource }
  return <>
    <div data-cover-revision={revisionId} style={{ width: env.width, height: env.height }}>
      <WidgetV3 resolveAsset={assetSource} key={revisionId} {...{ manifest, footprint, settings, env }} resources={resourcesForCover}
        registry={session.registry} cover={{ event: { kind: item.kind, title: item.title, at: item.at, source: item.source }, endsAt,
          returnTo: 'Home', onDismiss: () => onDismiss(item.id) }}
        onIntent={async intent => {
          const { resource: next } = await session.send(revisionId, intent)
          setSimulated(previous => ({ ...previous, [intent.input]: next }))
        }} />
    </div>
    {handle}
  </>
}

/**
 * A cover for one event (doc 29): the published Full Page widget presenting its kind, with the presenting input filled
 * from the event's resource, or the plain built-in cover when no package presents it. Both get the system handle bar.
 */
function EventCover({ session, showing, events, revisions, resources, onDismiss }: {
  session: Connection; showing: string; events: LabEvent[]; revisions: (Revision & { event: string })[]; resources: Resource[]
  onDismiss: (id: string) => void
}) {
  const [simulated, setSimulated] = useState<Record<string, Resource>>({})
  const item = events.find(event => event.id === showing)
  if (!item) return null
  const endsAt = item.resolvedAt ? Date.parse(item.resolvedAt) + item.lingerMs : undefined
  const handle = <HandleBar onClose={() => onDismiss(item.id)} />
  const revision = revisions.find(cover => cover.event === item.kind)
  const resource = resources.find(entry => entry.id === item.resourceId)
  if (!revision || !resource) return <>
    <section className="plain-cover" role="dialog" aria-label={item.title}>
      <p className="plain-cover-kind">{item.title}</p>
      <h1>{item.source}</h1>
      {endsAt !== undefined && <p>Back to Home soon</p>}
    </section>
    {handle}
  </>
  const { revisionId, manifest, settings, footprint } = revision
  const input = manifest.presents!.find(entry => entry.event === item.kind)!.input
  const env = { ...fixtureEnvironment(session, footprint, search), ...revision.environment }
  const resourcesForCover = { ...revision.resources, [input]: simulated[input] ?? resource }
  return <>
    <div data-cover-revision={revisionId} style={{ width: env.width, height: env.height }}>
      <WidgetV3 resolveAsset={assetSource} key={revisionId} {...{ manifest, footprint, settings, env }} resources={resourcesForCover}
        registry={session.registry} cover={{ event: { kind: item.kind, title: item.title, at: item.at, source: item.source }, endsAt,
          returnTo: 'Home', onDismiss: () => onDismiss(item.id) }}
        onIntent={async intent => {
          const { resource: next } = await session.send(revisionId, intent)
          setSimulated(previous => ({ ...previous, [intent.input]: next }))
        }} />
    </div>
    {handle}
  </>
}

document.body.style.cssText = 'margin:0;background:#101113;color:#bbc0c7;font:14px system-ui'
const root = document.getElementById('app')!
root.style.cssText = 'display:grid;place-items:center;height:100dvh;position:relative;overflow:hidden'
createRoot(root).render(<DevelopmentDisplay />)
