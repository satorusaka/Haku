// /display/fixture?lights&theme=solid-dark draws the Light and Warmth widgets (ADR-033 amendment, lights) at each size
// across the warmth range, in a colour, off and stale. Long-press a Light to open its More drawer. It is the audit
// sheet for the Haku DS "Catalog · Controls · HA proposal" board (Light 2×2 lit warm, Warmth 4×1).
import type { V1RuntimeWidgetState, V2WidgetPackage } from '@haku/contracts'
import { defaultDisplayStyle, StyledSurface, WidgetV2, type DisplayStyle, type DisplayWidget } from '@haku/renderer-react'
import builtins, { lamp, warmth } from '@haku/sdk/builtins'
import { fixtureCapabilities, pages, type Theme } from './templates-fixture.tsx'

const zoom = Number(new URLSearchParams(location.search).get('zoom') ?? 100) / 100
const pitch = { x: zoom * (800 - 24 + 8) / 10, y: zoom * (480 - 24 + 8) / 6 }
const size = (cols: number, rows: number) => ({ width: cols * pitch.x - 8, height: rows * pitch.y - 8 })
const ids = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const now = new Date('2026-12-07T19:41:00')
const range = { min: 2202, max: 6535 }
const effects = ['None', 'Candle', 'Fireplace', 'Party']
type Case = { title: string; value: Record<string, unknown>; stale?: boolean }
const lit = (kelvin: number | null, level = 64): Case['value'] => ({
  isOn: true, level, warmth: { kelvin, ...range }, effect: 'None', effects, supports: { level: true, warmth: true, effect: true },
})
const off: Case['value'] = { ...lit(null, 0), isOn: false, effect: null }

const cases: Case[] = [
  { title: '2700 K', value: lit(2700) }, { title: '3000 K', value: lit(3000) }, { title: '4500 K', value: lit(4500, 40) },
  { title: '6500 K', value: lit(6500, 90) }, { title: 'Colour', value: lit(null) }, { title: 'Off', value: off },
  { title: 'Stale', value: lit(3000), stale: true },
]
// Groups (ADR-033 amendment, groups): partly on, all on, all off; long-press for the member list.
const names = ['Sofa lamp', 'Reading lamp', 'Pendant', 'Spots', 'Hall', 'Stairs', 'Porch', 'Garden', 'Shed', 'Deck']
const members = (total: number, on: number) => ({ total, on, items: names.slice(0, total).map((label, index) => ({ key: `m${index}`, label, isOn: index < on })) })
const groupCases = (light: boolean): Case[] => [
  { title: '2 of 4 on', value: light ? { ...lit(2700), members: members(4, 2) } : { isOn: true, members: members(4, 2) } },
  { title: '10, 3 on', value: light ? { ...lit(3000), members: members(10, 3) } : { isOn: true, members: members(10, 3) } },
  { title: 'All on', value: light ? { ...lit(3000), members: members(4, 4) } : { isOn: true, members: members(4, 4) } },
  { title: 'All off', value: light ? { ...off, members: members(4, 0) } : { isOn: false, members: members(4, 0) } },
]
const rows: { built: { package: V2WidgetPackage }; footprints: string[]; label: string; cases: Case[]; input?: string }[] = [
  { built: lamp, footprints: ['1x1', '2x1', '2x2', '4x1', '4x2'], label: 'Living room', cases },
  // Warmth binds light.warmth.v1: power and the warmth alone.
  { built: warmth, footprints: ['4x1', '2x1'], label: 'Living room', cases: [cases[0]!, cases[2]!, cases[3]!, cases[4]!, cases[5]!].map(item => {
    const value = item.value as { isOn: boolean; warmth: Record<string, unknown> }
    return { ...item, value: { isOn: value.isOn, ...value.warmth } }
  }) },
  { built: lamp, footprints: ['2x1', '2x2'], label: 'Downstairs', cases: groupCases(true) },
  { built: builtins.switch, footprints: ['1x1', '2x1', '2x2'], label: 'Downstairs', cases: groupCases(false), input: 'control' },
  { built: builtins['icon-switch'], footprints: ['2x1'], label: 'Downstairs', cases: groupCases(false), input: 'control' },
]

function Tile({ manifest, footprint, index, style, label, item, input = 'light' }: { manifest: V2WidgetPackage; footprint: string; index: number; style: DisplayStyle; label: string; item: Case; input?: string }) {
  const [cols, rows] = footprint.split('x').map(Number) as [number, number]
  const widget: DisplayWidget = { id: ids(index + 1), definitionId: ids(index + 500), settings: { label }, bindings: { [input]: ids(index + 900) } }
  const state: V1RuntimeWidgetState = {
    instanceId: widget.id,
    availableActions: ['setPower', 'setLevel', 'setWarmth', 'setEffect', 'setMemberPower'].map(action => ({ inputKey: input, action: action as 'setPower' })),
    inputs: { [input]: { availability: item.stale ? 'stale' : 'ready', receivedAt: now.toISOString(), value: item.value as never } },
  }
  return <figure style={{ margin: 0 }}>
    <figcaption style={{ font: '11px ui-monospace, monospace', color: '#8a8f98', marginBottom: 4 }}>{manifest.title} {cols}×{rows} · {item.title}</figcaption>
    <div data-tile={`${manifest.key}:${footprint}:${item.title}`} style={{ position: 'relative', ...size(cols, rows) }}>
      <WidgetV2 widget={widget} manifest={manifest} cols={cols} rows={rows} style={style} state={state} now={now} locale="en-GB"
        capabilities={fixtureCapabilities} onIntent={() => {}} />
    </div>
  </figure>
}

export function LightsFixture({ theme = 'solid-dark' }: { theme?: Theme }) {
  const { style: partial, page } = pages[theme]
  const style: DisplayStyle = { ...defaultDisplayStyle, ...partial, cellPitch: defaultDisplayStyle.cellPitch * zoom }
  let index = 0
  return <StyledSurface style={style}>
    <div data-board={`lights-${theme}`} style={{ display: 'grid', gap: 20, padding: 20, width: 1640, ...page }}>
      {rows.flatMap(row => row.footprints.map(footprint => <div key={`${row.built.package.key}-${footprint}-${row.label}`} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 12 }}>
        {row.cases.map(item => <Tile key={item.title} manifest={row.built.package} footprint={footprint} index={index++} style={style} label={row.label} item={item} input={row.input} />)}
      </div>))}
    </div>
  </StyledSurface>
}
