// /display/fixture?builtins&theme=solid-dark draws every built-in widget at every footprint it offers, with its
// preview data, on the 800 × 480 reference pitch. It is the audit sheet for the "Final · Templates" boards: each row is
// one widget, so a collision or overflow at any size shows at a glance. Full Page layouts are left out.
import type { V1RuntimeWidgetState, V2SettingValue, V2WidgetPackage } from '@haku/contracts'
import { v2StandardCapabilities } from '@haku/contracts'
import { defaultDisplayStyle, StyledSurface, WidgetV2, type DisplayStyle, type DisplayWidget } from '@haku/renderer-react'
import builtins from '@haku/sdk/builtins'
import { fixtureCapabilities, pages, type Theme } from './templates-fixture.tsx'

const zoom = Number(new URLSearchParams(location.search).get('zoom') ?? 100) / 100
const pitch = { x: zoom * (800 - 24 + 8) / 10, y: zoom * (480 - 24 + 8) / 6 }
const size = (cols: number, rows: number) => ({ width: cols * pitch.x - 8, height: rows * pitch.y - 8 })
const ids = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const now = new Date('2026-12-02T09:41:00')

type Built = { package: V2WidgetPackage; preview?: { inputs?: Record<string, unknown>; actions?: Record<string, string[]>; settings?: Record<string, V2SettingValue> } }

function Tile({ built, footprint, index, style }: { built: Built; footprint: string; index: number; style: DisplayStyle }) {
  const [cols, rows] = footprint.split('x').map(Number) as [number, number]
  const manifest = built.package
  const inputs = Object.entries(manifest.inputs)
  const widget: DisplayWidget = {
    id: ids(index + 1), definitionId: ids(index + 500), settings: { ...(built.preview?.settings ?? {}), ...(new URLSearchParams(location.search).get('label') ? { label: new URLSearchParams(location.search).get('label') } : {}) },
    bindings: Object.fromEntries(inputs.map(([key], n) => [key, ids(index * 10 + n + 900)])),
  }
  const state: V1RuntimeWidgetState = {
    instanceId: widget.id,
    availableActions: inputs.flatMap(([key, input]) => (built.preview?.actions?.[key]
      ?? Object.keys((v2StandardCapabilities as Record<string, { actions: object } | undefined>)[input.capability]?.actions ?? {}))
      .map(action => ({ inputKey: key, action: action as 'setPower' }))),
    inputs: Object.fromEntries(inputs.map(([key]) => [key, { availability: 'ready', receivedAt: now.toISOString(), value: (built.preview?.inputs?.[key] ?? null) as never }])),
  }
  return <figure style={{ margin: 0 }}>
    <figcaption style={{ font: '11px ui-monospace, monospace', color: '#8a8f98', marginBottom: 4 }}>{manifest.title} {cols}×{rows}</figcaption>
    <div data-tile={`${manifest.key}:${footprint}`} style={{ position: 'relative', ...size(cols, rows) }}>
      <WidgetV2 widget={widget} manifest={manifest} cols={cols} rows={rows} style={style} state={state} now={now} locale="en-GB" capabilities={fixtureCapabilities} />
    </div>
  </figure>
}

export function BuiltinsFixture({ theme = 'solid-dark' }: { theme?: Theme }) {
  const { style: partial, page } = pages[theme]
  const style: DisplayStyle = { ...defaultDisplayStyle, ...partial, cellPitch: defaultDisplayStyle.cellPitch * zoom }
  let index = 0
  return <StyledSurface style={style}>
    <div data-board={`builtins-${theme}`} style={{ display: 'grid', gap: 20, padding: 20, width: 1400, ...page }}>
      {Object.values(builtins as Record<string, Built>).map(built => <div key={built.package.key} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 12 }}>
        {built.package.layouts.filter(layout => layout.footprint !== 'full').map(layout => <Tile key={layout.footprint} built={built} footprint={layout.footprint} index={index++} style={style} />)}
      </div>)}
    </div>
  </StyledSurface>
}
