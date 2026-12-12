// /display/fixture?weather&theme=solid-dark draws the four weather widgets (ADR-033 amendment, December 2026) at every size:
// Weather (now), Hourly, Daily and Forecast. Singapore (rain later, °C), Phoenix (clear, °F, three-digit highs) and London
// (one- and two-digit and negative numbers), each on a 24-hour clock; Singapore again on a 12-hour clock (&clock=12 shows
// only that); and short data: three hours, four days ahead, no daily forecast and no hourly forecast.
// &only=Hourly,Daily limits the groups.
import type { V1RuntimeWidgetState, V2WidgetPackage } from '@haku/contracts'
import { defaultDisplayStyle, StyledSurface, WidgetV2, type DisplayStyle, type DisplayWidget } from '@haku/renderer-react'
import { daily, forecast, hourly, weather } from '@haku/sdk/builtins'
import { fixtureCapabilities, pages, type Theme } from './templates-fixture.tsx'

const pitch = { x: (800 - 24 + 8) / 10, y: (480 - 24 + 8) / 6 }
const size = (cols: number, rows: number) => ({ width: cols * pitch.x - 8, height: rows * pitch.y - 8 })
const ids = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const now = new Date(2026, 11, 12, 7, 40)

const hours = (start: number, rows: [string, number, number][]) => rows.map(([condition, temperature, precipitation], index) => ({
  time: new Date(2026, 11, 12, start + index).toISOString(), condition, temperature, precipitation,
}))
const days = (rows: [string, number, number, number][]) => rows.map(([condition, high, low, precipitation], index) => ({
  time: new Date(2026, 11, 12 + index, 12).toISOString(), condition, high, low, precipitation,
}))
const singapore = {
  location: 'Singapore', condition: 'partly-cloudy', temperature: 26, unit: '°C', high: 32, low: 25, humidity: 78, rainAt: new Date(2026, 11, 12, 13).toISOString(),
  hourly: hours(8, [['partly-cloudy', 27, 10], ['cloudy', 28, 20], ['partly-cloudy', 29, 20], ['partly-cloudy', 30, 30], ['rainy', 31, 60], ['rainy', 30, 70]]),
  daily: days([['partly-cloudy', 32, 25, 30], ['rainy', 32, 26, 80], ['rainy', 31, 25, 70], ['lightning-rainy', 30, 24, 90], ['cloudy', 31, 25, 40],
    ['sunny', 33, 26, 10], ['partly-cloudy', 32, 25, 20], ['rainy', 31, 25, 60], ['partly-cloudy', 32, 26, 20], ['sunny', 33, 26, 10]]),
}
const phoenix = {
  location: 'Phoenix', condition: 'sunny', temperature: 98, unit: '°F', high: 104, low: 79, humidity: 12, rainAt: null,
  hourly: hours(8, [['sunny', 86, 0], ['sunny', 91, 0], ['sunny', 95, 0], ['sunny', 99, 0], ['partly-cloudy', 102, 0], ['sunny', 104, 0]]),
  daily: days([['sunny', 104, 79, 0], ['sunny', 106, 80, 0], ['partly-cloudy', 101, 78, 10], ['windy', 97, 75, 0], ['sunny', 99, 76, 0],
    ['clear-night', 103, 79, 0], ['sunny', 105, 81, 0], ['partly-cloudy', 100, 78, 10], ['sunny', 102, 77, 0], ['sunny', 104, 79, 0]]),
}
const london = {
  location: 'London', condition: 'cloudy', temperature: 1, unit: '°C', high: 11, low: 0, humidity: 88, rainAt: null,
  hourly: hours(8, [['cloudy', 1, 20], ['cloudy', 3, 30], ['rainy', 6, 60], ['rainy', 9, 70], ['cloudy', 11, 40], ['cloudy', 10, 20]]),
  daily: days([['cloudy', 11, 0, 30], ['rainy', 11, 7, 70], ['cloudy', 13, 7, 20], ['rainy', 14, 10, 80], ['rainy', 12, 8, 60], ['snowy', 4, -1, 50],
    ['cloudy', 9, 1, 20], ['sunny', 10, 2, 0], ['rainy', 8, 3, 70], ['cloudy', 7, -3, 30]]),
}
// Short data: a late evening with three hours left and four days ahead; and a source with no daily forecast.
const short = { ...singapore, location: 'Short data', rainAt: null, hourly: singapore.hourly.slice(0, 3), daily: singapore.daily.slice(0, 5) }
const noDaily = { ...london, location: 'No daily', daily: undefined }
// A daily-only source (some Home Assistant integrations give no hourly forecast).
const noHourly = { ...singapore, location: 'No hourly', rainAt: null, hourly: [] }

