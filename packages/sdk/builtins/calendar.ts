import {
  and, bind, Caption, choice, clamp, defineWidget, eq, fallback, format, fromInput, gt, HStack, includes, item, Label, list, lt, match,
  ne, not, or, Repeat, setting, Shape, Spacer, text, Text, Title, Value, VStack,
} from '../src/index.ts'

// Calendar (ADR-032, HAK-140) for calendar.events.v1 (HAK-133). A calendar set merges calendars from any integration on
// the server (HA round-out part 3), so this widget only reads the standard report: each event may name its calendar and
// its place in the set (calendarIndex), which picks its dot from the theme's series colours.
//
// Small sizes show the next event of the chosen calendars on the surface with a countdown; the 4×4 is an agenda of the
// next 1, 3 or 7 days under day headings.
const days = match(setting('days'), { 1: 1, 3: 3, 7: 7 }, 1)
// The Owner's Calendars setting hides calendars by name; unset, every calendar shows.
const chosen = or(not(setting('calendars')), includes(setting('calendars'), item('calendar')))
// An event already under way counts as today's.
const dayOf = clamp(format.dayOffset(item('start')), 0, 7)
const upcoming = and(item('title'), not(item('allDay')))
const dot = Shape('circle', { series: fallback(item('calendarIndex'), 0) })
const caption = (label: string) => HStack([Shape('circle', 'accent'), Caption(label)], { gap: 2 })
const when = [
  Caption('All day', { when: item('allDay') }),
  Caption(format.time(item('start')), { when: not(item('allDay')) }),
]
const later = gt(dayOf, 0)
const span = HStack([
  Label(format.day(item('start')), { when: later }),
  Label(format.time(item('start'))), Label('–'), Label(format.time(item('end'))),
], { gap: 1, when: upcoming })
const details = VStack([
  Title(item('title'), { lines: 1, when: item('title') }),
  VStack([
    span,
    HStack([Label(format.day(item('start')), { when: later }), Label('All day')], { gap: 1, when: item('allDay') }),
    Label(item('calendar'), { lines: 1, when: item('calendar') }),
  ], { gap: 0 }),
], { gap: 1 })
const minutes = format.minutes(item('start'))
const countdown = VStack([Value(minutes, { transition: 'numberRoll' }), Caption('min to go')], {
  align: 'end', gap: 1, when: and(upcoming, eq(dayOf, 0), ne(minutes, '0')),
})
/** The first event of the chosen calendars, drawn by `template`. */
const nextUp = (template: Parameters<typeof Repeat>[2]) => Repeat('calendar.events', 1, template, { where: chosen })
const empty = Label('No upcoming events', { when: not(bind('calendar.events.0')) })

// The agenda row from Haku DS (Catalog · Calendar · HA proposal): a dot in the calendar's colour, the title over its
// time, and the calendar's name on the right.
const quiet = (value: Parameters<typeof Label>[0]) => Label(value, { color: 'secondary' })
const agendaRow = HStack([
  dot,
  VStack([
    Text(item('title'), { lines: 1 }),
    Label('All day', { color: 'secondary', when: item('allDay') }),
    HStack([quiet(format.time(item('start'))), quiet('–'), quiet(format.time(item('end')))], { gap: 1, when: not(item('allDay')) }),
  ], { gap: 0 }),
  Spacer(),
  Label(item('calendar'), { color: 'secondary', lines: 1, when: item('calendar') }),
], { gap: 2 })
const heading = Caption(fallback(match(dayOf, { 0: 'Today' }), format.day(item('start'))))
const agenda = Repeat('calendar.events', 6, agendaRow, {
  gap: 1.5, where: and(lt(dayOf, days), chosen), groupBy: { value: dayOf, heading },
})

export default defineWidget({
  key: 'haku.calendar', release: '2.2.0', title: 'Calendar',
  inputs: { calendar: 'calendar.events.v1' },
  settings: {
    label: text('Name', 'Calendar'),
    days: choice('Days', [{ value: '1', label: '1 day' }, { value: '3', label: '3 days' }, { value: '7', label: '7 days' }], '1'),
    calendars: list('Calendars', fromInput('calendar', 'calendars'), { max: 8, default: null }),
  },
  layouts: {
    '2x2': VStack([caption('Next up'), Spacer(), nextUp(details), empty], { gap: 0 }),
    '4x2': VStack([caption('Next up'), Spacer(), nextUp(HStack([details, Spacer(), countdown], { align: 'end' })), empty], { gap: 0 }),
    '4x4': VStack([Caption(setting('label')), agenda, empty], { gap: 2 }),
    // The start time rides on the caption row, so the title has the whole width.
    '2x1': VStack([
      nextUp(VStack([
        HStack([Shape('circle', 'accent'), Caption('Next up'), Spacer(), ...when], { gap: 2 }),
        Title(item('title'), { lines: 1, when: item('title') }),
      ], { gap: 1 })),
      empty,
    ], { gap: 1, justify: 'center' }),
  },
  preview: {
    settings: { days: '3' },
    inputs: {
      calendar: {
        calendars: ['Work', 'Family', 'Jimmy'],
        events: [
          { title: 'Design review', start: '2026-11-30T10:00:00.000Z', end: '2026-11-30T10:45:00.000Z', allDay: false, calendar: 'Work', calendarIndex: 0 },
          { title: 'Swim class', start: '2026-11-30T16:30:00.000Z', end: '2026-11-30T17:30:00.000Z', allDay: false, calendar: 'Family', calendarIndex: 1 },
          { title: 'Dinner with Mei', start: '2026-11-30T19:30:00.000Z', end: '2026-11-30T21:00:00.000Z', allDay: false, calendar: 'Jimmy', calendarIndex: 2 },
          { title: 'Bin day', start: '2026-12-01T00:00:00.000Z', end: '2026-12-02T00:00:00.000Z', allDay: true, calendar: 'Family', calendarIndex: 1 },
          { title: 'Sprint planning', start: '2026-12-01T09:30:00.000Z', end: '2026-12-01T10:30:00.000Z', allDay: false, calendar: 'Work', calendarIndex: 0 },
        ],
      },
    },
  },
})
