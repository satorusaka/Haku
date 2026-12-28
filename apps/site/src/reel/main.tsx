// Demo reels, drawn with Haku's real widgets on the website's sample household. scripts/reel.mjs plays and films them:
// it steps the clock frame by frame, and its finger presses the widgets as a hand would.
//   /reel.html?reel=widgets   widgets on Studio's canvas, moving between four grids
//   /reel.html?reel=display   a small display, swiped through its pages
//   /reel.html?reel=charts    the chart widgets, drawing in
//   /reel.html?reel=qui       one extension's widgets, by its name in clusters.ts
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { StyledSurface, defaultDisplayStyle } from '@haku/renderer-react'
import { WidgetResize, resizeTransition } from '@haku/renderer-react/widgets'
import '@fontsource-variable/inter'
import '../coss.css'
import '../site.css'
import './reel.css'
import '../builtins-data'
import '../home-data'
import {
  Active, FullPage, FullPageBackground, Live, PageBackground, Tiles, album, defaultLook, heightFor, manifests, photoOf, setReport, song,
  type Look, type PageSpec, type Tile,
} from '../haku'
import { addWidgets, type WidgetData } from '../haku'
import { clusters, type Piece } from './clusters'
import { charts, chartColors } from './charts'
import { outcome } from './outcomes'
import { withPictures } from './pictures'
import { Pager, usePaging, useMoving, type Motion } from '../../../display/src/pager.tsx'

const query = new URLSearchParams(location.search)
const theme = (query.get('theme') ?? (query.get('reel') === 'display' ? 'dark' : 'light')) as 'dark' | 'light'
const look: Look = { ...defaultLook, theme, surface: (query.get('surface') ?? 'glass') as Look['surface'] }
declare global {
  interface Window {
    reel: { scene?: (n: number) => void; ready?: (n: number) => void; glow?: (colors: string[] | null) => void; readings: () => void; report: typeof setReport; outcome: typeof outcome; touch: (x: number, y: number, on: boolean, down: boolean) => void }
  }
}
window.reel = {
  report: setReport,
  outcome,
  touch: () => {},
  /** New readings on the widgets page: it warms up, and today's energy goes on counting. */
  readings: () => {
    const history = structuredClone(manifests['haku.sensor-graph'].preview.reports.sensor),
      rise = [0.02, 0.06, 0.14, 0.27, 0.44, 0.62]
    history.samples = history.samples.map((s: any, i: number, all: any[]) => ({ ...s, value: +(s.value + (rise[i - all.length + rise.length] ?? 0)).toFixed(2) }))
    setReport('graph', 'sensor', history)
    const { meter } = structuredClone(manifests['haku.usage-bars'].preview.footprints['2x2'].reports)
    meter.buckets.at(-1).delta += 4.3
    setReport('usage', 'meter', meter)
  },
}

/** Studio's canvas: its dots on a soft light that takes the colours of what is shown. */
function Canvas({ colors, children }: { colors: string[]; children: ReactNode }) {
  return (
    <div className="reel" data-theme={theme} style={Object.fromEntries(colors.map((c, i) => ['--c' + i, c])) as CSSProperties}>
      <i className="glow g0" /><i className="glow g1" /><i className="glow g2" /><i className="glow g3" />
      <i className="dots" />
      <i className="grain" />
      {children}
      <Finger />
    </div>
  )
}
function Finger() {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    window.reel.touch = (x, y, on, down) => {
      const node = ref.current!
      node.style.translate = `${x}px ${y}px`
      node.dataset.on = String(on)
      node.dataset.down = String(down)
    }
  }, [])
  return <i ref={ref} className="finger" />
}

