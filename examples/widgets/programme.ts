import {
  type WidgetRef, calendarInput, clock, fitList, frame, layoutPriority, level, modify, padding, paint, preview, rule, strip, text, textSetting,
  value, when, widget,
} from 'haku-sdk/widgets'
import { keep } from './calendar-chip.ts'
import { pageCaption, pageInset, pageLayouts, palette } from './clock-date.ts'
import { complicationLines, places } from './complication-line.ts'
import { moreLine } from './more-line.ts'
import { calendarRange, fullDay, moment } from './samples.ts'
import { column, row, scaler } from './weather-pages.ts'

// Programme: the day as a Full Page, set like a printed programme. What is on now takes the key colour, what comes next
// the full ink, and the rest stays quiet.

const calendar = calendarInput('calendar', { span: 'upcoming', maxItems: 80 }, { multiple: {} })
type Scale = (n: number) => number
type Item = Readonly<Record<string, WidgetRef>>
/** What starts next: the first event with a time that hasn't begun. */
export const upcoming = (item: Item) => [{ field: item.allDay!, equals: false }, { field: item.start!, after: clock.now }]
/** Sizes before the page's scale: the title, a row, the time's column, and the width for places, 0 without room. */
type Look = { title: number; line: number; time: number; places: number }

const list = (r: Scale, look: Look, days: number) => {
  const mono = { family: 'mono', size: r(look.places ? 15 : 13), weight: 500 } as const
  const note = { size: r(14), weight: 450, numerals: 'proportional' } as const
  const entry = (item: Item, { marked }: { marked: WidgetRef }) => {
    const timed = { field: item.allDay!, equals: false }, begun = { field: item.start!, after: clock.now, not: true }, next = { field: marked, equals: true }
    const now = [begun, timed] as const, later = [{ field: item.start!, after: clock.now }, { field: marked, equals: false }] as const
    const quiet = later.map(condition => ({ any: [condition, { field: item.allDay!, equals: true }] }))
    const title = text(item.title!, 'title', { family: 'serif', size: r(look.title), weight: 360, lines: 1, numerals: 'proportional', leading: 'normal' })
    const time = (tint: 'secondary' | 'tertiary') => value(item.start!, { format: 'time', allDay: item.allDay, level: tint, typography: mono })
    return column({ align: 'stretch', gap: 0 }, rule(), modify(row({ align: 'center', gap: r(look.places ? 14 : 10) },
      modify(row({ justify: 'start' }, when(time('secondary'), { any: [begun, next] }), when(time('tertiary'), ...later)), frame({ width: r(look.time) })),
      modify(strip(item.color!, keep), frame({ height: r(26) })),
      modify(row({ justify: 'start', fill: true }, when(paint(title, 'accent'), ...now), when(title, next), when(level(title, 'secondary'), ...quiet)), layoutPriority(1)),
      when(row({ gap: r(4) }, level(text('until', 'label', note), 'secondary'), value(item.end!, { format: 'time', level: 'secondary', typography: note })), ...now),
      when(row({ gap: r(4) }, level(text('in', 'label', note), 'secondary'), value(item.start!, { format: 'duration', direction: 'until', level: 'secondary', typography: note })), next),
      ...(look.places ? [when(modify(row({ justify: 'end', fill: true }, level(text(item.location!, 'label', { ...note, lines: 1 }), 'tertiary')), frame({ width: r(look.places) })), { field: item.location!, present: true }, ...quiet)] : [])), frame({ height: r(look.line) })))
  }
  return modify(fitList(calendar.events, {
    limit: 24, days, key: item => item.id, end: item => item.end, sortBy: item => item.start, groupBy: item => item.start, mark: upcoming, row: entry,
    // Events under way since an earlier day belong to today, which needs no heading under the date.
    leading: () => text('', 'caption', { size: 8 }),
    heading: day => modify(value(day, { format: 'relativeDay', level: 'secondary', typography: { family: 'mono', size: r(13), weight: 500, transform: 'uppercase' } }), padding({ horizontal: 0, vertical: r(8) })),
    empty: level(text('No upcoming events', 'title', { family: 'serif', size: r(look.title), weight: 360, leading: 'normal' }), 'secondary'),
    remainder: moreLine({ one: 'event', other: 'events', size: r(14) }),
  }), frame('fill'))
}

const date = (r: Scale) => row({ gap: r(9), justify: 'start' }, pageCaption(clock.weekdayLong, r(15)), pageCaption(clock.day, r(15)), pageCaption(clock.monthLong, r(15)))
const lines = (r: Scale, gap: number) => row({ gap: r(gap), justify: 'start' }, ...complicationLines(3, r(14)))

const landscape = (k: number) => {
  const r = scaler(k)
  return { padding: pageInset(k, 28, 44), root: column({ align: 'stretch', fill: true, gap: r(14) }, row({ justify: 'between', align: 'center' }, date(r), lines(r, 20)),
    list(r, { title: k === 1 ? 32 : 34, line: k === 1 ? 46 : 60, time: 70, places: 210 }, 7)) }
}
const portrait = (k: number) => {
  const r = scaler(k), narrow = k === 1
  return { padding: pageInset(k, 28, narrow ? 26 : 36), root: column({ align: 'stretch', fill: true, gap: r(18) }, column({ align: 'start', gap: r(10) }, date(r), lines(r, narrow ? 14 : 20)),
    list(r, { title: narrow ? 25 : 30, line: 60, time: narrow ? 56 : 70, places: narrow ? 0 : 150 }, 14)) }
}

const programme = widget('haku.programme', '1.0.1', 'Programme', [calendar], pageLayouts(landscape, portrait), { label: textSetting('Name', 'Programme') }, palette, undefined,
  places(3))

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(programme, { ...moment, reports: { calendar: calendarRange(fullDay) } })
