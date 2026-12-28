import {
  type WidgetRef, alternatives, calendarInput, clock, fitList, fixedSize, frame, layoutPriority, level, modify, padding, paint, preview, rule, strip, text, textSetting,
  value, when, widget,
} from 'haku-sdk/widgets'
import { keep } from './calendar-chip.ts'
import { pageCaption, pageInset, sizedPageLayouts, palette } from './clock-date.ts'
import { complicationLinesIn, complicationRow, places } from './complication-line.ts'
import { moreLine } from './more-line.ts'
import { calendarRange, fullDay, moment } from './samples.ts'
import { column, row } from './weather-pages.ts'

// Programme: the day as a Full Page, set like a printed programme. What is on now takes the key colour, what comes next
// the full ink, and the rest stays quiet.

const calendar = calendarInput('calendar', { span: 'upcoming', maxItems: 80 }, { multiple: {} })
type Item = Readonly<Record<string, WidgetRef>>
/** What starts next: the first event with a time that hasn't begun. */
export const upcoming = (item: Item) => [{ field: item.allDay!, equals: false }, { field: item.start!, after: clock.now }]
/** Sizes: the title, the time, a row, the time's column, and the width for places, 0 without room. */
type Look = { title: number; mono: number; line: number; time: number; places: number }

const list = (look: Look, days: number) => {
  const mono = { family: 'mono', size: look.mono, weight: 500 } as const
  const note = { size: 14, weight: 450, numerals: 'proportional' } as const
  const entry = (item: Item, { marked }: { marked: WidgetRef }) => {
    const timed = { field: item.allDay!, equals: false }, begun = { field: item.start!, after: clock.now, not: true }, next = { field: marked, equals: true }
    const now = [begun, timed] as const, later = [{ field: item.start!, after: clock.now }, { field: marked, equals: false }] as const
    const quiet = later.map(condition => ({ any: [condition, { field: item.allDay!, equals: true }] }))
    const title = text(item.title!, 'title', { family: 'serif', size: look.title, weight: 360, lines: 1, numerals: 'proportional', leading: 'normal' })
    const time = (tint: 'secondary' | 'tertiary') => value(item.start!, { format: 'time', allDay: item.allDay, level: tint, typography: mono })
    return column({ align: 'stretch', gap: 0 }, rule(), modify(row({ align: 'center', gap: look.places ? 14 : 10 },
      modify(row({ justify: 'start' }, when(time('secondary'), { any: [begun, next] }), when(time('tertiary'), ...later)), frame({ width: look.time })),
      modify(strip(item.color!, keep), frame({ height: 26 })),
      modify(row({ justify: 'start', fill: true }, when(paint(title, 'accent'), ...now), when(title, next), when(level(title, 'secondary'), ...quiet)), layoutPriority(1)),
      when(row({ gap: 4 }, level(text('until', 'label', note), 'secondary'), value(item.end!, { format: 'time', level: 'secondary', typography: note })), ...now),
      when(row({ gap: 4 }, level(text('in', 'label', note), 'secondary'), value(item.start!, { format: 'duration', direction: 'until', level: 'secondary', typography: note })), next),
      ...(look.places ? [when(modify(row({ justify: 'end', fill: true }, level(text(item.location!, 'label', { ...note, lines: 1 }), 'tertiary')), frame({ width: look.places })), { field: item.location!, present: true }, ...quiet)] : [])), frame({ height: look.line })))
  }
  return modify(fitList(calendar.events, {
    limit: 24, days, key: item => item.id, end: item => item.end, sortBy: item => item.start, groupBy: item => item.start, mark: upcoming, row: entry,
    // Events under way since an earlier day belong to today, which needs no heading under the date.
    leading: () => text('', 'caption', { size: 8 }),
    heading: day => modify(value(day, { format: 'relativeDay', level: 'secondary', typography: { family: 'mono', size: 13, weight: 500, transform: 'uppercase' } }), padding({ horizontal: 0, vertical: 8 })),
    empty: level(text('No upcoming events', 'title', { family: 'serif', size: look.title, weight: 360, leading: 'normal' }), 'secondary'),
    remainder: moreLine({ one: 'event', other: 'events', size: 14 }),
  }), frame('fill'))
}

const date = row({ gap: 9, justify: 'start' }, ...[clock.weekdayLong, clock.day, clock.monthLong].map(part => modify(pageCaption(part, 15), fixedSize())))
/** The date with the complications beside it, or under it on a page too narrow for both. */
const head = () => {
  const lines = (room: 'names' | 'readings' | 'short') => complicationLinesIn(room, 3, 14, { axis: 'horizontal', align: 'center', justify: 'start', gap: 20 })
  const beside = (room: 'names' | 'readings') => row({ justify: 'between', align: 'center', gap: 20 }, date, lines(room))
  return alternatives(beside('names'), beside('readings'), column({ align: 'start', gap: 8 }, date, lines('names')), column({ align: 'start', gap: 8 }, date, lines('short')))
}

const landscape = (roomy: boolean) => {
  return { padding: pageInset(28, 44), root: column({ align: 'stretch', fill: true, gap: 14 }, head(),
    list({ title: 32, mono: 15, line: roomy ? 60 : 46, time: 74, places: 210 }, 7)) }
}
const portrait = (roomy: boolean) => {
  return { padding: pageInset(28, roomy ? 36 : 26), root: column({ align: 'stretch', fill: true, gap: 18 }, column({ align: 'start', gap: 10 }, date, complicationRow(3, 14, { gap: roomy ? 20 : 14 })),
    list({ title: 25, mono: 13, line: 60, time: 64, places: roomy ? 150 : 0 }, 14)) }
}

const programme = widget('haku.programme', '1.0.1', 'Programme', [calendar], sizedPageLayouts(landscape, portrait), { label: textSetting('Name', 'Programme') }, palette, undefined,
  places(3))

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(programme, { ...moment, reports: { calendar: calendarRange(fullDay) } })
