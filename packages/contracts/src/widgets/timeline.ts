// Plans a timeline (HAK-708): where items with a start and an end go against the hours. Pure, shared by both hosts.
import { civilDateOf } from './calendar.ts'

/** The most items a timeline draws. */
export const widgetTimelineItems = 24
/** The most marks a timeline may have along its range. */
export const widgetTimelineMarks = 48

export type TimelineItem = { readonly id: string; readonly start: string; readonly end: string }
/** Today, covering at least these hours, or a stretch of minutes around now that moves with it. */
export type TimelineRange = { readonly hours: readonly [number, number] } | { readonly before: number; readonly after: number }
export type TimelineBlock = {
  readonly id: string
  /** Minutes since today's local midnight, clipped to the range. */
  readonly start: number
  readonly end: number
  /** Its column among the items it overlaps, from 0, and how many columns they share. */
  readonly lane: number
  readonly lanes: number
  readonly past: boolean
  readonly now: boolean
}
export type TimelinePlan = { readonly from: number; readonly to: number; readonly now: number; readonly blocks: readonly TimelineBlock[] }

/** Minutes since local midnight by the wall clock, so 14:00 is always 840, whatever the clocks did that night. */
export function minutesOfDay(instant: number, zone: string): number {
  const [hour, minute] = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(instant).split(':').map(Number) as [number, number]
  return hour * 60 + minute
}

/** The instant a minute of the plan stands for, so that it reads as that time of day in `zone`, also on a day the clocks change. */
export function timelineInstant(minute: number, now: number, zone: string): number {
  const at = Math.floor(now / 60_000) * 60_000 + (minute - minutesOfDay(now, zone)) * 60_000
  const off = ((minute - minutesOfDay(at, zone)) % 1440 + 1440) % 1440
  return at + (off > 720 ? off - 1440 : off) * 60_000
}

/**
 * Places items against the hours. With `hours` the plan is today: it starts earlier for an hour before now and for an
 * item that isn't over, and ends later for the last item, and what was over before the first hour is left out. With
 * `before` and `after` it is that stretch around now. `least` is the shortest block in minutes, so short items that would
 * touch when drawn get lanes of their own.
 */
export function planTimeline(items: readonly TimelineItem[], now: number, zone: string, range: TimelineRange = { hours: [8, 21] }, least = 0): TimelinePlan {
  const today = civilDateOf(now, zone), minute = minutesOfDay(now, zone)
  const rolling = 'before' in range
  const timed = items.flatMap(item => {
    const from = Date.parse(item.start), to = Math.max(from, Date.parse(item.end))
    if (!Number.isFinite(from) || !Number.isFinite(to)) return []
    const when = { id: item.id, past: to <= now, now: from <= now && now < to }
    if (rolling) return [{ ...when, start: minute + (from - now) / 60_000, end: minute + (to - now) / 60_000 }]
    // An item that ends at midnight belongs to the day before; one with no length to the day it starts.
    const first = civilDateOf(from, zone), last = civilDateOf(to > from ? to - 1 : to, zone)
    if (first > today || last < today) return []
    return [{ ...when, start: first < today ? 0 : minutesOfDay(from, zone), end: civilDateOf(to, zone) > today ? 1440 : Math.max(first < today ? 0 : minutesOfDay(from, zone), minutesOfDay(to, zone)) }]
  })
  const from = rolling ? minute - range.before
    : Math.floor(Math.min(range.hours[0] * 60, Math.max(0, minute - 60), ...timed.filter(item => !item.past).map(item => item.start)) / 60) * 60
  const limit = rolling ? minute + range.after : 1440
  const shown = timed.filter(item => item.start < limit && (item.end > from || (item.start === item.end && item.start >= from)))
    .sort((a, b) => a.start - b.start || b.end - a.end || (a.id < b.id ? -1 : 1)).slice(0, widgetTimelineItems)
  const to = rolling ? limit : Math.min(1440, Math.ceil(Math.max(range.hours[1] * 60, minute, ...shown.map(item => item.end)) / 60) * 60)
  // Items that overlap, directly or through another, share the width in equal lanes.
  const blocks: TimelineBlock[] = []
  let group: Omit<TimelineBlock, 'lanes'>[] = [], ends = -Infinity
  const close = () => {
    const lanes = Math.max(0, ...group.map(block => block.lane + 1))
    blocks.push(...group.map(block => ({ ...block, lanes })))
    group = []
  }
  const drawnEnd = (block: { start: number; end: number }) => Math.max(block.end, block.start + least)
  for (const item of shown) {
    const block = { ...item, start: Math.max(from, item.start), end: Math.min(to, item.end) }
    if (block.start >= ends) { close(); ends = -Infinity }
    const taken = new Set(group.filter(other => drawnEnd(other) > block.start).map(other => other.lane))
    let lane = 0
    while (taken.has(lane)) lane += 1
    group.push({ ...block, lane })
    ends = Math.max(ends, drawnEnd(block))
  }
  close()
  return { from, to, now: minute, blocks }
}
