import { assetSource } from '@haku/browser/v3'
// Only imported in the isolated v3 development mode. No pairing or live device adapter.
import { useEffect, useState, useRef, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { connect, offlineSnapshot, remember, rememberReports, withCache, fixtureEnvironment, documentClock, type Connection, type Revision } from '@haku/browser/v3'
import { WidgetV3, inspectLayout, sceneClockDemand } from '@haku/renderer-react/v3'
import '@haku/renderer-react/v3.css'

function DevelopmentDisplay() {
  const [current, setCurrent] = useState<{ session: Connection; revision: Revision }>()
  const [error, setError] = useState('')
  useEffect(() => {
    let generation = 0
    function offline() {
      generation++
      setError('Offline · Last confirmed report')
    }
    async function refresh() {
      const ticket = ++generation
      let live = false
      // A display that restarts draws its last data straight away, faded as stale, while it connects (HAK-283).
      void offlineSnapshot().catch(() => undefined).then(last => {
        if (last && !live && ticket === generation) {
          setCurrent(previous => previous ?? last)
          setError(previous => previous || 'Connecting · Last confirmed report')
        }
      })
      try {
        const session = await connect()
        const revision = await withCache(await session.active())
        live = true
        if (ticket === generation) {
          setCurrent({ session, revision })
          setError('')
        }
      } catch (e) {
        live = true
        if (ticket !== generation) return
        const last = e instanceof TypeError ? await offlineSnapshot().catch(() => undefined) : undefined
        if (ticket !== generation) return
        setCurrent(last)
        setError(last ? 'Offline · Last confirmed report' : String(e))
      }
    }
    void refresh()
    window.addEventListener('online', refresh)
    window.addEventListener('offline', offline)
    return () => {
      generation++
      window.removeEventListener('online', refresh)
      window.removeEventListener('offline', offline)
    }
  }, [])

  useEffect(() => {
    if (current && !error) void remember(current.session, current.revision).catch(() => undefined)
  }, [current, error])

  const host = useRef<HTMLDivElement>(null)
  const [failed, setFailed] = useState<Revision>()
  useEffect(() => {
    const article = host.current?.querySelector<HTMLElement>('.hv3')
    // A skeleton draws bars, not content, so fit is checked once the data is there (doc 30).
    if (!current || !article || Object.values(current.revision.resources).some(resource => resource.availability === 'loading')) return
    let live = true
    let frame = 0
    void document.fonts.ready.then(() => {
      if (live) frame = requestAnimationFrame(() => {
        if (inspectLayout(article).status !== 'ok') setFailed(current.revision)
      })
    })
    return () => { live = false; cancelAnimationFrame(frame) }
  }, [current])
  const search = new URLSearchParams(location.search)
  const live = search.get('clock') === 'live' && current !== undefined && failed !== current.revision
  // A widget that reads only date fields wakes at the household's midnight, not every minute (HAK-287).
  const zone = current ? { ...fixtureEnvironment(current.session, current.revision.footprint, search), ...current.revision.environment }.timeZone : 'UTC'
  const clock = documentClock(document, live ? sceneClockDemand(current.revision.manifest, current.revision.footprint) : undefined, zone)
  const sceneNow = useSyncExternalStore(clock.subscribe,clock.getSnapshot)

  if (!current) return <p role="status">{error || 'Loading the development revision…'}</p>
  const { session, revision } = current
  const { revisionId, digest, manifest, resources, settings, footprint } = revision
  if (failed === revision) return <p role="status">{manifest.title} · Content cannot fit this display</p>
  const env = { ...fixtureEnvironment(session, footprint, search), ...revision.environment, sceneNow }
  return <>
    <div ref={host} data-artifact={digest} data-revision={revisionId} style={{ width: env.width, height: env.height }}>
      <WidgetV3 resolveAsset={assetSource} key={revisionId} {...{ manifest, footprint, resources, settings, env }} registry={session.registry}
        onIntent={error ? undefined : async intent => {
          const { resource } = await session.send(revisionId, intent).catch(e => {
            if (e instanceof TypeError || /STALE_REVISION|ACTION_DENIED/.test(String(e))) {
              setError('Command unavailable · Refresh the development revision')
            }
            throw e
          })
          void rememberReports({ [intent.input]: resource }).catch(() => undefined)
          setCurrent(previous => previous?.session === session && previous.revision.revisionId === revisionId ? {
            session, revision: { ...previous.revision, resources: { ...previous.revision.resources, [intent.input]: resource } },
          } : previous)
        }} />
    </div>
    <small style={{ position: 'absolute', bottom: 16 }}>{error || 'Development display · Simulated data · Uncalibrated'}</small>
  </>
}

document.body.style.cssText = 'margin:0;background:#101113;color:#bbc0c7;font:14px system-ui'
const root = document.getElementById('app')!
root.style.cssText = 'display:grid;place-items:center;height:100dvh'
createRoot(root).render(<DevelopmentDisplay />)
