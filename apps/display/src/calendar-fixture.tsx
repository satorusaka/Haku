// /display/fixture?agenda&theme=solid-dark draws the Calendar widget (HA round-out, part 3) at each size over the report
// the server combines from the widget's calendars (multi-resource inputs): 1, 3 and 7 days, two of the three calendars,
// a single calendar, and no events.
import type { V1RuntimeWidgetState, V2WidgetPackage } from '@haku/contracts'
import { defaultDisplayStyle, StyledSurface, WidgetV2, type DisplayStyle, type DisplayWidget } from '@haku/renderer-react'
import { calendar } from '@haku/sdk/builtins'
import { fixtureCapabilities, pages, type Theme } from './templates-fixture.tsx'

const pitch = { x: (800 - 24 + 8) / 10, y: (480 - 24 + 8) / 6 }
const size = (cols: number, rows: number) => ({ width: cols * pitch.x - 8, height: rows * pitch.y - 8 })
const ids = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const now = new Date(2026, 11, 8, 9, 40)
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).toISOString()
const calendars = ['Work', 'Family', 'Jimmy']
const event = (title: string, start: string, end: string, calendarIndex: number, allDay = false) =>
  ({ title, start, end, allDay, calendar: calendars[calendarIndex], calendarIndex })
const merged = {
  calendars,
  events: [
    event('Design review', at(8, 10), at(8, 10, 45), 0),
    event('Swim class', at(8, 16, 30), at(8, 17, 30), 1),
    event('Dinner with Mei', at(8, 19, 30), at(8, 21), 2),
    event('Bin day', at(9, 0), at(10, 0), 1, true),
    event('Sprint planning', at(9, 9, 30), at(9, 10, 30), 0),
    event('Dentist', at(10, 8, 15), at(10, 9), 2),
    event('Quarterly review with the whole leadership team', at(12, 14), at(12, 16), 0),
  ],
}
type Case = { title: string; value: Record<string, unknown>; settings?: Record<string, unknown> }
const cases: Case[] = [
  { title: 'Today', value: merged },
  { title: '3 days', value: merged, settings: { days: '3' } },
  { title: '7 days', value: merged, settings: { days: '7' } },
  // Family and Jimmy only: the server numbers them 0 and 1, so they take the first two colours.
  { title: 'Two calendars', value: { calendars: ['Family', 'Jimmy'], events: merged.events.filter(item => item.calendarIndex > 0)
    .map(item => ({ ...item, calendarIndex: item.calendarIndex - 1 })) }, settings: { days: '3' } },
  { title: 'One calendar', value: { calendars: ['Household'], events: [
    { title: 'Bins out', start: at(8, 18), end: at(8, 18, 30), allDay: false, calendar: 'Household', calendarIndex: 0 },
    { title: 'Piano', start: at(9, 17), end: at(9, 18), allDay: false, calendar: 'Household', calendarIndex: 0 },
  ] }, settings: { days: '3' } },
  { title: 'Nothing on', value: { events: [], calendars } },
]
const footprints = ['2x1', '2x2', '4x2', '4x4']

function Tile({ manifest, footprint, index, style, item }: { manifest: V2WidgetPackage; footprint: string; index: number; style: DisplayStyle; item: Case }) {
  const [cols, rows] = footprint.split('x').map(Number) as [number, number]
  const widget: DisplayWidget = { id: ids(index + 1), definitionId: ids(index + 500), settings: { label: 'Household', ...item.settings } as never, bindings: { calendar: [ids(index + 900), ids(index + 950)] } }
  const state: V1RuntimeWidgetState = {
    instanceId: widget.id, availableActions: [],
    inputs: { calendar: { availability: 'ready', receivedAt: now.toISOString(), value: item.value as never } },
  }
  return <figure style={{ margin: 0 }}>
    <figcaption style={{ font: '11px ui-monospace, monospace', color: '#8a8f98', marginBottom: 4 }}>{manifest.title} {cols}×{rows} · {item.title}</figcaption>
    <div data-tile={`${footprint}:${item.title}`} style={{ position: 'relative', ...size(cols, rows) }}>
      <WidgetV2 widget={widget} manifest={manifest} cols={cols} rows={rows} style={style} state={state} now={now} locale="en-GB"
        capabilities={fixtureCapabilities} onIntent={() => {}} />
    </div>
  </figure>
}

export function CalendarFixture({ theme = 'solid-dark' }: { theme?: Theme }) {
  const { style: partial, page } = pages[theme]
  const style: DisplayStyle = { ...defaultDisplayStyle, ...partial }
  let index = 0
  return <StyledSurface style={style}>
    <div data-board={`agenda-${theme}`} style={{ display: 'grid', gap: 20, padding: 20, width: 2000, ...page }}>
      {footprints.map(footprint => <div key={footprint} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 12 }}>
        {cases.map(item => <Tile key={item.title} manifest={calendar.package} footprint={footprint} index={index++} style={style} item={item} />)}
      </div>)}
    </div>
  </StyledSurface>
}
