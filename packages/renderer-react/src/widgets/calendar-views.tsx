// Month grids and day columns from a calendar range input (doc 25 steps 3–4). Dates, lanes and "+N" counts come from the
// shared planner in @haku/contracts/widgets, so Studio, Display and validation agree. Event chips and timed items are author
// nodes rendered with the event as $item; date cells are drawn here.
import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import {
  addDays, addMonths, civilDateOf, eventDays, isWeekend, monthGrid, packLanes, rangeCoverage, rowCells, startOfWeek,
  inSpans, type CalendarRangeEvent, type CalendarRangeReport, type CivilDate, type CivilRange, type DayCell, type Segment,
  type WidgetNode,
} from '@haku/contracts/widgets'
import { read, type Scope, type WidgetEnvironment } from './model.ts'
import { layoutRect } from './measure.ts'

type GridNode = Extract<WidgetNode, { type: 'dateGrid' }>
type ColumnsNode = Extract<WidgetNode, { type: 'dayColumns' }>
type Render = (node: WidgetNode, scope: Scope, path: string) => ReactNode
type Props<N> = { node: N; scope: Scope; env: WidgetEnvironment; path: string; render: Render }

export function sourceOf(node: Pick<GridNode, 'source'>, scope: Scope): CalendarRangeReport | undefined {
  const report = scope[node.source.ref.split('.')[0]!]
  return report && typeof report === 'object' && Array.isArray((report as CalendarRangeReport).events)
    ? report as CalendarRangeReport : undefined
}

const formatters = new Map<string, Intl.DateTimeFormat>()
function format(date: CivilDate, locale: string, options: Intl.DateTimeFormatOptions) {
  const key = locale + JSON.stringify(options)
  let formatter = formatters.get(key)
  if (!formatter) formatters.set(key, formatter = new Intl.DateTimeFormat(locale, { ...options, timeZone: 'UTC' }))
  return formatter.format(Date.parse(date + 'T12:00:00Z'))
}

function holidays(report: CalendarRangeReport, zone: string): Set<CivilDate> {
  const out = new Set<CivilDate>()
  for (const event of report.events) {
    if (!report.calendars[event.calendarIndex]?.holiday) continue
    const days = eventDays(event, zone)
    for (let day = days.start; day < days.end; day = addDays(day, 1)) out.add(day)
  }
  return out
}

/** Watches an element's content box. */
export function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [size, setSize] = useState({ width: 0, height: 0 })
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const measure = () => {
      const box = layoutRect(element)
      setSize(old => old.width === box.width && old.height === box.height ? old : { width: box.width, height: box.height })
    }
    measure()
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : undefined
    observer?.observe(element)
    document.fonts?.addEventListener('loadingdone', measure)
    return () => { observer?.disconnect(); document.fonts?.removeEventListener('loadingdone', measure) }
  }, [])
  return [ref, size] as const
}

/** Date or header row, then one fixed row per lane, then the rest. */
const rows = (lanes: number, height: number) => `auto ${lanes > 0 ? `repeat(${lanes}, calc(${height} * var(--u))) ` : ''}1fr`

/** Visible runs of a segment: the columns where its lane is drawn. */
function runs(segment: Segment, cells: readonly DayCell[]) {
  const out: { column: number; span: number; first: boolean; last: boolean }[] = []
  for (let c = segment.column; c < segment.column + segment.span; c += 1) {
    if (segment.lane >= cells[c]!.lanes) continue
    const run = out.at(-1)
    if (run && run.column + run.span === c) run.span += 1
    else out.push({ column: c, span: 1, first: false, last: false })
  }
  for (const run of out) {
    run.first = run.column === segment.column && !segment.continuesBefore
    run.last = run.column + run.span === segment.column + segment.span && !segment.continuesAfter
  }
  return out
}