// ——— Widgets ———
type Placed = Tile & Partial<Piece> & { key: string; id: string }
const G = 92
const first = (run: string): Placed[] => [
  { key: 'lamp' + run, id: 'lamp' + run, w: 'lamp', at: [0, 0, 2, 4], set: { label: 'Reading lamp' }, report: { light: { isOn: true, level: 36 } } },
  { key: 'climate' + run, id: 'climate' + run, w: 'climate', at: [2, 0, 4, 2], set: { label: 'Living room' } },
  { key: 'coffee' + run, id: 'coffee' + run, w: 'icon-switch', at: [2, 2, 2, 2], set: { label: 'Coffee machine', icon: 'coffee_maker' }, report: { control: { isOn: false } } },
  { key: 'blind' + run, id: 'blind' + run, w: 'blind', at: [4, 2, 2, 2], set: { label: 'Bedroom blind' } },
]
const media = { key: 'media', id: 'media', w: 'media', report: song(4), set: { label: 'Living room' } }
const scenes: { colors: string[]; tiles: Placed[] }[] = [
  { colors: ['#ffc98f', '#8fe3cb', '#ffb0a3', '#ffe3a6'], tiles: first('') },
  {
    colors: ['#9fc3f5', '#c9b8f7', '#8fd6e8', '#f3d9b0'],
    tiles: [
      { key: 'clock', id: 'clock', w: 'sweep-clock', at: [0, 0, 2, 2] },
      { ...first('')[0]!, at: [0, 2, 2, 2] },
      { ...media, at: [2, 0, 4, 4] },
    ],
  },
  {
    colors: ['#8fe3cb', '#9fc3f5', '#b9ecae', '#a5e3f0'],
    tiles: [
      { key: 'graph', id: 'graph', w: 'sensor-graph', at: [0, 0, 4, 2] },
      { key: 'gauge', id: 'gauge', w: 'gauge', at: [4, 0, 2, 2], set: { label: 'Humidity' } },
      { key: 'usage', id: 'usage', w: 'usage-bars', at: [0, 2, 2, 2] },
      { ...media, at: [2, 2, 4, 2] },
    ],
  },
  {
    colors: ['#ffe0a0', '#d3bdf8', '#ffcb9c', '#f9b6cc'],
    tiles: [
      { key: 'todo', id: 'todo', w: 'to-do', at: [0, 0, 4, 4] },
      { key: 'weather', id: 'weather', w: 'weather', at: [4, 0, 2, 2] },
      { key: 'photos', id: 'photos', w: 'photos', at: [4, 2, 2, 2] },
    ],
  },
  { colors: ['#ffc98f', '#8fe3cb', '#ffb0a3', '#ffe3a6'], tiles: first('2') },
]
const surface = { ...defaultDisplayStyle, appearance: look.theme, surface: look.surface, keyColor: look.keyColor } as never

function Put({ tile, state }: { tile: Placed; state: 'in' | 'soon' | 'out' }) {
  const frame = useRef<HTMLDivElement>(null)
  const [c, r, w, h] = tile.at, width = w * G - 8, height = h * G - 8
  return (
    <div className="spot" data-tile={tile.id} data-state={state}
      style={{ left: c * G, top: r * G, width, height, '--glide': resizeTransition(), '--delay': (c + r) * 38 + 'ms' } as CSSProperties}>
      {tile.page ? (
        <div className="full">
          <FullPageBackground tile={tile} id={tile.id} look={look} width={width} height={height} zoom={fullZoom} />
          <div><FullPage tile={tile} id={tile.id} look={look} width={width} height={height} zoom={fullZoom} /></div>
        </div>
      ) : (
      <WidgetResize footprint={w + 'x' + h} follow={frame}>
        <Live tile={tile} id={tile.id} footprint={w + 'x' + h} look={look} width={width} height={height} pitch={G} backdrop={look.theme}
          photo={tile.w === 'photos' ? album[4] : undefined} />
      </WidgetResize>
      )}
      <div ref={frame} className="holds" />
    </div>
  )
}
function Widgets() {
  const [at, setAt] = useState(Number(query.get('scene') ?? 0)),
    [leaving, setLeaving] = useState<Placed[]>([])
  const now = useRef(at)
  useLayoutEffect(() => {
    window.reel.scene = n => {
      const next = new Set(scenes[n]!.tiles.map(t => t.key))
      setLeaving(scenes[now.current]!.tiles.filter(t => !next.has(t.key)))
      now.current = n
      setAt(n)
      setTimeout(() => setLeaving([]), 420)
    }
  }, [])
  const all = [...scenes[at]!.tiles.map(tile => ({ tile, state: 'in' as const })), ...leaving.map(tile => ({ tile, state: 'out' as const }))]
  return (
    <Canvas colors={scenes[at]!.colors}>
      <div className="board" style={{ width: 6 * G - 8, height: 4 * G - 8 }}>
        <StyledSurface style={surface}>
          {all.map(({ tile, state }) => <Put key={tile.key} tile={tile} state={state} />)}
        </StyledSurface>
      </div>
    </Canvas>
  )
}

