// Haku's real display, drawn from each widget's own sample data. Controls work: what they send is applied to the sample
// reports here instead of going to a server.
import {
  createContext,
  memo,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from 'react'
import { gridPitch, type GridProfile } from '@haku/contracts'
import { previewData, standardRegistry, widgetFootprintSizes } from '@haku/contracts/widgets'
import {
  DisplayBackground,
  DisplayGrid,
  DisplaySurface,
  StyledSurface,
  defaultDisplayStyle,
  registerIcons,
  type DisplayStyle,
} from '@haku/renderer-react'
import { Widget, previewResources, widgetBackground } from '@haku/renderer-react/widgets'
import { WidgetBackgroundLayer } from '@haku/renderer-react'
import { assetSource } from '@haku/browser/sample-pictures'
import '@haku/renderer-react/style.css'
import '@haku/renderer-react/widgets.css'
import { slotTexts } from '@haku/browser/widget-runtime'
import icons from './generated/icons.json'
import { act } from './provider'

registerIcons(icons as never)

const pic = (name: string) => '/pics/' + name + '.webp'
/** Classic films, all in the public domain, in place of the made-up ones in the widgets' sample data. */
const films: [picture: string, title: string, year: number][] = [
  ['metropolis', 'Metropolis', 1927],
  ['gold-rush', 'The Gold Rush', 1925],
  ['phantom', 'The Phantom of the Opera', 1925],
  ['the-kid', 'The Kid', 1921],
  ['general', 'The General', 1926],
  ['safety-last', 'Safety Last!', 1923],
  ['caligari', 'The Cabinet of Dr. Caligari', 1920],
  ['sherlock-jr', 'Sherlock Jr.', 1924],
]
const filmOf = (id: unknown) => {
  const demo = /^demo\.picture\.(\d+)$/.exec(String(id))
  return demo ? films[(Number(demo[1]) - 1) % films.length] : undefined
}
function useFilms(value: any): void {
  if (!value || typeof value !== 'object') return
  const film = filmOf(value.poster ?? value.still)
  if (film && typeof value.title === 'string') {
    value.title = film[1]
    if (typeof value.detail === 'string')
      value.detail = /^(\d{4}|Season \d+)$/.test(value.detail)
        ? String(film[2])
        : value.detail
            .replace(/^S\d+ E\d+$/, 'Movie')
            .replace(/^S\d+ E\d+ · /, '')
            .replace(/^Seasons? .*$/, 'Movie · ' + film[2])
            .replace(/\b20\d\d\b/, String(film[2]))
    if (typeof value.how === 'string') value.how = value.how.replace(/^S\d+ E\d+ · /, '')
    if (value.left === 'Next episode') Object.assign(value, { left: '1 h 2 min left', percent: 22 })
  }
  Object.values(value).forEach(useFilms)
}
export type WidgetData = { widgets: object; capabilities: object; icons: object }
const drawn = new Map<string, any>()
/** The widgets that can be drawn, by key. Each page adds the ones it shows. */
export const manifests: Record<string, any> = {}
const registry: Record<string, unknown> = { ...standardRegistry }
export function addWidgets({ widgets, capabilities, icons }: WidgetData) {
  registerIcons(icons as never)
  Object.assign(registry, capabilities)
  for (const [key, widget] of Object.entries(widgets)) {
    if (manifests[key] === widget) continue
    useFilms(widget.preview)
    // A newer release of it takes the place of the one from the build.
    if (manifests[key]) for (const [id, tile] of drawn) if (tile.key === key) drawn.delete(id)
    manifests[key] = widget
  }
}
/** 'lamp' is haku.lamp, and '~plex.recent' is satorusaka.plex.recent. A name with an owner is a whole key. */
export const keyOf = (w: string) =>
  w.startsWith('~') ? 'satorusaka.' + w.slice(1) : manifests[w] ? w : 'haku.' + w
export const nameOf = (key: string) => key.replace(/^satorusaka\./, '~').replace(/^haku\./, '')
export function asset(id: unknown) {
  const name = String(id)
  if (name.startsWith('pic:')) return pic(name.slice(4))
  const film = filmOf(name)
  if (film) return pic('film-' + film[0])
  return assetSource(id)
}

/** What a Full Page widget's slots can show here: Haku's own Sunset, and a room's temperature as an extension would offer it. */
function complication(name: 'sunset' | 'indoors') {
  if (name === 'sunset') return { manifest: manifests['haku.sunset'], settings: {}, resources: {} }
  const outside = manifests['haku.outside-temperature']
  return {
    manifest: { ...outside, content: { ...outside.content, icon: 'home', label: ['Indoors'], short: ['Indoors'] } },
    settings: {},
    resources: { weather: { report: { temperature: 24 }, availability: 'ready' as const } },
  }
}

export type Look = { theme: 'dark' | 'light'; surface: 'glass' | 'solid'; tinted: boolean; keyColor: string }
/** Safari, and so every browser on an iPhone or iPad, draws glass badly: demos start in Solid there. */
export const webkit = /AppleWebKit/.test(navigator.userAgent) && !/Chrome\/|Chromium\//.test(navigator.userAgent)
export const defaultLook: Look = { theme: 'dark', surface: webkit ? 'solid' : 'glass', tinted: false, keyColor: '#4cd2ab' }
export type Photo = { src: string; takenAt?: string; place?: string; album?: string }
export type Tile = {
  w: string
  at: [col: number, row: number, cols: number, rows: number]
  set?: Record<string, unknown>
  report?: Record<string, object>
  id?: string
  /** Fill it from the shared sample calendar. */ days?: boolean
  /** Complications in a Full Page widget's slots. */ slots?: Record<string, 'sunset' | 'indoors'>
}
export type PageSpec = {
  id: string
  name: string
  background: any
  photo?: Photo
  full?: Omit<Tile, 'at'>
  tiles: Tile[]
}

export const photoOf = (name: string, place: string): Photo => ({ src: pic(name), place, takenAt: '2026-04-08T18:20:00', album: 'Japan' })
export const album: Photo[] = [
  photoOf('japan-marina', 'Enoshima'),
  photoOf('japan-fuji-pagoda', 'Fujiyoshida'),
  photoOf('japan-tokyo-tower', 'Tokyo'),
  photoOf('japan-blossom', 'Shinjuku'),
  photoOf('japan-sea-cliff', 'Enoshima'),
]
export const songs = [
  {
    title: 'Moonlight Sonata',
    artist: 'Ludwig van Beethoven',
    album: 'Piano Sonata No. 14',
    artwork: 'pic:art-starry-night',
    duration: 338,
  },
  { title: 'Clair de lune', artist: 'Claude Debussy', album: 'Suite bergamasque', artwork: 'pic:12-hokusai-great-wave', duration: 301 },
  { title: 'Für Elise', artist: 'Ludwig van Beethoven', album: 'Bagatelle No. 25', artwork: 'pic:art-pearl', duration: 174 },
  { title: 'Spring', artist: 'Antonio Vivaldi', album: 'The Four Seasons', artwork: 'pic:art-almond', duration: 206 },
  { title: 'Swan Lake', artist: 'Pyotr Ilyich Tchaikovsky', album: 'Swan Lake', artwork: 'pic:art-degas', duration: 182 },
]
export const song = (index: number) => ({ player: { ...songs[index]!, app: 'Music', position: 74 } })

const calendar = () => Object.values(manifests['haku.day-timeline'].preview.reports)[0] as object
function manifestOf(tile: Omit<Tile, 'at'>, id: string) {
  const kept = drawn.get(id)
  if (kept) return kept
  const found = manifests[keyOf(tile.w)]
  if (!found) throw new Error('No widget ' + tile.w)
  const m = structuredClone(found)
  if (tile.w === 'climate') m.preview.reports.zone.current = 26.5
  if (tile.days) {
    const p = manifests['haku.day-timeline'].preview
    m.preview = { ...m.preview, at: p.at, zone: p.zone, reports: { [Object.keys(m.inputs)[0]!]: calendar() }, footprints: undefined }
  }
  if (tile.report)
    for (const reports of [m.preview.reports, ...Object.values(m.preview.footprints ?? {}).map((f: any) => f.reports)])
      if (reports)
        for (const [alias, values] of Object.entries(tile.report)) if (reports[alias]) reports[alias] = { ...reports[alias], ...values }
  drawn.set(id, m)
  return m
}

/** Sample reports as the visitor has left them, so a page keeps its state while it is swiped away. */
const held = new Map<string, any>()
const listeners = new Set<() => void>()
let version = 0
const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
const current = () => version
export const useReports = () => useSyncExternalStore(subscribe, current, current)
export const reportOf = (id: string, alias: string) => held.get(id)?.[alias]?.report
const started = Date.now()

const changed = () => {
  version++
  listeners.forEach(listener => listener())
}
function apply(id: string, resources: any, now: number, intent: any) {
  const alias = intent.input
  const change = (edit: (report: any) => void) => {
    const current = held.get(id) ?? resources,
      report = structuredClone(current[alias].report)
    edit(report)
    held.set(id, { ...current, [alias]: { ...current[alias], report } })
    changed()
  }
  if (intent.action === 'press') scenes[id]?.()
  change(report =>
    act(resources[alias].capability, {
      report,
      now,
      intent,
      later: (ms, edit) => {
        setTimeout(() => change(edit), ms)
      },
    }),
  )
}
/** Changes a sample report from the site itself, such as a slider beside the widget. */
export function setReport(id: string, alias: string, values: object) {
  const kept = held.get(id) ?? samples.get(id)
  if (!kept) return
  held.set(id, { ...kept, [alias]: { ...kept[alias], report: { ...kept[alias].report, ...values } } })
  changed()
}
const samples = new Map<string, any>()
/** What the buttons on the Smart home page do. */
const scenes: Record<string, () => void> = {
  'home.movie': () => {
    setReport('home.lamp', 'light', { isOn: true, level: 12 })
    setReport('home.hall', 'control', { isOn: false })
  },
  'home.night': () => {
    setReport('home.lamp', 'light', { isOn: false })
    for (const id of ['home.hall', 'home.garden', 'home.coffee']) setReport(id, 'control', { isOn: false })
  },
}

const ticking =
  /^(media|day-dial|now-playing|stacked|sweep-clock|ceramic-clock|dress-clock|duet-clock|words|rail-clock|drift-clock|~adguard-home\.protection)$/
function useWidget(tile: Omit<Tile, 'at'>, id: string, footprint: string, live: boolean) {
  const manifest = manifestOf(tile, id)
  const sample = useMemo(() => {
    const d = previewData(manifest, footprint, registry as never),
      r: any = previewResources(manifest, d, registry as never)
    if (r.player) r.player = { ...r.player, report: { ...r.player.report, positionAt: new Date(d.now).toISOString() } }
    // Every entry of a list grants its actions too, or its rows would only show.
    for (const resource of Object.values(r) as any[])
      if (Array.isArray(resource.report?.entries))
        resource.entryActions = Object.fromEntries(resource.report.entries.map((entry: any) => [entry.entry?.key, resource.actions]))
    samples.set(id, r)
    return { d, r }
  }, [manifest, footprint])
  useReports()
  const [, tick] = useState(0)
  const moves = live && ticking.test(tile.w)
  useEffect(() => {
    if (!moves) return
    const timer = setInterval(() => tick(n => n + 1), 1000)
    return () => clearInterval(timer)
  }, [moves])
  const now = ticking.test(tile.w) ? sample.d.now + Math.floor((Date.now() - started) / 1000) * 1000 : sample.d.now
  const resources = held.get(id) ?? sample.r
  return {
    manifest,
    now,
    timeZone: sample.d.timeZone,
    resources,
    settings: {
      ...sample.d.settings,
      ...('control' in manifest.settings ? { control: true } : {}),
      ...('allow' in manifest.settings ? { allow: true } : {}),
      ...tile.set,
    },
    send: async (intent: any) => apply(id, sample.r, now, intent),
  }
}

export const Active = createContext(true)
const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
export const reducedMotion = reduced
/** Sunrise and sunset on the sample's own day, as Haku works them out from the household's location. */
function sunOn(now: number, timeZone: string) {
  const local = new Date(new Date(now).toLocaleString('en-US', { timeZone })),
    midnight = Math.floor(now / 1000) * 1000 - (local.getHours() * 3600 + local.getMinutes() * 60 + local.getSeconds()) * 1000
  const at = (hours: number, minutes: number) => new Date(midnight + (hours * 60 + minutes) * 60000).toISOString(),
    rising = at(6, 58),
    setting = at(19, 1),
    past = (time: string) => Date.parse(time) <= now
  return { rising, setting, nextRising: past(rising) ? at(30, 58) : rising, nextSetting: past(setting) ? at(43, 1) : setting }
}
const envOf = (look: Look) => ({
  ...look,
  locale: 'en-GB',
  hourCycle: 'h23' as const,
  lowPower: false,
  reducedMotion: reduced,
  font: 'sans' as const,
  firstWeekday: 1,
})

export const Live = memo(function Live({
  tile,
  id,
  footprint,
  look,
  width,
  height,
  pitch,
  backdrop,
  photo,
  zoom,
  inert,
  nextPhoto,
}: {
  tile: Omit<Tile, 'at'>
  id: string
  footprint: string
  look: Look
  width: number
  height: number
  pitch?: number
  backdrop?: 'dark' | 'light'
  photo?: Photo
  zoom?: number
  inert?: boolean
  nextPhoto?: () => void
}) {
  const active = useContext(Active)
  const { manifest, now, timeZone, resources, settings, send } = useWidget(tile, id, footprint, active)
  const [step, setStep] = useState(0)
  const shown = tile.w === 'photos' && step ? album[step % album.length] : photo
  return (
    <Widget
      manifest={manifest}
      footprint={footprint}
      registry={registry as never}
      resources={resources}
      settings={settings}
      resolveAsset={asset}
      photo={shown as never}
      nextPhoto={tile.w === 'photos' && !inert ? (nextPhoto ?? (() => setStep(n => n + 1))) : undefined}
      onIntent={inert ? undefined : send}
      {...(tile.slots
        ? {
            complications: slotTexts(
              Object.fromEntries(Object.entries(tile.slots).map(([slot, name]) => [slot, complication(name)])) as never,
              { now, timeZone, locale: 'en-GB', hourCycle: 'h23', sun: sunOn(now, timeZone) },
            ),
          }
        : {})}
      env={{
        ...envOf(look),
        backdrop: backdrop ?? look.theme,
        width,
        height,
        ...(pitch ? { pitch } : {}),
        zoom: zoom ?? pitch! / 0.8,
        now,
        timeZone,
        active,
        ...(tile.w === 'day-dial' ? { sun: sunOn(now, timeZone) } : {}),
      }}
    />
  )
})

const styleOf = (look: Look): DisplayStyle => ({
  ...defaultDisplayStyle,
  appearance: look.theme,
  surface: look.surface,
  keyColor: look.keyColor,
  rendering: look.tinted ? 'tinted' : 'fullColor',
})
const profileOf = (cols: number, rows: number, width: number, pad: number) => {
  const pitch = (width - 2 * pad + 8) / cols
  return {
    profile: {
      cols,
      rows,
      widthCssPx: width,
      heightCssPx: Math.round(rows * pitch + 2 * pad - 8),
      paddingCssPx: pad,
      gapCssPx: 8,
      zoom: 100,
    } as unknown as GridProfile,
    pitch,
  }
}
export const heightFor = (cols: number, rows: number, width: number, pad: number) => profileOf(cols, rows, width, pad).profile.heightCssPx

/** A page of tiles at a given width, with nothing painted behind it. */
export function Tiles({
  page,
  tiles,
  cols,
  rows,
  look,
  width,
  pad = 0,
  inert,
  tone,
  behind,
}: {
  page: Pick<PageSpec, 'id' | 'name' | 'background' | 'photo'>
  tiles: Tile[]
  cols: number
  rows: number
  look: Look
  width: number
  pad?: number
  inert?: boolean
  tone?: 'dark' | 'light'
  /** The page's background is already drawn behind the tiles. */ behind?: boolean
}) {
  const { profile, pitch } = profileOf(cols, rows, width, pad)
  const named = tiles.map((tile, i) => ({ ...tile, id: page.id + '.' + (tile.id ?? tile.w + i) }))
  const layout = {
    type: 'grid' as const,
    placements: named.map(({ id, at: [col, row, c, r] }) => ({ instanceId: id, col, row, cols: c, rows: r })),
  }
  const doc = {
    id: page.id,
    name: page.name,
    background: page.background,
    layouts: { landscape: layout },
    widgets: named.map(({ id }) => ({ id, definitionId: '', settings: {}, bindings: {} })),
  } as never
  return (
    <DisplaySurface style={{ ...styleOf(look), cellPitch: gridPitch(profile) }}>
      <DisplayGrid
        page={doc}
        layout={layout as never}
        profile={profile}
        transparent
        background={behind ? null : page.background}
        backdrop={page.background}
        photo={page.photo as never}
        renderWidget={(w: any, r: number, c: number) => {
          const tile = named.find(t => t.id === w.id)!
          return (
            <Live
              tile={tile}
              id={tile.id}
              footprint={c + 'x' + r}
              look={look}
              width={c * pitch - 8}
              height={r * pitch - 8}
              pitch={pitch}
              backdrop={tone ?? (page.photo ? 'dark' : look.theme)}
              inert={inert}
              photo={page.photo}
            />
          )
        }}
      />
    </DisplaySurface>
  )
}

/** A Full Page widget at a given size. */
export function FullPage({
  tile,
  id,
  look,
  width,
  height,
  zoom,
  photo,
  inert,
  nextPhoto,
}: {
  tile: Omit<Tile, 'at'>
  id: string
  look: Look
  width: number
  height: number
  zoom: number
  photo?: Photo
  inert?: boolean
  nextPhoto?: () => void
}) {
  return (
    <DisplaySurface style={styleOf(look)}>
      <div style={{ width, height, position: 'relative' }}>
        <Live
          tile={tile}
          id={id}
          footprint="page"
          look={look}
          width={width}
          height={height}
          zoom={zoom}
          photo={photo}
          inert={inert}
          nextPhoto={nextPhoto}
        />
      </div>
    </DisplaySurface>
  )
}
export function FullPageBackground({
  tile,
  id,
  look,
  width,
  height,
  zoom,
  photo,
  paused,
  page,
}: {
  tile: Omit<Tile, 'at'>
  id: string
  look: Look
  width: number
  height: number
  zoom: number
  photo?: Photo
  paused?: boolean
  /** The background of the page it is on, for a widget that brings none. */ page?: PageSpec['background']
}) {
  const { manifest, resources, settings } = useWidget(tile, id, 'page', false)
  const background = widgetBackground({
    manifest,
    resources,
    settings,
    env: { width, height, zoom },
    photo: photo as never,
    resolveAsset: asset,
  })
  if (!background && page) return <PageBackground page={{ background: page }} look={look} width={width} height={height} paused={paused} still={paused} />
  return (
    <DisplaySurface style={styleOf(look)}>
      <div style={{ width, height, position: 'relative', overflow: 'hidden' }}>
        {background && (
          <StyledSurface style={styleOf(look)}>
            <WidgetBackgroundLayer background={background} paused={paused} />
          </StyledSurface>
        )}
      </div>
    </DisplaySurface>
  )
}
export function PageBackground({
  page,
  look,
  width,
  height,
  paused,
  still,
}: {
  page: Pick<PageSpec, 'background' | 'photo'>
  look: Look
  width: number
  height: number
  paused?: boolean
  /** Shows a picture of a shader: many pages with the same one share it. */ still?: boolean
}) {
  return (
    <DisplaySurface style={styleOf(look)}>
      <div style={{ width, height, position: 'relative', overflow: 'hidden', background: look.theme === 'dark' ? '#0b0c0e' : '#f3f5f6' }}>
        <DisplayBackground background={page.background} photo={page.photo as never} screenCssPx={{ width, height }} paused={paused} still={still} />
      </div>
    </DisplaySurface>
  )
}

/** The element's width, and whether it is near the window. */
export function useBox<T extends HTMLElement>(margin = '200px'): [RefObject<T | null>, number, boolean] {
  const ref = useRef<T>(null),
    [width, setWidth] = useState(0),
    [near, setNear] = useState(false)
  // Before the first paint, so a page that is gone back to is as long as it was and keeps its place.
  useLayoutEffect(() => {
    const node = ref.current!
    setWidth(node.clientWidth)
    const size = new ResizeObserver(() => setWidth(node.clientWidth))
    size.observe(node)
    const sight = new IntersectionObserver(([entry]) => setNear(entry!.isIntersecting), { rootMargin: margin })
    sight.observe(node)
    return () => {
      size.disconnect()
      sight.disconnect()
    }
  }, [])
  return [ref, width, near]
}
/**
 * A phone shows the same landscape display as a desktop, laid out at this width and scaled down as a whole: tiles this
 * small would otherwise reach the renderer's smallest text sizes and look different.
 */
const displayWidth = 1040
export function useDisplay(width: number, cols: number, rows: number, pad: number) {
  const laid = width > 0 && width < 640 ? displayWidth : width,
    scale = laid ? width / laid : 1
  return { width: laid, height: laid ? heightFor(cols, rows, laid, pad) : 0, scale }
}
export function Scaled({ width, height, scale, children }: { width: number; height: number; scale: number; children: ReactNode }) {
  return (
    <div className="scaled" style={{ width, height, transform: scale === 1 ? undefined : `scale(${scale})` }}>
      {children}
    </div>
  )
}
export function Bezel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={'bezel ' + className}>
      <div className="screen">{children}</div>
    </div>
  )
}
export { calendar, pic }

/** The sizes a widget comes in, smallest first, with its ranges (2x2..2x4) and lists (4x2, 6x3) spelled out. */
export function sizesOf(w: string): (readonly [cols: number, rows: number])[] {
  const layouts = manifests[keyOf(w)].layouts as { footprint: string }[],
    sizes = new Set<string>()
  for (const { footprint } of layouts) for (const { cols, rows } of widgetFootprintSizes(footprint)) sizes.add(cols + 'x' + rows)
  return [...sizes]
    .map(size => size.split('x').map(Number) as [number, number])
    .sort((a, b) => a[0] * a[1] - b[0] * b[1] || a[0] - b[0])
}
