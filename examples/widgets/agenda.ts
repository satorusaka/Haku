import {
  type WidgetNode, type WidgetRef, background, calendarInput, clip, clock, fitList, frame, level, minical, modify, optional, padding, paint,
  preview, scaleToFill, stack, strip, text, textSetting, tone, value, when, widget,
} from 'haku-sdk/widgets'
import { keep } from './calendar-chip.ts'
import { pageInset, sizedPageLayouts, pageNumeral, palette } from './clock-date.ts'
import { complicationLines, places } from './complication-line.ts'
import { moreLine } from './more-line.ts'
import { calendarRange, fullDay, moment } from './samples.ts'
import { column, row } from './weather-pages.ts'

// Agenda: the day as a Full Page. Today's date and month beside a list that rolls into the next days, so a quiet day
// still has something to show. A page with more room shows more days, and the month when upright; its type stays the same.

const calendar = calendarInput('calendar', { span: 'month', maxItems: 80 }, { multiple: {} })
type Item = Readonly<Record<string, WidgetRef>>

const name = (ref: Parameters<typeof text>[0], size: number) => text(ref, 'title', { size, weight: 550, lines: 1, numerals: 'proportional' })
const mono = { family: 'mono', size: 13, weight: 500 } as const

/** One event: its calendar's colour, name and place, and when it starts and ends. */
const event = (item: Item) => modify(row({ align: 'stretch', gap: 10 }, strip(item.color!, keep),
  column({ gap: 1, fill: true, justify: 'center', align: 'start' }, name(item.title!, 17),
    optional(level(text(item.location!, 'label', { size: 13, lines: 1 }), 'secondary'))),
  column({ align: 'end', justify: 'center', gap: 1 },
    value(item.start!, { format: 'time', allDay: item.allDay, typography: mono }),
    when(value(item.end!, { format: 'time', level: 'secondary', typography: mono }), { field: item.allDay!, equals: false }))),
padding({ horizontal: 9, vertical: 7 }), background('accentWash'), clip(9), tone(item.color!, keep))

/** Today's events and the ones after, as many whole rows as fit, up to `days` ahead. */
const list = (days: number) => modify(column({ align: 'stretch', fill: true }, fitList(calendar.events, {
  limit: 30, days, key: item => item.id, end: item => item.end, sortBy: item => item.start, groupBy: item => item.start,
  leading: () => paint(text('Today', 'caption', { ...mono, weight: 600, transform: 'uppercase' }), 'accent'),
  heading: day => value(day, { format: 'relativeDay', typography: { ...mono, transform: 'uppercase' } }),
  emptyDay: modify(level(text('No more events', 'label', { size: 16 }), 'secondary'), padding({ horizontal: 0, vertical: 7 })),
  empty: level(text('No upcoming events', 'label', { size: 16 }), 'secondary'),
  row: event, remainder: moreLine({ one: 'event', other: 'events', size: 13, marks: 'color', tinted: 'keep' }),
})), frame('fill'))

const date: WidgetNode = row({ gap: 8, align: 'center', justify: 'start' }, pageNumeral(clock.day, 112, { weight: 430 }, 'start', 1.16),
  column({ gap: 0, align: 'start' }, name(clock.weekdayLong, 28),
    row({ gap: 8 }, paint(name('Week', 28), 'accentSecondary'), paint(name(clock.weekNumber, 28), 'accentSecondary'))))
const month = (align: 'start' | 'end', vertical: 'start' | 'end') =>
  modify(modify(minical(calendar.events), frame({ width: 200, height: 150 })), scaleToFill({ min: 0.5, max: 3, align, vertical }))
const lines = row({ gap: 22, justify: 'start' }, ...complicationLines(2, 15))

const landscape = (roomy: boolean) => {
  return { padding: pageInset(28, 36), root: row({ align: 'stretch', fill: true, gap: 40 },
    modify(column({ align: 'stretch', justify: 'between', fill: true, gap: 16 }, date, month('start', 'end'), lines), frame({ width: 300 })),
    list(roomy ? 5 : 3)) }
}
const portrait = (roomy: boolean) => {
  // A small upright screen leaves the month out, so the list keeps its height.
  const head = !roomy ? column({ align: 'stretch', gap: 14 }, date, lines)
    : modify(row({ align: 'stretch', gap: 24 },
      modify(column({ align: 'start', justify: 'between', fill: true }, date, lines), frame({ width: 300, height: 158 })), month('end', 'start')), frame({ height: 166 }))
  return { padding: pageInset(28, roomy ? 36 : 26), root: column({ align: 'stretch', fill: true, gap: 24 }, head, list(14)) }
}

const agenda = widget('haku.agenda', '1.0.0', 'Agenda', [calendar], sizedPageLayouts(landscape, portrait), { label: textSetting('Name', 'Agenda') }, palette, undefined, places(2))

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(agenda, { ...moment, reports: { calendar: calendarRange(fullDay) } })