function Lanes({ segments, cells, events, scope, chip, path, render, laneOffset = 2 }: {
  segments: readonly Segment[]; cells: readonly DayCell[]; events: Map<string, CalendarRangeEvent>
  scope: Scope; chip: WidgetNode; path: string; render: Render; laneOffset?: number
}) {
  return <>
    {segments.flatMap(segment => runs(segment, cells).map(run => {
      const event = events.get(segment.id)!
      return <div key={segment.id + ':' + run.column} className="hw-cal-chip" data-lane={segment.lane}
        data-continues-before={!run.first || undefined} data-continues-after={!run.last || undefined}
        style={{ gridColumn: `${run.column + 1} / span ${run.span}`, gridRow: laneOffset + segment.lane }}>
        {render(chip, { ...scope, $item: event }, path + '/chip')}
      </div>
    }))}
    {cells.map((cell, column) => cell.hidden > 0 && <span key={'more' + column} className="hw-cal-more"
      style={{ gridColumn: column + 1, gridRow: laneOffset + cell.lanes }}>+{cell.hidden}</span>)}
  </>
}

export function DateGrid({ node, scope, env, path, render }: Props<GridNode>) {
  const report = sourceOf(node, scope)
  const [body, size] = useSize<HTMLDivElement>()
  const today = civilDateOf(env.now, env.timeZone)
  const offsetValue = typeof node.month === 'number' ? node.month : node.month ? read(node.month, scope) : 0
  const offset = typeof offsetValue === 'number' && Number.isInteger(offsetValue) ? offsetValue : 0
  const grid = monthGrid(addMonths(today, offset), env.firstWeekday, node.rows ?? 'fit')
  const month = grid.month.slice(0, 7)
  const coverage = report ? rangeCoverage(report, grid.range) : undefined
  const events = new Map((report?.events ?? []).map(event => [event.id, event]))
  const packed = report ? packLanes(grid.weeks, report.events, env.timeZone) : grid.weeks.map(() => [])
  const red = report ? holidays(report, env.timeZone) : new Set<CivilDate>()
  // Lanes that fit under each date: row height minus the date line, in lane steps; at most the declared slots.
  const unit = env.zoom / 100
  const rowHeight = size.height / grid.weeks.length
  const fit = node.chip ? Math.max(0, Math.floor((rowHeight - 16 * unit) / (12 * unit))) : 0
  const slots = Math.min(node.slots ?? 2, fit)
  const outside = node.outside ?? 'muted'
  const weekdays = grid.weeks[0]!.map(day => format(day, env.locale, { weekday: 'narrow' }))
  return <div className="hw-cal hw-cal-grid" data-path={path} data-today-style={node.chip ? 'panel' : 'square'} data-marks={node.marks ?? 'none'} data-month={month}
    data-coverage={coverage?.state ?? 'none'} data-slots={slots}>
    {node.header !== false && <div className="hw-cal-title">{format(grid.month, env.locale, { month: 'long' })}</div>}
    <div className="hw-cal-weekdays" aria-hidden="true">
      {weekdays.map((label, i) => <span key={i} data-weekend={isWeekend(grid.weeks[0]![i]!) || undefined}>{label}</span>)}
    </div>
    <div className="hw-cal-weeks" ref={body}>
      {grid.weeks.map((week, w) => {
        const cells = rowCells(week, packed[w]!, slots)
        const todayColumn = node.chip ? week.indexOf(today) : -1
        return <div key={week[0]} className="hw-cal-week" style={{ gridTemplateRows: rows(slots, 12) }}>
          {todayColumn >= 0 && <div className="hw-cal-day" data-today style={{ gridColumn: todayColumn + 1 }}/>}
          {cells.map((cell, column) => {
            const date = cell.date
            const own = date.slice(0, 7) === month
            const unknown = report ? !inSpans(date, report.coverage) : true
            return <span key={date} className="hw-cal-date" style={{ gridColumn: column + 1, gridRow: 1 }}
              data-outside={!own ? outside : undefined} data-today={date === today || undefined}
              data-weekend={isWeekend(date) || undefined} data-holiday={red.has(date) || undefined}
              data-marked={own && cell.count > 0 || undefined} data-unknown={unknown || undefined}>
              {!own && outside === 'hidden' ? '' : <b>{Number(date.slice(8))}</b>}
            </span>
          })}
          {node.chip && slots > 0 && <Lanes segments={packed[w]!} cells={cells} events={events}
            scope={scope} chip={node.chip} path={path} render={render}/>}
        </div>
      })}
    </div>
  </div>
}

