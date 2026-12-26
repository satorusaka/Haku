import {
  type WidgetRef, background, calendarInput, clip, clock, fitList, frame, joined, level, modify, optional, padding, paint,
  preview, repeatList, strip, text, textSetting, timeline, tone, value, when, widget,
} from 'haku-sdk/widgets'
import { keep } from './calendar-chip.ts'
import { pageInset, sizedPageLayouts, palette } from './clock-date.ts'
import { complicationLines, places } from './complication-line.ts'
import { upcoming } from './programme.ts'
import { calendarRange, fullDay, moment } from './samples.ts'
import { column, row } from './weather-pages.ts'

// Day timeline: today as a Full Page, drawn against the hours, with what is on now and what comes next in words beside it.

const calendar = calendarInput('calendar', { span: 'upcoming', maxItems: 80 }, { multiple: {} })
type Item = Readonly<Record<string, WidgetRef>>

const name = (ref: Parameters<typeof text>[0], size: number, weight = 550) => text(ref, 'title', { size, weight, lines: 1, numerals: 'proportional' })
const small = { size: 14, weight: 550, numerals: 'proportional' } as const

/** An event as a block: its name, and with room when it starts and where. Its height shows when it ends. */
const block = (tall: boolean) => (item: Item) => modify(row({ align: 'stretch', justify: 'start', gap: 8 },
  // A short event keeps its whole height for the name, so only the strip is set in from the top and bottom.
  tall ? strip(item.color!, keep) : modify(strip(item.color!, keep), padding({ horizontal: 0, vertical: 4 })),
  column({ align: 'stretch', justify: tall ? 'start' : 'center', gap: 2, fill: true },
    { ...text(item.title!, 'title', { size: tall ? 15 : 12, weight: 550, lines: 1, numerals: 'proportional', ...(tall ? {} : { leading: 'tight' as const }) }), accent: true },
    ...(tall ? [row({ justify: 'start', gap: 6 },
      { ...value(item.start!, { format: 'time', typography: { size: 12, weight: 450, numerals: 'proportional' } }), accent: true }, when({ ...text(item.location!, 'label', { size: 12, lines: 1, leading: 'normal' }), accent: true }, { field: item.location!, present: true }))] : []))),
padding(tall ? 6 : { horizontal: 6, vertical: 0 }), background('accentWash'), tone(item.color!, keep))
const chip = (item: Item) => modify(row({ align: 'stretch', justify: 'start', gap: 7 }, strip(item.color!, keep), { ...name(item.title!, 14), accent: true }),
  padding({ horizontal: 7, vertical: 4 }), background('accentWash'), clip(7), tone(item.color!, keep))
const begun = (item: Item) => ({ field: item.start!, after: clock.now, not: true })
const mono = (weight: number) => ({ family: 'mono', size: 12, weight, leading: 'tight' }) as const
/** The all-day events of today in a line, then the ones with a time against the hours. */
const day = modify(column({ align: 'stretch', fill: true, gap: 8 },
  repeatList(calendar.events, { axis: 'horizontal', limit: 3, gap: 6, item: chip,
    filter: item => [{ field: item.allDay!, equals: true }, begun(item), { field: item.end!, after: clock.now }],
    remainder: ({ text: more }) => level(text(more, 'label', { size: 12 }), 'secondary') }),
  timeline(calendar.events, {
    start: item => item.start!, end: item => item.end!, filter: item => [{ field: item.allDay!, equals: false }],
    item: block(true), brief: block(false), tall: 50, least: 18,
    mark: time => row({}, when(value(time, { format: 'hour', level: 'tertiary', typography: mono(500) }), { field: clock.h12, equals: false }),
      when(value(time, { format: 'hourOfDay', level: 'tertiary', typography: mono(500) }), { field: clock.h12, equals: true })),
    now: paint(text(joined(':', clock.hours, clock.minutes), 'label', mono(600)), 'accent'),
  })), frame('fill'))

/** What is on now, then what comes next. */
const upNext = (size: number) => modify(column({ align: 'stretch', justify: 'start' }, fitList(calendar.events, {
  limit: 2, remainder: false, key: item => item.id, end: item => item.end, sortBy: item => item.start, mark: upcoming,
  filter: (item, { marked }) => [{ field: item.allDay!, equals: false }, { any: [begun(item), { field: marked, equals: true }] }],
  empty: level(text('Nothing coming up', 'label', { size: 16 }), 'secondary'),
  row: (item, { marked }) => column({ align: 'stretch' }, modify(row({ align: 'stretch', justify: 'start', gap: 12 }, strip(item.color!, keep), column({ align: 'start', gap: 3, fill: true },
    when(row({ gap: 4, justify: 'start' }, paint(text('Now, until', 'label', small), 'accent'), paint(value(item.end!, { format: 'time', typography: small }), 'accent')), begun(item)),
    when(row({ gap: 4, justify: 'start' }, paint(text('Next, in', 'label', small), 'accentSecondary'), paint(value(item.start!, { format: 'duration', direction: 'until', typography: small }), 'accentSecondary')), { field: marked, equals: true }),
    name(item.title!, size), optional(level(text(item.location!, 'label', { size: 14, lines: 1 }), 'secondary')))), padding({ horizontal: 0, vertical: 8 }))),
})), frame({ height: size > 20 ? 172 : 158 }))

const heading = (size: number) => column({ gap: 1, align: 'start' }, name(clock.weekdayLong, size),
  row({ gap: size / 4 }, paint(name(clock.day, size), 'accentSecondary'), paint(name(clock.monthLong, size), 'accentSecondary')))

const landscape = (roomy: boolean) => {
  return { padding: pageInset(28, 36), root: row({ align: 'stretch', fill: true, gap: 30 },
    modify(column({ align: 'stretch', justify: 'between', fill: true }, heading(40), upNext(24),
      row({ gap: 22, justify: 'start' }, ...complicationLines(2, 15))), frame({ width: roomy ? 330 : 280 })),
    day) }
}
const portrait = (roomy: boolean) => {
  return { padding: pageInset(28, roomy ? 36 : 26), root: column({ align: 'stretch', fill: true, gap: 14 },
    row({ justify: 'between', align: 'start' }, heading(34), column({ gap: 8, align: 'end' }, ...complicationLines(2, 15))),
    upNext(20), day) }
}

const page = widget('haku.day-timeline', '1.0.1', 'Day timeline', [calendar], sizedPageLayouts(landscape, portrait), { label: textSetting('Name', 'Day timeline') }, palette, undefined, places(2))

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(page, { ...moment, reports: { calendar: calendarRange(fullDay) } })
