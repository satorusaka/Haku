// A list against the hours (HAK-708). The shared planner in @haku/contracts/widgets places the items; the lines, now and
// the shade over the part of an item that has passed are drawn here, and the items and labels by the author's nodes.
import type { CSSProperties, ReactNode } from 'react'
import { conditionMatches, planTimeline, timelineInstant, type TimelineBlock, type WidgetNode } from '@haku/contracts/widgets'
import { useSize } from './calendar-views.tsx'
import { itemScope, read, type Scope, type WidgetEnvironment } from './model.ts'

type TimelineNode = Extract<WidgetNode, { type: 'timeline' }>
type Props = { node: TimelineNode; scope: Scope; env: WidgetEnvironment; path: string; render: (node: WidgetNode, scope: Scope, path: string) => ReactNode }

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

export function Timeline({ node, scope, env, path, render }: Props) {
  const [body, size] = useSize<HTMLDivElement>()
  const [label, labelSize] = useSize<HTMLDivElement>()
  const unit = env.zoom / 100, inside = itemScope(node.source, scope), values = read(node.source, scope)
  const rows = (Array.isArray(values) ? values : []).map(($item, $index): Scope => ({ ...inside, $item, $index }))
    .filter(row => conditionMatches(node.filter, row))
  const items = rows.map((row, index) => ({ id: String(index), start: String(read(node.start, row)), end: String(read(node.end, row)) }))
  const range = node.around ?? { hours: node.hours ?? [8, 21] as const }
  const first = planTimeline(items, env.now, env.timeZone, range)
  // A short item is drawn as tall as `least`, so it is also placed as if it lasted that long.
  const minutePx = size.height / (first.to - first.from)
  const shortest = minutePx > 0 ? (node.least ?? 18) * unit / minutePx : 0
  const plan = minutePx > 0 ? planTimeline(items, env.now, env.timeZone, range, shortest) : first
  const place = (minute: number) => (minute - plan.from) / (plan.to - plan.from)
  const drawn = plan.blocks.map(block => {
    const end = Math.max(block.end, block.start + shortest)
    // The last item moves up rather than past the end.
    const over = Math.max(0, end - plan.to)
    return { ...block, start: block.start - over, end: end - over }
  })
  const every = node.every ?? 60, marks: number[] = []
  for (let minute = Math.ceil(plan.from / every) * every; minute <= plan.to; minute += every) marks.push(minute)
  // A mark's label makes way for now's.
  const clear = (minute: number) => !node.now || Math.abs(minute - plan.now) * minutePx >= labelSize.height * 1.15
  const line = (minute: number, kind: string) => openParts(drawn, minute).map(([from, to]) =>
    <i key={from} className={kind} style={{ top: pct(place(minute)), insetInlineStart: pct(from), width: pct(to - from) }}/>)
  return <div className="hw-timeline" ref={body} data-path={path} data-from={plan.from / 60} data-to={plan.to / 60} data-labels={!!(node.mark || node.now) || undefined}
    style={{ marginBlock: labelSize.height * 0.6 } as CSSProperties}>
    {(node.mark || node.now) && <div className="hw-timeline-labels" aria-hidden="true">
      {node.mark && marks.map((minute, index) => <div key={minute} ref={!node.now && index === 0 ? label : undefined} data-hidden={!clear(minute) || undefined} style={{ top: pct(place(minute)) }}>
        {render(node.mark!, { ...scope, $list: { time: new Date(timelineInstant(minute, env.now, env.timeZone)).toISOString() } }, path + '/mark')}
      </div>)}
      {node.now && <div ref={label} data-now style={{ top: pct(place(plan.now)) }}>{render(node.now, scope, path + '/now')}</div>}
    </div>}
    <div className="hw-timeline-field">
      {marks.map(minute => <div key={minute}>{line(minute, 'hw-timeline-line')}</div>)}
      {line(plan.now, 'hw-timeline-now')}
      <i className="hw-timeline-dot" style={{ top: pct(place(plan.now)) }}/>
      {drawn.map(block => {
        const brief = node.brief && (block.end - block.start) * minutePx < (node.tall ?? 44) * unit
        return <div key={block.id} className="hw-timeline-block" data-past={block.past || undefined} data-now={block.now || undefined}
          style={{ top: pct(place(block.start)), height: pct((block.end - block.start) / (plan.to - plan.from)),
            insetInlineStart: pct(block.lane / block.lanes), width: pct(1 / block.lanes) }}>
          <div className="hw-timeline-item">
            {render(brief ? node.brief! : node.item, rows[Number(block.id)]!, path + (brief ? '/brief' : '/item'))}
            {block.now && <i className="hw-timeline-passed" style={{ height: pct(Math.min(1, (plan.now - block.start) / (block.end - block.start))) }}/>}
          </div>
        </div>
      })}
    </div>
  </div>
}
