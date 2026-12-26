import {
  type WidgetRef, background, calendarInput, clip, clock, fitList, frame, joined, level, modify, optional, padding, paint,
  preview, repeatList, strip, text, textSetting, timeline, tone, value, when, widget,
} from 'haku-sdk/widgets'
import { keep } from './calendar-chip.ts'
import { pageInset, pageLayouts, palette } from './clock-date.ts'
import { complicationLines, places } from './complication-line.ts'
import { upcoming } from './programme.ts'
import { calendarRange, fullDay, moment } from './samples.ts'
import { column, row, scaler } from './weather-pages.ts'

// Day timeline: today as a Full Page, drawn against the hours, with what is on now and what comes next in words beside it.

const calendar = calendarInput('calendar', { span: 'upcoming', maxItems: 80 }, { multiple: {} })
type Scale = (n: number) => number
type Item = Readonly<Record<string, WidgetRef>>

const name = (ref: Parameters<typeof text>[0], size: number, weight = 550) => text(ref, 'title', { size, weight, lines: 1, numerals: 'proportional' })
const small = (r: Scale) => ({ size: r(14), weight: 550, numerals: 'proportional' }) as const

/** An event as a block: its name, and with room when it starts and where. Its height shows when it ends. */
const block = (r: Scale, tall: boolean) => (item: Item) => modify(row({ align: 'stretch', justify: 'start', gap: r(8) },
  // A short event keeps its whole height for the name, so only the strip is set in from the top and bottom.
  tall ? strip(item.color!, keep) : modify(strip(item.color!, keep), padding({ horizontal: 0, vertical: r(4) })),
  column({ align: 'stretch', justify: tall ? 'start' : 'center', gap: r(2), fill: true },
    { ...text(item.title!, 'title', { size: r(tall ? 15 : 12), weight: 550, lines: 1, numerals: 'proportional', ...(tall ? {} : { leading: 'tight' as const }) }), accent: true },
    ...(tall ? [row({ justify: 'start', gap: r(6) },
      { ...value(item.start!, { format: 'time', typography: { size: r(12), weight: 450, numerals: 'proportional' } }), accent: true }, when({ ...text(item.location!, 'label', { size: r(12), lines: 1, leading: 'normal' }), accent: true }, { field: item.location!, present: true }))] : []))),
padding(tall ? r(6) : { horizontal: r(6), vertical: 0 }), background('accentWash'), tone(item.color!, keep))
const chip = (r: Scale) => (item: Item) => modify(row({ align: 'stretch', justify: 'start', gap: r(7) }, strip(item.color!, keep), { ...name(item.title!, r(14)), accent: true }),
  padding({ horizontal: r(7), vertical: r(4) }), background('accentWash'), clip(r(7)), tone(item.color!, keep))
const begun = (item: Item) => ({ field: item.start!, after: clock.now, not: true })
const mono = (r: Scale, weight: number) => ({ family: 'mono', size: r(12), weight, leading: 'tight' }) as const
/** The all-day events of today in a line, then the ones with a time against the hours. */
const day = (r: Scale) => modify(column({ align: 'stretch', fill: true, gap: r(8) },
  repeatList(calendar.events, { axis: 'horizontal', limit: 3, gap: 6, item: chip(r),
    filter: item => [{ field: item.allDay!, equals: true }, begun(item), { field: item.end!, after: clock.now }],
    remainder: ({ text: more }) => level(text(more, 'label', { size: r(12) }), 'secondary') }),
  timeline(calendar.events, {
    start: item => item.start!, end: item => item.end!, filter: item => [{ field: item.allDay!, equals: false }],
    item: block(r, true), brief: block(r, false), tall: r(50), least: r(18),
    mark: time => row({}, when(value(time, { format: 'hour', level: 'tertiary', typography: mono(r, 500) }), { field: clock.h12, equals: false }),
      when(value(time, { format: 'hourOfDay', level: 'tertiary', typography: mono(r, 500) }), { field: clock.h12, equals: true })),
    now: paint(text(joined(':', clock.hours, clock.minutes), 'label', mono(r, 600)), 'accent'),
  })), frame('fill'))

/** What is on now, then what comes next. */
const upNext = (r: Scale, size: number) => modify(column({ align: 'stretch', justify: 'start' }, fitList(calendar.events, {
  limit: 2, remainder: false, key: item => item.id, end: item => item.end, sortBy: item => item.start, mark: upcoming,
  filter: (item, { marked }) => [{ field: item.allDay!, equals: false }, { any: [begun(item), { field: marked, equals: true }] }],
  empty: level(text('Nothing coming up', 'label', { size: r(16) }), 'secondary'),
  row: (item, { marked }) => column({ align: 'stretch' }, modify(row({ align: 'stretch', justify: 'start', gap: r(12) }, strip(item.color!, keep), column({ align: 'start', gap: r(3), fill: true },
    when(row({ gap: r(4), justify: 'start' }, paint(text('Now, until', 'label', small(r)), 'accent'), paint(value(item.end!, { format: 'time', typography: small(r) }), 'accent')), begun(item)),
    when(row({ gap: r(4), justify: 'start' }, paint(text('Next, in', 'label', small(r)), 'accentSecondary'), paint(value(item.start!, { format: 'duration', direction: 'until', typography: small(r) }), 'accentSecondary')), { field: marked, equals: true }),
    name(item.title!, r(size)), optional(level(text(item.location!, 'label', { size: r(14), lines: 1 }), 'secondary')))), padding({ horizontal: 0, vertical: r(8) }))),
})), frame({ height: r(size > 20 ? 172 : 158) }))

const heading = (r: Scale, size: number) => column({ gap: r(1), align: 'start' }, name(clock.weekdayLong, r(size)),
  row({ gap: r(size / 4) }, paint(name(clock.day, r(size)), 'accentSecondary'), paint(name(clock.monthLong, r(size)), 'accentSecondary')))

const landscape = (k: number) => {
  const r = scaler(k)
  return { padding: pageInset(k, 28, 36), root: row({ align: 'stretch', fill: true, gap: r(30) },
    modify(column({ align: 'stretch', justify: 'between', fill: true }, heading(r, 40), upNext(r, 24),
      row({ gap: r(22), justify: 'start' }, ...complicationLines(2, r(15)))), frame({ width: r(k === 1 ? 280 : 330) })),
    day(r)) }
}
const portrait = (k: number) => {
  const r = scaler(k)
  return { padding: pageInset(k, 28, k === 1 ? 26 : 36), root: column({ align: 'stretch', fill: true, gap: r(14) },
    row({ justify: 'between', align: 'start' }, heading(r, k === 1 ? 34 : 40), column({ gap: r(8), align: 'end' }, ...complicationLines(2, r(15)))),
    upNext(r, 20), day(r)) }
}

const page = widget('haku.day-timeline', '1.0.1', 'Day timeline', [calendar], pageLayouts(landscape, portrait), { label: textSetting('Name', 'Day timeline') }, palette, undefined, places(2))

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(page, { ...moment, reports: { calendar: calendarRange(fullDay) } })
