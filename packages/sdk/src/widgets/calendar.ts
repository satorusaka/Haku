// Calendar range inputs (doc 25). The widget declares which dates it shows; the host checks the report against them.
import type { WidgetCalendarRangeRequest, WidgetMultipleInput, WidgetNode, WidgetRef } from '@haku/contracts/widgets'
import { record } from './sources.ts'

/**
 * A calendar range input (doc 25). It is optional unless `required` (HAK-353): unbound, the widget draws its dates with
 * no events. `multiple` lets the Owner bind several calendars (up to `max`, if given), read as one report with each event's `calendarIndex`
 * naming its calendar in binding order. Every event carries its calendar's colour (`color`, HAK-371), set once per
 * calendar in Studio, so paint chips with `tone(item.color)` and `strip(item.color)`.
 */
export function calendarInput<const Alias extends string>(alias: Alias, range: WidgetCalendarRangeRequest,
  options: { required?: boolean; multiple?: WidgetMultipleInput } = {}) {
  const ref = (path: string) => record({ ref: `${alias}.${path}` }) as WidgetRef
  return {
    alias, capability: 'calendar.range.v1' as const, optional: !options.required, range: record({ ...range }),
    ...(options.multiple ? { multiple: record({ ...options.multiple }) } : {}),
    events: ref('events'),
    field: (name: 'events' | 'calendars' | 'range' | 'coverage' | 'truncated' | 'zone') => ref(name),
  }
}

type Fields = Readonly<Record<string, WidgetRef>>
type DateGrid = Extract<WidgetNode, { type: 'dateGrid' }>
type DayColumns = Extract<WidgetNode, { type: 'dayColumns' }>
const item = () => new Proxy<Fields>({}, { get: (_, name) => record({ ref: `$item.${String(name)}` }) as WidgetRef })

/**
 * A month grid. Date cells are drawn by the host (today, weekends, holidays, adjacent days); `chip` draws each event
 * segment in a lane, and a cell that runs out of `slots` shows "+N". `month` offsets from today's month, or reads a setting.
 * It draws only the weeks the month needs (`rows: 'fit'`); pass `rows: 'six'` to keep six rows every month.
 */
export function monthGrid(events: WidgetRef, options: Omit<DateGrid, 'type' | 'source' | 'chip'> & { chip?: (item: Fields) => WidgetNode } = {}): WidgetNode {
  const { chip, ...rest } = options
  return record({ type: 'dateGrid', source: events, rows: 'fit', header: true, outside: 'muted', marks: 'none', ...rest,
    ...(chip ? { chip: chip(item()) } : {}) })
}

/** A compact month: dates only, with a mark under days that have events. */
export function minical(events: WidgetRef, options: Pick<DateGrid, 'month' | 'header'> = {}): WidgetNode {
  return record({ type: 'dateGrid', source: events, rows: 'fit', header: true, outside: 'hidden', marks: 'underline', ...options })
}

/**
 * Day columns. With an `item`, all-day and multi-day events are chips in lanes on top and timed events are items below;
 * without one, every event is a chip. `empty` fills a covered day with neither.
 */
export function dayColumns(events: WidgetRef, days: 3 | 7, options: { item?: (item: Fields) => WidgetNode; chip?: (item: Fields) => WidgetNode; empty?: WidgetNode } & Pick<DayColumns, 'slots' | 'header'>): WidgetNode {
  const { item: draw, chip, ...rest } = options
  return record({ type: 'dayColumns', source: events, days, header: true, ...rest, ...(draw ? { item: draw(item()) } : {}),
    ...(chip ? { chip: chip(item()) } : {}) })
}

/** The week containing today, starting on the household's first weekday. */
export const weekColumns = (events: WidgetRef, options: Parameters<typeof dayColumns>[2]) => dayColumns(events, 7, options)

export const choiceSetting = <const T extends string | number>(label: string, initial: T, options: readonly { value: T; label: string }[]) =>
  record({ kind: 'choice' as const, label, default: initial as string | number, options: options.map(option => ({ ...option })) })
