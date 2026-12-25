import {
  type WidgetNode, type WidgetRef, background, calendarInput, clip, clock, fitList, frame, level, minical, modify, optional, padding, paint,
  preview, scaleToFill, slotDeclaration, stack, strip, text, textSetting, tone, value, when, widget,
} from 'haku-sdk/widgets'
import { keep } from './calendar-chip.ts'
import { pageInset, pageLayouts, pageNumeral, palette } from './clock-date.ts'
import { complicationLine } from './complication-line.ts'
import { calendarRange, fullDay, moment } from './samples.ts'
import { column, row, scaler } from './weather-pages.ts'

// Agenda: the day as a Full Page. Today's date and month beside a list that rolls into the next days, so a quiet day
// still has something to show. Drawn once at the compact size and stepped up by size class, as the clock pages are.

const calendar = calendarInput('calendar', { span: 'month', maxItems: 80 }, { multiple: {} })
type Scale = (n: number) => number
type Item = Readonly<Record<string, WidgetRef>>

const name = (ref: Parameters<typeof text>[0], size: number) => text(ref, 'title', { size, weight: 550, lines: 1, numerals: 'proportional' })
const mono = (r: Scale) => ({ family: 'mono', size: r(13), weight: 500 }) as const

/** One event: its calendar's colour, name and place, and when it starts and ends. */
const event = (r: Scale) => (item: Item) => modify(row({ align: 'stretch', gap: r(10) }, strip(item.color!, keep),
  column({ gap: r(1), fill: true, justify: 'center', align: 'start' }, name(item.title!, r(17)),
    optional(level(text(item.location!, 'label', { size: r(13), lines: 1 }), 'secondary'))),
  column({ align: 'end', justify: 'center', gap: r(1) },
    value(item.start!, { format: 'time', allDay: item.allDay, typography: mono(r) }),
    when(value(item.end!, { format: 'time', level: 'secondary', typography: mono(r) }), { field: item.allDay!, equals: false }))),
padding({ horizontal: r(9), vertical: r(7) }), background('accentWash'), clip(r(9)), tone(item.color!, keep))

/** Today's events and the ones after, as many whole rows as fit, up to `days` ahead. */
const list = (r: Scale, days: number) => modify(column({ align: 'stretch', fill: true }, fitList(calendar.events, {
  limit: 30, days, key: item => item.id, end: item => item.end, sortBy: item => item.start, groupBy: item => item.start,
  leading: () => paint(text('Today', 'caption', { ...mono(r), weight: 600, transform: 'uppercase' }), 'accent'),
  heading: day => value(day, { format: 'relativeDay', typography: { ...mono(r), transform: 'uppercase' } }),
  emptyDay: modify(level(text('No more events', 'label', { size: r(16) }), 'secondary'), padding({ horizontal: 0, vertical: r(7) })),
  empty: level(text('No upcoming events', 'label', { size: r(16) }), 'secondary'),
  row: event(r), remainderBy: item => item.color, remainderTinted: 'keep', remainderSize: r(13), remainderNoun: { one: 'event', other: 'events' },
})), frame('fill'))

const date = (r: Scale): WidgetNode => row({ gap: r(8), align: 'center', justify: 'start' }, pageNumeral(clock.day, r(112), { weight: 430 }, 'start', 1.16),
  column({ gap: 0, align: 'start' }, name(clock.weekdayLong, r(28)),
    row({ gap: r(8) }, paint(name('Week', r(28)), 'accentSecondary'), paint(name(clock.weekNumber, r(28)), 'accentSecondary'))))
const month = (align: 'start' | 'end', vertical: 'start' | 'end') =>
  modify(modify(minical(calendar.events), frame({ width: 200, height: 150 })), scaleToFill({ min: 0.5, max: 3, align, vertical }))
const lines = (r: Scale) => row({ gap: r(22), justify: 'start' }, complicationLine('first', r(15)), complicationLine('second', r(15)))

const landscape = (k: number) => {
  const r = scaler(k)
  return { padding: pageInset(k, 28, 36), root: row({ align: 'stretch', fill: true, gap: r(40) },
    modify(column({ align: 'stretch', justify: 'between', fill: true, gap: r(16) }, date(r), month('start', 'end'), lines(r)), frame({ width: r(300) })),
    list(r, k === 1 ? 3 : 5)) }
}
const portrait = (k: number) => {
  const r = scaler(k)
  // A small upright screen leaves the month out, so the list keeps its height.
  const head = k === 1 ? column({ align: 'stretch', gap: r(14) }, date(r), lines(r))
    : modify(row({ align: 'stretch', gap: r(24) },
      modify(column({ align: 'start', justify: 'between', fill: true }, date(r), lines(r)), frame({ width: r(300), height: r(158) })), month('end', 'start')), frame({ height: r(166) }))
  return { padding: pageInset(k, 28, k === 1 ? 26 : 36), root: column({ align: 'stretch', fill: true, gap: r(24) }, head, list(r, 14)) }
}

const agenda = widget('haku.agenda', '1.0.0', 'Agenda', [calendar], pageLayouts(landscape, portrait), { label: textSetting('Name', 'Agenda') }, palette, undefined, {
  first: slotDeclaration(['inline', 'text'], { lines: 1 }),
  second: slotDeclaration(['inline', 'text'], { lines: 1 }),
})

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(agenda, { ...moment, reports: { calendar: calendarRange(fullDay) } })
