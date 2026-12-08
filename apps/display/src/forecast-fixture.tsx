// /display/fixture?forecast&theme=solid-dark draws the Forecast widget (HA round-out, part 4) at 4×2 and 4×4: a wet week
// in Singapore, a clear week in °F, a forecast with only three days, and a source without a daily forecast.
import type { V1RuntimeWidgetState, V2WidgetPackage } from '@haku/contracts'
import { defaultDisplayStyle, StyledSurface, WidgetV2, type DisplayStyle, type DisplayWidget } from '@haku/renderer-react'
import { forecast } from '@haku/sdk/builtins'
import { fixtureCapabilities, pages, type Theme } from './templates-fixture.tsx'

const pitch = { x: (800 - 24 + 8) / 10, y: (480 - 24 + 8) / 6 }
const size = (cols: number, rows: number) => ({ width: cols * pitch.x - 8, height: rows * pitch.y - 8 })
const ids = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const now = new Date(2026, 11, 8, 9, 40)
const days = (rows: [string, number, number, number | null][]) => rows.map(([condition, high, low, precipitation], index) => ({
  time: new Date(2026, 11, 8 + index, 12).toISOString(), condition, high, low, precipitation,
}))
const base = { condition: 'rainy', temperature: 27, unit: '°C', high: 31, low: 25, humidity: 82, rainAt: null, hourly: [] }
type Case = { title: string; value: Record<string, unknown> }
const cases: Case[] = [
  { title: 'Wet week', value: { ...base, location: 'Singapore', daily: days([
    ['rainy', 31, 25, 80], ['partly-cloudy', 32, 25, 30], ['sunny', 33, 26, 10], ['rainy', 30, 24, 70],
    ['cloudy', 31, 25, 40], ['lightning-rainy', 29, 24, 90], ['sunny', 32, 25, 10],
  ]) } },
  { title: 'Clear °F', value: { ...base, location: 'Phoenix', condition: 'sunny', unit: '°F', daily: days([
    ['sunny', 71, 46, 0], ['sunny', 74, 48, 0], ['partly-cloudy', 69, 45, 10], ['windy', 63, 41, 0],
    ['sunny', 66, 43, null], ['clear-night', 70, 47, 0], ['sunny', 72, 48, 0],
  ]) } },
  { title: 'Three days', value: { ...base, location: null, condition: 'snowy', unit: '°C', daily: days([
    ['snowy', -1, -6, 60], ['cloudy', 2, -4, 20], ['snowy-rainy', 3, -1, 70],
  ]) } },
  { title: 'No daily', value: { ...base, location: 'Oslo', condition: 'cloudy' } },
]
const footprints = ['4x2', '4x4']

function Tile({ manifest, footprint, index, style, item }: { manifest: V2WidgetPackage; footprint: string; index: number; style: DisplayStyle; item: Case }) {
  const [cols, rows] = footprint.split('x').map(Number) as [number, number]
  const widget: DisplayWidget = { id: ids(index + 1), definitionId: ids(index + 500), settings: { label: 'Home' }, bindings: { weather: ids(index + 900) } }
  const state: V1RuntimeWidgetState = {
    instanceId: widget.id, availableActions: [],
    inputs: { weather: { availability: 'ready', receivedAt: now.toISOString(), value: item.value as never } },
  }
  return <figure style={{ margin: 0 }}>
    <figcaption style={{ font: '11px ui-monospace, monospace', color: '#8a8f98', marginBottom: 4 }}>{manifest.title} {cols}×{rows} · {item.title}</figcaption>
    <div data-tile={`${footprint}:${item.title}`} style={{ position: 'relative', ...size(cols, rows) }}>
      <WidgetV2 widget={widget} manifest={manifest} cols={cols} rows={rows} style={style} state={state} now={now} locale="en-GB"
        capabilities={fixtureCapabilities} onIntent={() => {}} />
    </div>
  </figure>
}

export function ForecastFixture({ theme = 'solid-dark' }: { theme?: Theme }) {
  const { style: partial, page } = pages[theme]
  const style: DisplayStyle = { ...defaultDisplayStyle, ...partial }
  let index = 0
  return <StyledSurface style={style}>
    <div data-board={`forecast-${theme}`} style={{ display: 'grid', gap: 20, padding: 20, width: 1400, ...page }}>
      {footprints.map(footprint => <div key={footprint} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 12 }}>
        {cases.map(item => <Tile key={item.title} manifest={forecast.package} footprint={footprint} index={index++} style={style} item={item} />)}
      </div>)}
    </div>
  </StyledSurface>
}
