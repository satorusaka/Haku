// Calendar range inputs. The widget declares which dates it shows; the host checks the report against them.
import type { WidgetCalendarRangeRequest, WidgetMultipleInput, WidgetNode, WidgetRef } from '@haku/contracts/widgets'
import { record } from './sources.ts'

/**
 * Calendar events between two dates. Without `required` the widget also works with no calendar. `multiple` lets the
 * Owner pick several, and each event has its calendar's `color`.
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
 * A month. Haku draws the dates, and `chip` draws an event. `month` counts from this one. `rows: 'six'` keeps every
 * month the same height.
 */
export function monthGrid(events: WidgetRef, options: Omit<DateGrid, 'type' | 'source' | 'chip'> & { chip?: (item: Fields) => WidgetNode } = {}): WidgetNode {
  const { chip, ...rest } = options
  return record({ type: 'dateGrid', source: events, rows: 'fit', header: true, outside: 'muted', marks: 'none', ...rest,
    ...(chip ? { chip: chip(item()) } : {}) })
}

/** A small month: only dates, with a mark under days that have events. */
export function minical(events: WidgetRef, options: Pick<DateGrid, 'month' | 'header'> = {}): WidgetNode {
  return record({ type: 'dateGrid', source: events, rows: 'fit', header: true, outside: 'hidden', marks: 'underline', ...options })
}

/** Three days or a week in columns. `item` draws a timed event and `chip` one that takes the whole day. */
export function dayColumns(events: WidgetRef, days: 3 | 7, options: { item?: (item: Fields) => WidgetNode; chip?: (item: Fields) => WidgetNode; empty?: WidgetNode } & Pick<DayColumns, 'slots' | 'header'>): WidgetNode {
  const { item: draw, chip, ...rest } = options
  return record({ type: 'dayColumns', source: events, days, header: true, ...rest, ...(draw ? { item: draw(item()) } : {}),
    ...(chip ? { chip: chip(item()) } : {}) })
}

/** This week in columns, from the household's first weekday. */
export const weekColumns = (events: WidgetRef, options: Parameters<typeof dayColumns>[2]) => dayColumns(events, 7, options)

/**
 * Today against the hours. Haku draws the hours, a line for now, and each event's place and length, side by side where
 * they overlap. `item` draws an event, and `brief` one whose block is lower than `tall`. `chip` draws the events that take
 * the whole day, in a line above.
 */
export function dayTimeline(events: WidgetRef, options: { item: (item: Fields) => WidgetNode; brief?: (item: Fields) => WidgetNode; chip?: (item: Fields) => WidgetNode }
  & Pick<Extract<WidgetNode, { type: 'dayTimeline' }>, 'tall' | 'slots' | 'hours' | 'size'>): WidgetNode {
  const { item: draw, brief, chip, ...rest } = options
  return record({ type: 'dayTimeline', source: events, ...rest, item: draw(item()), ...(brief ? { brief: brief(item()) } : {}),
    ...(chip ? { chip: chip(item()) } : {}) })
}

/** One of a few options, all text or all numbers. */
export const choiceSetting = <const T extends string | number>(label: string, initial: T, options: readonly { value: T; label: string }[]) =>
  record({ kind: 'choice' as const, label, default: initial as string | number, options: options.map(option => ({ ...option })) })