// ——— Extensions and charts ———
/** Widgets that come in, move between a few arrangements and leave. Scene 0 is an empty canvas. */
type Show = { labels: { name: string; logo?: string }[]; labelAt: (scene: number) => number; colors: (scene: number) => string[]; grids: Record<string, Piece>[] }
function Cluster({ show }: { show: Show }) {
  const [at, setAt] = useState(Number(query.get('scene') ?? 0)),
    [soon, setSoon] = useState<Placed[]>([]),
    [leaving, setLeaving] = useState<Placed[]>([])
  const now = useRef(at)
  const placed = (n: number): Placed[] => Object.entries(show.grids[n - 1] ?? {}).map(([key, tile]) => ({ ...tile, key, id: key }))
  useLayoutEffect(() => {
    const missing = (from: number, to: number) => {
      const there = new Set(placed(to).map(t => t.key))
      return placed(from).filter(t => !there.has(t.key))
    }
    // Bars grow only on a chart that has been still for a while, so a scene's bar charts are drawn, unseen, before it comes.
    // A Full Page is too: it takes its colours from the artwork a moment after it is first drawn.
    window.reel.ready = n => {
      const growing = missing(n, now.current).filter(t => t.grow || t.page)
      // One that was here before starts from nothing again.
      for (const tile of growing) Object.entries(tile.report ?? {}).forEach(([alias, report]) => setReport(tile.id, alias, report))
      setSoon(growing)
    }
    window.reel.scene = n => {
      setLeaving(missing(now.current, n))
      const fresh = missing(n, now.current)
      now.current = n
      setSoon([])
      setAt(n)
      setTimeout(() => setLeaving([]), 420)
      for (const tile of fresh)
        if (tile.grow) setTimeout(() => Object.entries(tile.grow!).forEach(([alias, report]) => setReport(tile.id, alias, report)), 260 + (tile.at[0] + tile.at[1]) * 45)
    }
  }, [])
  // Always in the same order: React moving a tile's element would start its entrance again instead of letting it glide.
  const all = [
    ...placed(at).map(tile => ({ tile, state: 'in' as const })),
    ...soon.map(tile => ({ tile, state: 'soon' as const })),
    ...leaving.map(tile => ({ tile, state: 'out' as const })),
  ].sort((a, b) => (a.tile.key < b.tile.key ? -1 : 1))
  return (
    <Canvas colors={show.colors(at)}>
      <div className="board" style={{ width: 6 * G - 8, height: 4 * G - 8 }}>
        {show.labels.map(({ name, logo }, n) => (
          <div key={name} className="board-label" data-shown={show.labelAt(at) === n}>
            {logo ? <img src={`/logos/${logo}.png`} alt="" data-logo={logo} /> : null}
            {name}
          </div>
        ))}
        <StyledSurface style={surface}>
          {all.map(({ tile, state }) => <Put key={tile.key} tile={tile} state={state} />)}
        </StyledSurface>
      </div>
    </Canvas>
  )
}

