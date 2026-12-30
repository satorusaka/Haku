// Covers for events on the production display (doc 29, HAK-326). The server says which events this display shows as
// covers now (snapshot `events`); the cover layer's rules (cover-runtime.ts) decide which one shows, critical first,
// and a person's dismissal is remembered here so the next snapshot doesn't bring the same occurrence back. Rotates
// arrive as navigation and never enter this layer.
import { useEffect, useRef, useState } from 'react'
import type { V1Background, V1Configuration, V1DisplayEvent, V1RuntimeWidgetState, GridProfile } from '@haku/contracts'
import { BackgroundShade, DisplayBackground, DisplayGrid, WidgetBackgroundLayer, type BackgroundImageUrl, type BackgroundPhoto } from '@haku/renderer-react'
import type { WidgetManifest, WidgetRegistry } from '@haku/contracts/widgets'
import type { WidgetIntent } from '@haku/renderer-react/widgets'
import { close, emptyCovers, eventSignal, raise, tick, type CoverState } from './cover-runtime.ts'
import { HandleBar } from './cover-layer.tsx'
import { fullPageBackground, DisplayTile, type TileHost } from './display-tile.tsx'

/** An occurrence across snapshots: the same id and start. */
const occurrence = (item: V1DisplayEvent) => item.id + item.at

/**
 * The event showing as a cover now, if any, and how a person handles it. Swiping a cover away minimises it to the pill
 * (doc 35); swiping the pill away dismisses the occurrence. `reopen` brings either back, such as from a Media widget's
 * artwork while the same player plays.
 */
export function useEventCovers(events: readonly V1DisplayEvent[], configuration: V1Configuration | undefined) {
  const [covers, setCovers] = useState<CoverState>(emptyCovers)
  /** Occurrences a person dismissed, by id and start, so a repeat of the same one stays closed. */
  const dismissed = useRef(new Set<string>())
  /** Occurrences a person swiped away: they show as the pill until opened again. */
  const [minimised, setMinimised] = useState<ReadonlySet<string>>(() => new Set())
  /** Bumped when a dismissed occurrence comes back, so it is raised again. */
  const [revived, setRevived] = useState(0)
  const publication = { pages: configuration?.pageOrder ?? [], home: configuration?.homePageId ?? '' }
  const key = JSON.stringify(events)
  useEffect(() => {
    setCovers(state => {
      const now = Date.now()
      const ids = new Set(events.map(item => item.id))
      // An event the server no longer sends ended, or someone turned its reaction off: close it here too.
      let next = [state.showing, ...state.waiting].filter(signal => signal && !ids.has(signal.id))
        .reduce((current, signal) => close(current, signal!.id, now, publication).state, state)
      for (const item of events) {
        if (dismissed.current.has(occurrence(item))) continue
        next = raise(next, eventSignal({ ...item, dedupe: item.id, reaction: 'cover', expiresAt: item.expiresAt ? Date.parse(item.expiresAt) : undefined }), '', now).state
      }
      return next
    })
    // Forget minimised occurrences that ended.
    setMinimised(current => {
      const live = new Set(events.map(occurrence))
      return [...current].every(item => live.has(item)) ? current : new Set([...current].filter(item => live.has(item)))
    })
  }, [key, revived])
  // Lingering covers close themselves when their time is up.
  useEffect(() => {
    if (!covers.showing && !covers.waiting.length) return
    const timer = setInterval(() => setCovers(state => tick(state, Date.now(), publication).state), 1000)
    return () => clearInterval(timer)
  }, [covers.showing, covers.waiting.length])
  const showing = covers.showing ? events.find(item => item.id === covers.showing!.id) : undefined
  function dismiss(id: string) {
    const item = events.find(event => event.id === id)
    if (item) dismissed.current.add(occurrence(item))
    setCovers(state => close(state, id, Date.now(), publication).state)
  }
  function minimise(id: string) {
    const item = events.find(event => event.id === id)
    if (item) setMinimised(current => new Set(current).add(occurrence(item)))
  }
  /** Brings back the cover of `kind` for this resource, if the display has one now; undefined when it hasn't. */
  function reopen(kind: string, resourceId: string): (() => string) | undefined {
    const item = events.find(event => event.kind === kind && event.resourceId === resourceId && event.urgency !== 'critical')
    if (!item) return undefined
    const id = occurrence(item)
    return () => {
      if (dismissed.current.delete(id)) setRevived(count => count + 1)
      setMinimised(current => current.has(id) ? new Set([...current].filter(other => other !== id)) : current)
      // Above any other cover: someone asked for this one.
      setCovers(state => raise(state.showing?.id === item.id ? state : { ...state, showing: undefined, waiting: state.showing ? [state.showing, ...state.waiting] : state.waiting },
        eventSignal({ ...item, dedupe: item.id, reaction: 'cover', expiresAt: item.expiresAt ? Date.parse(item.expiresAt) : undefined }), '', Date.now()).state)
      return id
    }
  }
  return { showing, dismiss, minimise, minimised: showing ? minimised.has(occurrence(showing)) : false, reopen }
}

