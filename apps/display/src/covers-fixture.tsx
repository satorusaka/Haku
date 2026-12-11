// /display/fixture?covers&theme=solid-dark draws the cover widgets (Blind, Cover, Garage door) at each size in the states
// that change how they look: at rest, moving with and without a position, open for a while, and stale. It is the audit
// sheet for the Haku DS "Catalog · Controls · HA proposal" board.
import type { V1RuntimeWidgetState, V2WidgetPackage } from '@haku/contracts'
import { defaultDisplayStyle, StyledSurface, WidgetV2, type DisplayStyle, type DisplayWidget } from '@haku/renderer-react'
import { blind, cover, garage } from '@haku/sdk/builtins'
import { fixtureCapabilities, pages, type Theme } from './templates-fixture.tsx'

const zoom = Number(new URLSearchParams(location.search).get('zoom') ?? 100) / 100
const pitch = { x: zoom * (800 - 24 + 8) / 10, y: zoom * (480 - 24 + 8) / 6 }
const size = (cols: number, rows: number) => ({ width: cols * pitch.x - 8, height: rows * pitch.y - 8 })
const ids = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const now = new Date('2026-12-02T09:41:00')
const all = { open: true, close: true, stop: true, position: true }
const doors = { open: true, close: true, stop: true, position: false }
type Report = { state: string; position: number | null; since: string | null; deviceClass: string | null; supports: typeof all }
type Case = { title: string; value: Report; stale?: boolean }
const at = (state: string, position: number | null, supports = all, since: string | null = null): Report => ({ state, position, since, deviceClass: null, supports })

const rows: { built: { package: V2WidgetPackage }; footprints: string[]; label: string; cases: Case[] }[] = [
  { built: blind, footprints: ['2x2', '2x4'], label: 'Bedroom blinds', cases: [
    { title: 'Open 60%', value: at('open', 60) }, { title: 'Closing', value: at('closing', 60) }, { title: 'Open 30%', value: at('open', 30) },
    { title: 'Closed', value: at('closed', 0) }, { title: 'Stale', value: at('open', 60), stale: true },
  ] },
  { built: cover, footprints: ['2x2', '4x1'], label: 'Bedroom blinds', cases: [
    { title: '60% open', value: at('open', 60) }, { title: 'Opening', value: at('opening', 72) }, { title: 'Closing, no position', value: at('closing', null, doors) },
    { title: 'Closed', value: at('closed', 0) },
  ] },
  { built: garage, footprints: ['2x2', '4x1'], label: 'Garage', cases: [
    { title: 'Closed', value: at('closed', null, doors) }, { title: 'Opening, no position', value: at('opening', null, doors) },
    { title: 'Opening 40%', value: at('opening', 40) }, { title: 'Open 12 min', value: at('open', null, doors, new Date(now.getTime() - 12 * 60_000).toISOString()) },
  ] },
]

function Tile({ manifest, footprint, index, style, label, item }: { manifest: V2WidgetPackage; footprint: string; index: number; style: DisplayStyle; label: string; item: Case }) {
  const [cols, rows] = footprint.split('x').map(Number) as [number, number]
  const widget: DisplayWidget = { id: ids(index + 1), definitionId: ids(index + 500), settings: { label }, bindings: { cover: ids(index + 900) } }
  const state: V1RuntimeWidgetState = {
    instanceId: widget.id,
    availableActions: ['open', 'close', 'stop', 'setPosition'].map(action => ({ inputKey: 'cover', action: action as 'setPower' })),
    inputs: { cover: { availability: item.stale ? 'stale' : 'ready', receivedAt: now.toISOString(), value: item.value as never } },
  }
  return <figure style={{ margin: 0 }}>
    <figcaption style={{ font: '11px ui-monospace, monospace', color: '#8a8f98', marginBottom: 4 }}>{manifest.title} {cols}×{rows} · {item.title}</figcaption>
    <div data-tile={`${manifest.key}:${footprint}:${item.title}`} style={{ position: 'relative', ...size(cols, rows) }}>
      <WidgetV2 widget={widget} manifest={manifest} cols={cols} rows={rows} style={style} state={state} now={now} locale="en-GB"
        capabilities={fixtureCapabilities} onIntent={() => {}} />
    </div>
  </figure>
}

export function CoversFixture({ theme = 'solid-dark' }: { theme?: Theme }) {
  const { style: partial, page } = pages[theme]
  const style: DisplayStyle = { ...defaultDisplayStyle, ...partial, cellPitch: defaultDisplayStyle.cellPitch * zoom }
  let index = 0
  return <StyledSurface style={style}>
    <div data-board={`covers-${theme}`} style={{ display: 'grid', gap: 20, padding: 20, width: 1500, ...page }}>
      {rows.flatMap(row => row.footprints.map(footprint => <div key={`${row.built.package.key}-${footprint}`} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 12 }}>
        {row.cases.map(item => <Tile key={item.title} manifest={row.built.package} footprint={footprint} index={index++} style={style} label={row.label} item={item} />)}
      </div>))}
    </div>
  </StyledSurface>
}
