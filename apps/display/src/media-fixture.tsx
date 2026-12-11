// /display/fixture?mediaOptions&theme=solid-dark draws Media at each size with shuffle, repeat and "Playing from" (HA
// round-out, part 1): shuffle on with repeat off, repeat all, repeat one, a player with none of them, and the label
// turned off (the fixture turns Power button and Playing from on, which a new widget starts without). Long-press a tile, or tap More, for the drawer: power, volume, source, shuffle and repeat.
import type { V1RuntimeWidgetState, V2WidgetPackage } from '@haku/contracts'
import { defaultDisplayStyle, StyledSurface, WidgetV2, type DisplayStyle, type DisplayWidget } from '@haku/renderer-react'
import builtins from '@haku/sdk/builtins'
import { fixtureCapabilities, pages, type Theme } from './templates-fixture.tsx'

const zoom = Number(new URLSearchParams(location.search).get('zoom') ?? 100) / 100
const pitch = { x: zoom * (800 - 24 + 8) / 10, y: zoom * (480 - 24 + 8) / 6 }
const size = (cols: number, rows: number) => ({ width: cols * pitch.x - 8, height: rows * pitch.y - 8 })
const ids = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const now = new Date('2026-12-07T09:01:40Z')
const all = { play: true, pause: true, next: true, previous: true, setVolume: true, setPower: true, seek: true, shuffle: true, repeat: true, source: true }
const playing = {
  state: 'playing', isOn: true, title: 'Night Drive', artist: 'Analog Coast', album: 'Coastlines', source: 'Line-in',
  sources: ['Line-in', 'TV', 'Spotify Connect', 'AirPlay', 'Bluetooth', 'Radio'], app: 'Spotify', shuffle: true, repeat: 'off',
  repeatModes: ['off', 'all', 'one'], artwork: null, duration: 248, position: 100, positionAt: '2026-12-07T09:00:00.000Z', volume: 35, supports: all,
}
type Case = { title: string; value: Record<string, unknown>; settings?: Record<string, unknown> }
const cases: Case[] = [
  { title: 'Shuffle on', value: playing },
  { title: 'Repeat all', value: { ...playing, shuffle: false, repeat: 'all', app: null, source: 'HDMI 1' } },
  { title: 'Repeat one', value: { ...playing, repeat: 'one' } },
  { title: 'Basic player', value: { ...playing, app: null, source: null, sources: [], shuffle: null, repeat: null, repeatModes: [],
    supports: { ...all, shuffle: false, repeat: false, source: false } } },
  { title: 'Label off', value: playing, settings: { sourceLabel: false } },
  // Both options start off on a new widget.
  { title: 'Defaults', value: playing, settings: { powerButton: false, sourceLabel: false } },
]
const footprints = ['2x2', '4x1', '4x2', '4x4', '6x3', '4x6']
const actions = ['play', 'pause', 'next', 'previous', 'setVolume', 'setPower', 'seek', 'setShuffle', 'setRepeat', 'setSource']

function Tile({ manifest, footprint, index, style, item }: { manifest: V2WidgetPackage; footprint: string; index: number; style: DisplayStyle; item: Case }) {
  const [cols, rows] = footprint.split('x').map(Number) as [number, number]
  const widget: DisplayWidget = { id: ids(index + 1), definitionId: ids(index + 500), settings: { label: 'Kitchen speaker', powerButton: true, sourceLabel: true, ...item.settings }, bindings: { media: ids(index + 900) } }
  const state: V1RuntimeWidgetState = {
    instanceId: widget.id,
    availableActions: actions.map(action => ({ inputKey: 'media', action: action as 'play' })),
    inputs: { media: { availability: 'ready', receivedAt: now.toISOString(), value: item.value as never } },
  }
  return <figure style={{ margin: 0 }}>
    <figcaption style={{ font: '11px ui-monospace, monospace', color: '#8a8f98', marginBottom: 4 }}>{manifest.title} {cols}×{rows} · {item.title}</figcaption>
    <div data-tile={`${footprint}:${item.title}`} style={{ position: 'relative', ...size(cols, rows) }}>
      <WidgetV2 widget={widget} manifest={manifest} cols={cols} rows={rows} style={style} state={state} now={now} locale="en-GB"
        capabilities={fixtureCapabilities} onIntent={() => {}} />
    </div>
  </figure>
}

export function MediaFixture({ theme = 'solid-dark', only }: { theme?: Theme; only?: string }) {
  const { style: partial, page } = pages[theme]
  const style: DisplayStyle = { ...defaultDisplayStyle, ...partial, cellPitch: defaultDisplayStyle.cellPitch * zoom }
  let index = 0
  return <StyledSurface style={style}>
    <div data-board={`media-${theme}`} style={{ display: 'grid', gap: 20, padding: 20, width: 2400, ...page }}>
      {footprints.filter(footprint => !only || footprint === only).map(footprint => <div key={footprint} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 12 }}>
        {cases.map(item => <Tile key={item.title} manifest={builtins.media.package} footprint={footprint} index={index++} style={style} item={item} />)}
      </div>)}
    </div>
  </StyledSurface>
}