/**
 * One event's cover: the published cover page's widget, with its presenting input filled by the server from the
 * event's resource, or the plain built-in cover when no cover page presents the kind. A critical cover has no handle
 * bar: it stays until its integration resolves it.
 */
export function EventCover({ event, configuration, packages, registry, frames, profile, profileFor, host, returnTo, background, photoFor, imageUrl, resting = false, onDismiss, onIntent }: {
  event: V1DisplayEvent
  configuration: V1Configuration
  packages: ReadonlyMap<string, WidgetManifest>
  registry: WidgetRegistry | undefined
  frames: Map<string, V1RuntimeWidgetState>
  /** The display's calibrated profile, whose size background images are asked for at. */
  profile: GridProfile
  /** What a page is drawn on: a cover page fills the screen at its own zoom (HAK-758). */
  profileFor: (page: V1Configuration['pages'][number]) => GridProfile
  host: TileHost
  returnTo: string
  /** The display's background, shown under a cover page without its own (doc 35). */
  background: V1Background | null
  /** The photo a Photos background shows now: a page's by its id, the display's own by ''. */
  photoFor?: (owner: string) => BackgroundPhoto | undefined
  imageUrl?: BackgroundImageUrl
  /** Nobody is using the display: the cover draws its widget's ambient variant until the first touch (doc 35). */
  resting?: boolean
  onDismiss: () => void
  onIntent?: (instanceId: string, intent: WidgetIntent) => Promise<void>
}) {
  const critical = event.urgency === 'critical'
  const handle = critical ? null : <HandleBar onClose={onDismiss} />
  const endsAt = event.expiresAt ? Date.parse(event.expiresAt) : undefined
  const page = event.pageId ? configuration.pages.find(item => item.id === event.pageId) : undefined
  const widget = page?.fullPage ? page.widgets.find(item => item.id === page.fullPage!.instanceId) : undefined
  const manifest = widget && packages.get(widget.definitionId)
  if (!widget || !manifest || !registry) return <>
    <section className="plain-cover" data-critical={critical || undefined} role={critical ? 'alertdialog' : 'dialog'} aria-label={event.title}>
      <p className="plain-cover-kind">{event.title}</p>
      <h1>{event.source}</h1>
      {critical && <p className="plain-cover-detail">Check the {event.source.toLowerCase()} now.</p>}
      {endsAt !== undefined && <p>Back to {returnTo} soon</p>}
    </section>
    {handle}
  </>
  const drawn = profileFor(page!)
  const own = fullPageBackground(manifest, widget, frames.get(widget.id), drawn, photoFor?.(widget.id))
  const shown = page!.background ?? background
  const photo = photoFor?.(page!.background ? page!.id : '')
  return <>
    {/* Doc 35: a cover page is a page, so it has a background: what the widget asks for, else the page's, else
        the display's, whose tone the widget takes. Both it and the widget fill the cover layer, also on a screen of another
        size than the calibrated one (HAK-753, HAK-758). */}
    <div className="react-display-cover" data-cover-page={page!.id}>
      {own ? <WidgetBackgroundLayer background={own} />
        : <>
          <DisplayBackground background={shown} screenCssPx={{ width: profile.widthCssPx, height: profile.heightCssPx }} imageUrl={imageUrl} photo={photo} />
          <BackgroundShade background={shown} imageUrl={imageUrl} photo={photo} />
        </>}
      <DisplayGrid page={page!} layout={undefined} profile={drawn} background={null} backdrop={shown} transparent
        widgetBackground={own} imageUrl={imageUrl} photo={photo}
        renderWidget={() => <DisplayTile widget={widget} manifest={manifest} photo={photoFor?.(widget.id)} registry={registry} profile={drawn} cols={0} rows={0} state={frames.get(widget.id)}
          host={host} ambient={resting && !critical} live onIntent={onIntent && (intent => onIntent(widget.id, intent))}
          cover={{ event: { kind: event.kind, title: event.title, at: event.at, source: event.source }, endsAt, returnTo, onDismiss }} />} />
    </div>
    {handle}
  </>
}