function columnRange(node: ColumnsNode, env: WidgetEnvironment): CivilRange {
  const today = civilDateOf(env.now, env.timeZone)
  const start = node.days === 7 ? startOfWeek(today, env.firstWeekday) : today
  return { start, end: addDays(start, node.days) }
}

export function DayColumns({ node, scope, env, path, render }: Props<ColumnsNode>) {
  const report = sourceOf(node, scope)
  const [body, size] = useSize<HTMLDivElement>()
  const today = civilDateOf(env.now, env.timeZone)
  const range = columnRange(node, env)
  const days = Array.from({ length: node.days }, (_, i) => addDays(range.start, i))
  const coverage = report ? rangeCoverage(report, range) : undefined
  const all = report?.events ?? []
  // Chips: everything when there is no item template; otherwise all-day and multi-day events only.
  const spans = (event: CalendarRangeEvent) => {
    const d = eventDays(event, env.timeZone)
    return event.allDay || addDays(d.start, 1) !== d.end
  }
  const chips = node.item ? all.filter(spans) : all
  const timed = node.item ? all.filter(event => !spans(event)) : []
  const packed = packLanes([days], chips, env.timeZone)[0]!
  const unit = env.zoom / 100
  const laneLimit = node.slots ?? 3
  const slots = node.item ? Math.min(laneLimit, Math.max(...packed.map(s => s.lane + 1), 0))
    : Math.min(laneLimit, Math.max(0, Math.floor(size.height / (18 * unit))))
  const cells = rowCells(days, packed, slots)
  const events = new Map(all.map(event => [event.id, event]))
  const red = report ? holidays(report, env.timeZone) : new Set<CivilDate>()
  const past = (event: CalendarRangeEvent) => node.days === 3 && Date.parse(event.end) <= env.now
  return <div className="hw-cal hw-cal-columns" data-path={path} data-days={node.days} data-coverage={coverage?.state ?? 'none'}
    style={{ '--hw-cal-days': node.days } as CSSProperties}>
    {node.header !== false && <div className="hw-cal-title">{format(range.start, env.locale, { month: 'long' })}</div>}
    <div className="hw-cal-week hw-cal-days" ref={body} style={{ gridTemplateRows: rows(slots, 14) }}>
      {days.map((date, column) => <div key={date} className="hw-cal-day" style={{ gridColumn: column + 1 }}
        data-today={date === today || undefined} data-holiday={red.has(date) || undefined} data-weekend={isWeekend(date) || undefined}/>)}
      {days.map((date, column) => <span key={'h' + date} className="hw-cal-day-head" style={{ gridColumn: column + 1, gridRow: 1 }}
        data-today={date === today || undefined} data-holiday={red.has(date) || undefined}>
        {node.days === 7
          ? <><small>{format(date, env.locale, { weekday: 'narrow' })}</small><b>{Number(date.slice(8))}</b></>
          : <small>{format(date, env.locale, { weekday: 'short' })} {Number(date.slice(8))}</small>}
      </span>)}
      {node.chip && slots > 0 && <Lanes segments={packed} cells={cells} events={events}
        scope={scope} chip={node.chip} path={path} render={render}/>}
      {node.item && days.map((date, column) => {
        const own = timed.filter(event => civilDateOf(event.start, env.timeZone) === date && !past(event))
        const known = report ? inSpans(date, report.coverage) : false
        return <div key={'i' + date} className="hw-cal-items" style={{ gridColumn: column + 1, gridRow: 2 + slots }}>
          {own.map(event => <div key={event.id} className="hw-cal-item">{render(node.item!, { ...scope, $item: event }, path + '/item')}</div>)}
          {own.length === 0 && known && cells[column]!.count === 0 && node.empty && render(node.empty, scope, path + '/empty')}
        </div>
      })}
    </div>
  </div>
}