// ——— Display ———
const cols = 8, rows = 5, pad = 14, W = 640, H = heightFor(cols, rows, W, pad), fullZoom = 74
const home = (id: string): PageSpec => ({
  id, name: 'Home', background: { type: 'shader', preset: 'meshGradient', speed: 0.6 },
  tiles: [
    { w: 'rail-clock', id: 'clock', at: [0, 0, 4, 3] },
    { w: 'lamp', id: 'lamp', at: [4, 0, 2, 3], set: { label: 'Sofa lamp' }, report: { light: { isOn: true, level: 30 } } },
    { w: 'icon-switch', id: 'coffee', at: [6, 0, 2, 2], set: { label: 'Coffee machine', icon: 'coffee_maker' }, report: { control: { isOn: false } } },
    { w: 'switch', id: 'hall', at: [6, 2, 2, 1], set: { label: 'Hallway', icon: 'lightbulb' } },
    { w: 'climate', id: 'climate', at: [0, 3, 4, 2], set: { label: 'Living room' } },
    // The last page is the first again, so its song is where it was when the film began.
    { w: 'media', id: 'media', at: [4, 3, 4, 2], report: { player: { ...song(0).player, position: id === 'home' ? 74 : 56 } } },
  ],
})
const pages: (PageSpec & { glow: string[] })[] = [
  { ...home('home'), glow: ['#1c7a62', '#2b6f8f', '#a8683a', '#14503f'] },
  {
    id: 'kitchen', name: 'Kitchen', background: { type: 'photos' }, photo: photoOf('japan-marina', 'Enoshima'),
    glow: ['#3f6f9c', '#8a6f86', '#2c5a80', '#a97c62'],
    tiles: [
      { w: 'shopping', id: 'shop', at: [0, 0, 4, 4] },
      { w: 'switch', id: 'island', at: [0, 4, 2, 1], set: { label: 'Island', icon: 'lightbulb' } },
      { w: 'switch', id: 'hood', at: [2, 4, 2, 1], set: { label: 'Extractor', icon: 'mode_fan' }, report: { control: { isOn: false } } },
      { w: 'drift-clock', id: 'clock', at: [4, 0, 4, 3] },
      { w: 'daily', id: 'daily', at: [4, 3, 4, 2] },
    ],
  },
  { id: 'music', name: 'Music', background: null, full: { w: 'now-playing', report: song(0) }, tiles: [], glow: ['#2d5794', '#a88b3a', '#1f3f73', '#4a78a8'] },
  { ...home('home2'), glow: ['#1c7a62', '#2b6f8f', '#a8683a', '#14503f'] },
]
const order = pages.map(p => p.id)
function Behind({ page, current, motion }: { page: PageSpec; current: boolean; motion: Motion }) {
  const paused = useMoving(motion) || !current
  return page.full
    ? <FullPageBackground tile={page.full} id="music.full" look={look} width={W} height={H} zoom={fullZoom} paused={paused} />
    : <PageBackground page={page} look={look} width={W} height={H} paused={paused} />
}
function Display() {
  const [at, setAt] = useState(Number(query.get('scene') ?? 0))
  const [glow, setGlow] = useState<string[] | null>(null)
  window.reel.glow = setGlow
  const { pager, motion, panes, settled, handlers } = usePaging({ order, position: at, live: true, reducedMotion: false, navigate: setAt })
  const drawn = useCallback((id: string, current: boolean) => {
    const page = pages[order.indexOf(id)]!
    return (
      <Active.Provider value={current}>
        {page.full
          ? <FullPage tile={page.full} id="music.full" look={look} width={W} height={H} zoom={fullZoom} />
          : <Tiles page={page} tiles={page.tiles} cols={cols} rows={rows} look={look} width={W} pad={pad} />}
      </Active.Provider>
    )
  }, [])
  return (
    <Canvas colors={(pages[at]!.full && glow) || pages[at]!.glow}>
      <div className="bezel tablet-frame">
        <div className="screen" style={{ width: W, height: H }}>
          <div className="fit" {...handlers}>
            <Pager ref={pager} panes={panes} order={order} motion={motion} onSettled={settled} render={drawn}
              background={(id, current) => <Behind page={pages[order.indexOf(id)]!} current={current} motion={motion} />} />
          </div>
        </div>
      </div>
    </Canvas>
  )
}

const reel = query.get('reel'),
  root = createRoot(document.getElementById('app')!)
if (reel && clusters[reel]) {
  const { from = [reel], grids, ...own } = clusters[reel]!,
    faces = clusters[reel]!.faces ?? [own],
    labels = [...new Set(faces)],
    // The empty canvas, before and after, is lit as the first arrangement is, so the film loops.
    faceAt = (n: number) => faces[(n || 1) - 1] ?? faces[0]!
  for (const slug of from) addWidgets(withPictures(slug, (await (await fetch(`/catalog/${slug}.json`)).json()) as WidgetData))
  root.render(<Cluster show={{ grids, labels, labelAt: n => (n ? labels.indexOf(faceAt(n)) : -1), colors: n => faceAt(n).hues.map(hue => `oklch(0.86 0.095 ${hue})`) }} />)
} else if (reel === 'charts') root.render(<Cluster show={{ grids: charts, labels: [], labelAt: () => -1, colors: n => chartColors[n]! }} />)
else root.render(reel === 'display' ? <Display /> : <Widgets />)
