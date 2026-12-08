// /display/fixture?fans&theme=solid-dark draws the Fan widget (ADR-033 amendment, fans) at each size: on with a speed and
// preset, on without speeds, off, a fan group partly on, and stale. The glyph turns while on. Long-press or tap a 2×2 for
// its More drawer: power, speed, oscillation, preset and direction.
import type { V1RuntimeWidgetState, V2WidgetPackage } from '@haku/contracts'
import { defaultDisplayStyle, StyledSurface, WidgetV2, type DisplayStyle, type DisplayWidget } from '@haku/renderer-react'
import { fan } from '@haku/sdk/builtins'
import { fixtureCapabilities, pages, type Theme } from './templates-fixture.tsx'

const pitch = { x: (800 - 24 + 8) / 10, y: (480 - 24 + 8) / 6 }
const size = (cols: number, rows: number) => ({ width: cols * pitch.x - 8, height: rows * pitch.y - 8 })
const ids = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const now = new Date('2026-12-08T19:41:00')
const supports = { speed: true, preset: true, oscillate: true, direction: true }
const spinning = {
  isOn: true, speed: 50, speedStep: 25, preset: 'Sleep', presets: ['Auto', 'Sleep', 'Breeze', 'Nature'], oscillating: true,
  direction: 'forward', directions: ['forward', 'reverse'], supports,
}
const names = ['Bedroom', 'Study', 'Lounge', 'Loft']
type Case = { title: string; value: Record<string, unknown>; stale?: boolean }
const cases: Case[] = [
  { title: '50% · Sleep', value: spinning },
  { title: 'No preset', value: { ...spinning, speed: 75, preset: null } },
  { title: 'No speeds', value: { isOn: true, speed: 100, speedStep: 1, preset: null, presets: [], oscillating: null, direction: null, directions: [],
    supports: { speed: false, preset: false, oscillate: false, direction: false } } },
  { title: 'Off', value: { ...spinning, isOn: false, speed: 0, preset: null } },
  { title: '2 of 4 on', value: { ...spinning, members: { total: 4, on: 2, items: names.map((label, index) => ({ key: `f${index}`, label, isOn: index < 2 })) } } },
  { title: 'Stale', value: spinning, stale: true },
]
const footprints = ['1x1', '2x1', '2x2', '4x1']
const actions = ['setPower', 'setSpeed', 'setPreset', 'setOscillating', 'setDirection', 'setMemberPower']

function Tile({ manifest, footprint, index, style, item }: { manifest: V2WidgetPackage; footprint: string; index: number; style: DisplayStyle; item: Case }) {
  const [cols, rows] = footprint.split('x').map(Number) as [number, number]
  const widget: DisplayWidget = { id: ids(index + 1), definitionId: ids(index + 500), settings: { label: 'Bedroom' }, bindings: { fan: ids(index + 900) } }
  const state: V1RuntimeWidgetState = {
    instanceId: widget.id,
    availableActions: actions.map(action => ({ inputKey: 'fan', action: action as 'setPower' })),
    inputs: { fan: { availability: item.stale ? 'stale' : 'ready', receivedAt: now.toISOString(), value: item.value as never } },
  }
  return <figure style={{ margin: 0 }}>
    <figcaption style={{ font: '11px ui-monospace, monospace', color: '#8a8f98', marginBottom: 4 }}>{manifest.title} {cols}×{rows} · {item.title}</figcaption>
    <div data-tile={`${footprint}:${item.title}`} style={{ position: 'relative', ...size(cols, rows) }}>
      <WidgetV2 widget={widget} manifest={manifest} cols={cols} rows={rows} style={style} state={state} now={now} locale="en-GB"
        capabilities={fixtureCapabilities} onIntent={() => {}} />
    </div>
  </figure>
}

export function FansFixture({ theme = 'solid-dark' }: { theme?: Theme }) {
  const { style: partial, page } = pages[theme]
  const style: DisplayStyle = { ...defaultDisplayStyle, ...partial }
  let index = 0
  return <StyledSurface style={style}>
    <div data-board={`fans-${theme}`} style={{ display: 'grid', gap: 20, padding: 20, width: 2000, ...page }}>
      {footprints.map(footprint => <div key={footprint} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 12 }}>
        {cases.map(item => <Tile key={item.title} manifest={fan.package} footprint={footprint} index={index++} style={style} item={item} />)}
      </div>)}
    </div>
  </StyledSurface>
}