type Place = { name: string; value: object; locale?: string }
const places: Place[] = [
  { name: 'Singapore', value: singapore }, { name: 'Singapore 12h', value: singapore, locale: 'en-US' },
  { name: 'Phoenix', value: phoenix }, { name: 'London', value: london }, { name: 'Short', value: short }, { name: 'No daily', value: noDaily }, { name: 'No hourly', value: noHourly },
]
const groups: { name: string; pkg: V2WidgetPackage }[] = [
  { name: 'Weather', pkg: weather.package }, { name: 'Hourly', pkg: hourly.package }, { name: 'Daily', pkg: daily.package }, { name: 'Forecast', pkg: forecast.package },
]

let count = 0
function Tile({ pkg, footprint, style, place }: { pkg: V2WidgetPackage; footprint: string; style: DisplayStyle; place: Place }) {
  const [cols, rows] = footprint.split('x').map(Number) as [number, number]
  const index = ++count
  const widget: DisplayWidget = { id: ids(index), definitionId: ids(index + 500), settings: { label: 'Home' }, bindings: { weather: ids(index + 900) } }
  const state: V1RuntimeWidgetState = { instanceId: widget.id, availableActions: [], inputs: { weather: { availability: 'ready', receivedAt: now.toISOString(), value: place.value as never } } }
  return <figure style={{ margin: 0 }}>
    <figcaption style={{ font: '11px ui-monospace, monospace', color: '#8a8f98', marginBottom: 4 }}>{footprint.replace('x', '×')} · {place.name}</figcaption>
    <div data-tile={`${pkg.key}:${footprint}:${place.name}`} style={{ position: 'relative', ...size(cols, rows) }}>
      <WidgetV2 widget={widget} manifest={pkg} cols={cols} rows={rows} style={style} state={state} now={now} locale={place.locale ?? 'en-GB'}
        capabilities={fixtureCapabilities} onIntent={() => {}} />
    </div>
  </figure>
}

export function WeatherFixture({ theme = 'solid-dark', only, placesShown }: { theme?: Theme; only?: string; placesShown?: string }) {
  const { style: partial, page } = pages[theme]
  const style: DisplayStyle = { ...defaultDisplayStyle, ...partial }
  const ink = theme.endsWith('light') ? '#333' : '#ddd'
  const shownPlaces = placesShown ? places.filter(place => placesShown.split(',').includes(place.name)) : places
  return <StyledSurface style={style}>
    <div data-board={`weather-${theme}`} style={{ display: 'grid', gap: 26, padding: 20, width: 1800, ...page }}>
      {groups.filter(group => !only || only.split(',').includes(group.name)).map(group => <section key={group.name}>
        <h2 style={{ font: '600 15px ui-sans-serif, system-ui', color: ink, margin: '0 0 10px' }}>{group.pkg.title}</h2>
        {group.pkg.layouts.map(({ footprint }) => <div key={footprint} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 16, marginBottom: 16 }}>
          {shownPlaces.map(place => <Tile key={place.name} pkg={group.pkg} footprint={footprint} style={style} place={place} />)}
        </div>)}
      </section>)}
    </div>
  </StyledSurface>
}
