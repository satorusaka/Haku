// Today against the hours (HAK-693). The shared planner in @haku/contracts/widgets places the events; the hours, the line
// for now and the shade over the part of an event that has passed are drawn here, and the events by the author's nodes.
import type { CSSProperties, ReactNode } from 'react'
import { civilDateOf, eventDays, planDayTimeline, type TimelineBlock, type WidgetNode } from '@haku/contracts/widgets'
import { sourceOf, useSize } from './calendar-views.tsx'
import type { Scope, WidgetEnvironment } from './model.ts'

type TimelineNode = Extract<WidgetNode, { type: 'dayTimeline' }>
type Props = { node: TimelineNode; scope: Scope; env: WidgetEnvironment; path: string; render: (node: WidgetNode, scope: Scope, path: string) => ReactNode }

/** The shortest block, in hour label sizes: one small line of text. */
const least = 1.5

/** The parts of a full-width line, as fractions, that no block drawn over `minute` covers. */
export function openParts(blocks: readonly (Pick<TimelineBlock, 'start' | 'end' | 'lane' | 'lanes'>)[], minute: number): [number, number][] {
  const covered = blocks.filter(block => block.start < minute && minute < block.end)
    .map(({ lane, lanes }): [number, number] => [lane / lanes, (lane + 1) / lanes]).sort((a, b) => a[0] - b[0])
  const open: [number, number][] = []
  let from = 0
  for (const [start, end] of covered) {
    if (start > from) open.push([from, start])
    from = Math.max(from, end)
  }
  if (from < 1) open.push([from, 1])
  return open
}

const pct = (share: number) => share * 100 + '%'

export function DayTimeline({ node, scope, env, path, render }: Props) {
  const report = sourceOf(node, scope)
  const [body, size] = useSize<HTMLDivElement>()
  const unit = env.zoom / 100, label = node.size ?? 12
  const today = civilDateOf(env.now, env.timeZone)
  const events = report?.events ?? []
  const whole = events.filter(event => {
    const days = eventDays(event, env.timeZone)
    return event.allDay && days.start <= today && today < days.end
  })
  const range = planDayTimeline(events, env.now, env.timeZone, node.hours)
  // A short event is drawn as tall as one line, so it is also placed as if it lasted that long.
  const minutePx = size.height / (range.to - range.from)
  const shortest = minutePx > 0 ? least * label * unit / minutePx : 0
  const plan = minutePx > 0 ? planDayTimeline(events, env.now, env.timeZone, node.hours, shortest) : range
  const place = (minute: number) => (minute - plan.from) / (plan.to - plan.from)
  const drawn = plan.blocks.map(block => {
    const end = Math.max(block.end, block.start + shortest)
    // The last event of the day moves up rather than past the end of the scale.
    const over = Math.max(0, end - plan.to)
    return { ...block, start: block.start - over, end: end - over }
  })
  const byId = new Map(events.map(event => [event.id, event]))
  const hours = Array.from({ length: (plan.to - plan.from) / 60 + 1 }, (_, i) => plan.from + i * 60)
  const twelve = env.hourCycle === 'h12'
  // Any day does: an hour reads the same on all of them.
  const hourName = (minute: number) => new Intl.DateTimeFormat(env.locale, { timeZone: 'UTC', hour: twelve ? 'numeric' : '2-digit', hourCycle: env.hourCycle })
    .format(Date.UTC(2026, 0, 1, minute / 60 % 24))
  const now = new Intl.DateTimeFormat(env.locale, { timeZone: env.timeZone, hour: twelve ? 'numeric' : '2-digit', minute: '2-digit', hourCycle: env.hourCycle })
    .formatToParts(env.now).filter(part => part.type !== 'dayPeriod').map(part => part.value).join('').trim()
  const slots = node.slots ?? 3
  const chips = whole.slice(0, whole.length > slots ? slots - 1 : slots)
  const line = (minute: number, kind: string) => openParts(drawn, minute).map(([from, to]) =>
    <i key={from} className={kind} style={{ top: pct(place(minute)), insetInlineStart: pct(from), width: pct(to - from) }}/>)
  return <div className="hw-day" data-path={path} data-from={plan.from / 60} data-to={plan.to / 60} style={{ '--hw-day-label': label } as CSSProperties}>
    {node.chip && whole.length > 0 && <div className="hw-day-chips">
      {chips.map(event => <div key={event.id} className="hw-day-chip">{render(node.chip!, { ...scope, $item: event }, path + '/chip')}</div>)}
      {whole.length > chips.length && <span className="hw-day-more">+{whole.length - chips.length}</span>}
    </div>}
    <div className="hw-day-body" ref={body}>
      <div className="hw-day-hours" aria-hidden="true">
        {/* The widest labels give the column its width. */}
        <span className="hw-day-sizer">{now}</span><span className="hw-day-sizer">{hourName(1200)}</span>
        {hours.map(minute => Math.abs(minute - plan.now) * minutePx >= label * 1.15 * unit &&
          <span key={minute} style={{ top: pct(place(minute)) }}>{hourName(minute)}</span>)}
        <span data-now style={{ top: pct(place(plan.now)) }}>{now}</span>
      </div>
      <div className="hw-day-field">
        {hours.map(minute => <div key={minute}>{line(minute, 'hw-day-line')}</div>)}
        {line(plan.now, 'hw-day-now')}
        <i className="hw-day-dot" style={{ top: pct(place(plan.now)) }}/>
        {drawn.map(block => {
          const event = byId.get(block.id)!, brief = node.brief && (block.end - block.start) * minutePx < (node.tall ?? 44) * unit
          return <div key={block.id} className="hw-day-block" data-past={block.past || undefined} data-now={block.now || undefined}
            style={{ top: pct(place(block.start)), height: pct((block.end - block.start) / (plan.to - plan.from)),
              insetInlineStart: pct(block.lane / block.lanes), width: pct(1 / block.lanes) }}>
            <div className="hw-day-event">
              {render(brief ? node.brief! : node.item, { ...scope, $item: event }, path + (brief ? '/brief' : '/item'))}
              {block.now && <i className="hw-day-passed" style={{ height: pct(Math.min(1, (plan.now - block.start) / (block.end - block.start))) }}/>}
            </div>
          </div>
        })}
      </div>
    </div>
  </div>
}
