// One placed widget on the production Display, drawn by the renderer (HAK-323, doc 33 §B). The page grid, paging,
// backgrounds and settings stay the Display's own; each grid cell hosts a Widget with the household's formats, the
// display's appearance, `$sun` from the week's sun table, and history and calendar ranges read on request.
import { memo, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { documentClock } from '@haku/browser/widget-lab'
import { boundIds, calendarRangeFor, displayPaths, historyFreshUntil, readAgainMs, readCalendarRange, readHistory, readsOnRequest, readsWithSettings, readWithSettings, serverAsset, settingsReportMs, slotTexts, widgetResources, type RuntimeResource, type SlotFill } from '@haku/browser/widget-runtime'
import { gridPitch, gridRect, type GridProfile, type V1RuntimeWidgetState } from '@haku/contracts'
import { civilDateOf, sunAt, widgetGridScale, widgetPageSize, type WidgetManifest, type WidgetRegistry, type WidgetSunDay } from '@haku/contracts/widgets'
import { useDisplayStyle, usePagePhoto, type DisplayWidget } from '@haku/renderer-react'
import { CannotShowTile, Widget, sceneClockDemand, widgetBackground, type WidgetCoverContext, type WidgetEnvironment, type WidgetIntent, type WidgetPhoto } from '@haku/renderer-react/widgets'

/** What every tile on the display shares: the household's formats and sun table, the clock, and the display settings. */
export type TileHost = {
  locale: string
  timeZone: string
  hourCycle: 'h12' | 'h23'
  firstWeekday: number
  units: 'auto' | 'metric' | 'imperial'
  sun: readonly WidgetSunDay[] | undefined
  /** The display's minute clock, for ordinary formatting ("Updated 5 min ago", today's date). */
  now: number
  reducedMotion: boolean
}

/** History refreshes at its report's freshUntil (at least every 30 s apart); calendar ranges every five minutes. */
const calendarRefreshMs = 5 * 60_000
const historyFallbackMs = 60_000

/**
 * The history and calendar range inputs of one placed widget, read from the display routes. A failed refresh keeps
 * the last report, faded as stale. A calendar range follows the household's date, so it reads again after midnight.
 * An input bound to several calendars reads them in one request (HAK-353). An input that passes settings (HAK-723) reads
 * again when its resource reports anew, or after a minute.
 */
function useRequested(manifest: WidgetManifest, widget: DisplayWidget, host: Pick<TileHost, 'timeZone' | 'firstWeekday' | 'now'>, live: boolean,
  state: V1RuntimeWidgetState | undefined, footprint?: string) {
  const names = state?.entries ?? {}
  const [requested, setRequested] = useState<Record<string, RuntimeResource>>({})
  const keys = Object.keys(manifest.inputs).filter(key => (readsOnRequest(manifest, key) || readsWithSettings(manifest, key)) && boundIds(widget.bindings[key]).length > 0)
  const day = civilDateOf(host.now, host.timeZone)
  const reported = (key: string) => readsWithSettings(manifest, key) ? state?.inputs[key]?.receivedAt : undefined
  const signature = JSON.stringify([keys.map(key => [key, widget.bindings[key], names[key], reported(key)]), widget.settings, host.timeZone, host.firstWeekday, day, live, footprint])
  useEffect(() => {
    if (!keys.length || !live) return
    const abort = new AbortController()
    let timer: number | undefined
    async function read() {
      const now = Date.now()
      let next = calendarRefreshMs
      const entries = await Promise.all(keys.map(async (key): Promise<[string, RuntimeResource]> => {
        const ids = boundIds(widget.bindings[key])
        if (readsWithSettings(manifest, key)) {
          next = Math.min(next, settingsReportMs)
          return [key, await readWithSettings(displayPaths, manifest, key, ids[0]!, widget.settings, abort.signal)]
        }
        if (manifest.inputs[key]!.history) {
          // A list input reads each entry's history, named as the snapshot names them (HAK-481).
          const resource = await readHistory(displayPaths, manifest, key, ids, abort.signal, names[key], { footprint, settings: widget.settings })
          const freshUntil = historyFreshUntil(resource)
          next = Math.min(next, Number.isFinite(freshUntil) ? Math.max(30_000, freshUntil - now) : historyFallbackMs)
          return [key, resource]
        }
        const range = calendarRangeFor(manifest, key, widget.settings, now, host.timeZone, host.firstWeekday)
        if (!range) return [key, { id: ids.join(','), label: '', capability: manifest.inputs[key]!.capability, report: null, availability: 'unavailable', actions: [], complete: false }]
        return [key, await readCalendarRange(displayPaths, manifest, key, ids, range, abort.signal)]
      }))
      if (abort.signal.aborted) return
      if (entries.some(([key, resource]) => !manifest.inputs[key]!.history && resource.availability === 'unavailable')) next = Math.min(next, readAgainMs)
      setRequested(previous => Object.fromEntries(entries.map(([key, resource]) => {
        const last = previous[key]
        return [key, resource.availability === 'unavailable' && last?.report && last.id === resource.id ? { ...last, availability: 'stale' as const } : resource]
      })))
      timer = window.setTimeout(() => void read().catch(() => undefined), next)
    }
    void read().catch(() => undefined)
    return () => { abort.abort(); window.clearTimeout(timer) }
    // The signature covers the bindings, settings, zone, week start and date the reads depend on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, manifest])
  return requested
}

/**
 * A widget in its grid cell. `state` is the widget's live input states (already faded and without actions while
 * the display reconnects); `onIntent` is left out when commands can't go out.
 */
export const DisplayTile = memo(function DisplayTile({ widget, manifest, registry, profile, cols, rows, state, host, ambient, live, onIntent, slots, cover, openCover, photo, nextPhoto }: {
  widget: DisplayWidget
  manifest: WidgetManifest
  registry: WidgetRegistry
  profile: GridProfile
  cols: number
  rows: number
  state: V1RuntimeWidgetState | undefined
  host: TileHost
  ambient: boolean
  /** Connected: history and calendar ranges are read only then. */
  live: boolean
  onIntent?: (intent: WidgetIntent) => Promise<void>
  /** A Full Page widget's filled slots (doc 29). */
  slots?: Record<string, SlotFill>
  /** Set when the widget shows as a cover (HAK-326): its event, countdown and Dismiss. */
  cover?: WidgetCoverContext
  /** The photo its photos setting shows now (HAK-548). */
  photo?: WidgetPhoto
  /** Shows the next of its photos, while it has more than one (HAK-566). */
  nextPhoto?: () => void
  /** What tapping an `opensCover` node does: the display's cover of `kind` for this resource, while it has one. */
  openCover?: (kind: string, resourceId: string) => (() => void) | undefined
}) {
  const style = useDisplayStyle()
  const pagePhoto = usePagePhoto()
  // 0×0 is a Full Page widget (doc 29): it fills the screen at real size and picks its page layout by size class (doc 32).
  const page = cols === 0
  const footprint = page ? 'page' : `${cols}x${rows}`
  const requested = useRequested(manifest, widget, host, live, state, footprint)
  // An unbound optional calendar draws its dates with no events (HAK-353); it follows the household's date.
  const day = civilDateOf(host.now, host.timeZone)
  const resources = useMemo(() => widgetResources(manifest, state, widget.bindings, requested,
    { settings: widget.settings, now: host.now, timeZone: host.timeZone, firstWeekday: host.firstWeekday }),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [manifest, state, widget.bindings, widget.settings, requested, day, host.timeZone, host.firstWeekday])
  const variant = ambient ? 'ambient' as const : 'interactive' as const
  const orientation = profile.widthCssPx >= profile.heightCssPx ? 'landscape' as const : 'portrait' as const
  // A widget that draws the time wakes each minute; one that only shows the date, at the household's midnight (HAK-287).
  const displayZoom = profile.zoom ?? 100
  const pageSize = page ? widgetPageSize(profile.widthCssPx, profile.heightCssPx, displayZoom) : undefined
  const clock = documentClock(document, sceneClockDemand(manifest, footprint, variant, orientation, pageSize), host.timeZone)
  const sceneNow = useSyncExternalStore(clock.subscribe, clock.getSnapshot)
  const { width, height } = page ? { width: profile.widthCssPx, height: profile.heightCssPx } : gridRect(profile, { col: 0, row: 0, cols, rows })
  const sun = host.sun?.length ? sunAt(host.sun, host.now, host.timeZone) : undefined
  const env: Partial<WidgetEnvironment> = {
    pitch: gridPitch(profile), width, height, zoom: page ? displayZoom : widgetGridScale(profile), orientation, ...(pageSize ? { pageSize } : {}),
    locale: host.locale, timeZone: host.timeZone, hourCycle: host.hourCycle, firstWeekday: host.firstWeekday, units: host.units,
    now: host.now, ...(sceneNow ? { sceneNow } : {}),
    theme: style.appearance, backdrop: style.backdrop ?? style.appearance, tinted: style.rendering === 'tinted',
    surface: style.surface, cornerScale: style.cornerScale, keyColor: style.keyColor,
    font: 'sans', lowPower: style.lowPower, reducedMotion: host.reducedMotion, direction: 'ltr', active: true,
    ...(sun ? { sun } : {}),
  }
  const complications = slots && Object.keys(slots).length
    ? slotTexts(slots, { now: sceneNow ?? host.now, locale: host.locale, timeZone: host.timeZone, hourCycle: host.hourCycle, ...(sun ? { sun } : {}) }) : undefined
  const opener = openCover && ((event: string, input: string) => {
    const bound = widget.bindings[input]
    return typeof bound === 'string' ? openCover(event, bound) : undefined
  })
  // Pictures come from this server only, such as media artwork at its runtime path (HAK-132).
  return <Widget manifest={manifest} footprint={footprint} resources={resources} registry={registry} settings={widget.settings}
    resolveAsset={serverAsset} photo={photo} nextPhoto={nextPhoto} backgroundPhoto={pagePhoto} env={env} variant={variant} onIntent={onIntent} {...(complications ? { complications } : {})} {...(cover ? { cover } : {})} {...(opener ? { openCover: opener } : {})} />
}, sameTile)

/** The tile of a widget this display can't draw, such as one built for a newer Haku. Its name comes from `undrawnName`. */
export function UndrawnTile({ name, profile, cols, rows, host }: { name: string; profile: GridProfile; cols: number; rows: number; host: TileHost }) {
  const style = useDisplayStyle()
  const page = cols === 0
  const { width, height } = page ? { width: profile.widthCssPx, height: profile.heightCssPx } : gridRect(profile, { col: 0, row: 0, cols, rows })
  return <CannotShowTile title={name} footprint={page ? 'page' : `${cols}x${rows}`} env={{
    width, height, zoom: page ? profile.zoom ?? 100 : widgetGridScale(profile), locale: host.locale,
    theme: style.appearance, backdrop: style.backdrop ?? style.appearance, tinted: style.rendering === 'tinted',
    surface: style.surface, cornerScale: style.cornerScale, keyColor: style.keyColor, lowPower: style.lowPower, reducedMotion: host.reducedMotion,
  }} />
}

/** The background a Full Page widget asks for (HAK-569), from the reports its tile draws; undefined shows the page's. */
export function fullPageBackground(manifest: WidgetManifest, widget: DisplayWidget, state: V1RuntimeWidgetState | undefined, profile: GridProfile, photo?: WidgetPhoto) {
  return widgetBackground({ manifest, resources: widgetResources(manifest, state, widget.bindings), settings: widget.settings, photo, resolveAsset: serverAsset,
    env: { width: profile.widthCssPx, height: profile.heightCssPx, zoom: profile.zoom ?? 100 } })
}

/**
 * A widget state as the tile draws it. The server re-sends every input on a heartbeat with only `receivedAt` moved; a
 * ready input never shows that time (it only appears as "updated …" once the input is stale or unavailable, and that
 * change of availability always redraws the tile with the newest state). So it is left out for ready inputs, and a
 * heartbeat doesn't redraw every tile on the display (17 of 23 on the kiosk, every 20 s).
 */
export function drawnState(state: V1RuntimeWidgetState | undefined) {
  if (!state) return state
  return { ...state, inputs: Object.fromEntries(Object.entries(state.inputs).map(([key, input]) =>
    [key, input.availability === 'ready' ? { ...input, receivedAt: null } : input])) }
}

type Compared = { state: V1RuntimeWidgetState | undefined } & Record<string, unknown>
function sameTile(before: Compared, after: Compared) {
  for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (key === 'state' || Object.is(before[key], after[key])) continue
    return false
  }
  return before.state === after.state || JSON.stringify(drawnState(before.state)) === JSON.stringify(drawnState(after.state))
}
