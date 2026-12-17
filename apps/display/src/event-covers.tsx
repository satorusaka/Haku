// Covers for events on the production display (doc 29, HAK-326). The server says which events this display shows as
// covers now (snapshot `events`); the cover layer's rules (cover-runtime.ts) decide which one shows, critical first,
// and a person's dismissal is remembered here so the next snapshot doesn't bring the same occurrence back. Rotates
// arrive as navigation and never enter this layer.
import { useEffect, useRef, useState } from 'react'
import type { V1Background, V1Configuration, V1DisplayEvent, V1RuntimeWidgetState, GridProfile } from '@haku/contracts'
import { DisplayGrid, type BackgroundImageUrl } from '@haku/renderer-react'
import type { V3Manifest, V3Registry } from '@haku/contracts/v3'
import type { V3Intent } from '@haku/renderer-react/v3'
import { close, emptyCovers, eventSignal, raise, tick, type CoverState } from './cover-runtime.ts'
import { HandleBar } from './cover-layer.tsx'
import { V3Tile, type TileHost } from './v3-tile.tsx'

/** The event showing as a cover now, if any, and how a person closes it. */
export function useEventCovers(events: readonly V1DisplayEvent[], configuration: V1Configuration | undefined) {
  const [covers, setCovers] = useState<CoverState>(emptyCovers)
  /** Occurrences a person closed, by id and start, so a repeat of the same one stays closed. */
  const dismissed = useRef(new Set<string>())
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
        if (dismissed.current.has(item.id + item.at)) continue
        next = raise(next, eventSignal({ ...item, dedupe: item.id, reaction: 'cover', expiresAt: item.expiresAt ? Date.parse(item.expiresAt) : undefined }), '', now).state
      }
      return next
    })
  }, [key])
  // Lingering covers close themselves when their time is up.
  useEffect(() => {
    if (!covers.showing && !covers.waiting.length) return
    const timer = setInterval(() => setCovers(state => tick(state, Date.now(), publication).state), 1000)
    return () => clearInterval(timer)
  }, [covers.showing, covers.waiting.length])
  const showing = covers.showing ? events.find(item => item.id === covers.showing!.id) : undefined
  function dismiss(id: string) {
    const item = events.find(event => event.id === id)
    if (item) dismissed.current.add(item.id + item.at)
    setCovers(state => close(state, id, Date.now(), publication).state)
  }
  return { showing, dismiss }
}

/**
 * One event's cover: the published cover page's widget, with its presenting input filled by the server from the
 * event's resource, or the plain built-in cover when no cover page presents the kind. A critical cover has no handle
 * bar: it stays until its integration resolves it.
 */
export function EventCover({ event, configuration, packages, registry, frames, profile, host, returnTo, background, imageUrl, resting = false, onDismiss, onIntent }: {
  event: V1DisplayEvent
  configuration: V1Configuration
  packages: Map<string, V3Manifest>
  registry: V3Registry | undefined
  frames: Map<string, V1RuntimeWidgetState>
  profile: GridProfile
  host: TileHost
  returnTo: string
  /** The display's background, shown under a cover page without its own (doc 35). */
  background: V1Background | null
  imageUrl?: BackgroundImageUrl
  /** Nobody is using the display: the cover draws its widget's ambient variant until the first touch (doc 35). */
  resting?: boolean
  onDismiss: () => void
  onIntent?: (instanceId: string, intent: V3Intent) => Promise<void>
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
  return <>
    {/* Doc 35: a cover page is a page, so the grid draws its wallpaper (the page's, else the display's) under the widget,
        and the widget takes the wallpaper's tone. A theme or own background paints over it. */}
    <div className="react-display-cover" data-cover-page={page!.id}>
      <DisplayGrid page={page!} layout={undefined} profile={profile} background={page!.background ?? background} imageUrl={imageUrl}
        renderWidget={() => <V3Tile widget={widget} manifest={manifest} registry={registry} profile={profile} cols={0} rows={0} state={frames.get(widget.id)}
          host={host} ambient={resting && !critical} live onIntent={onIntent && (intent => onIntent(widget.id, intent))}
          cover={{ event: { kind: event.kind, title: event.title, at: event.at, source: event.source }, endsAt, returnTo, onDismiss }} />} />
    </div>
    {handle}
  </>
}
