import { and, bind, Caption, defineWidget, format, HStack, item, Label, ne, not, Repeat, setting, Shape, Spacer, text, Text, Title, Value, VStack } from '../src/index.ts'

// Calendar (ADR-032, HAK-140) for calendar.events.v1 (HAK-133): the next event on the surface with a countdown, no well.
const next = (field: string) => bind('calendar.events.0.' + field)
const upcoming = and(next('title'), not(next('allDay')))
const caption = (text: string) => HStack([Shape('circle', 'accent'), Caption(text)], { gap: 2 })
const when = (path: (field: string) => { bind: string }) => [
  Caption('All day', { when: path('allDay') }),
  Caption(format.time(path('start')), { when: not(path('allDay')) }),
]
const span = HStack([Label(format.time(next('start'))), Label('–'), Label(format.time(next('end')))], { gap: 1, when: upcoming })
const details = VStack([
  Title(next('title'), { lines: 1, when: next('title') }),
  VStack([span, Label('All day', { when: next('allDay') }), Label(next('calendar'), { lines: 1, when: next('calendar') })], { gap: 0 }),
], { gap: 1 })
const minutes = format.minutes(next('start'))
const countdown = VStack([Value(minutes, { transition: 'numberRoll' }), Caption('min to go')], { align: 'end', gap: 1, when: and(upcoming, ne(minutes, '0')) })
const row = HStack([...when(item), Text(item('title'), { lines: 1 })], { gap: 2 })
const empty = Label('No upcoming events', { when: not(bind('calendar.events.0')) })

export default defineWidget({
  key: 'haku.calendar', release: '2.1.1', title: 'Calendar',
  inputs: { calendar: 'calendar.events.v1' },
  settings: { label: text('Name', 'Calendar') },
  layouts: {
    '2x2': VStack([caption('Next up'), Spacer(), details, empty], { gap: 0 }),
    '4x2': VStack([caption('Next up'), Spacer(), HStack([details, Spacer(), countdown], { align: 'end' }), empty], { gap: 0 }),
    '4x4': VStack([Caption(setting('label')), Repeat('calendar.events', 7, row, { gap: 1.5 }), empty], { gap: 2 }),
    // The start time rides on the caption row, so the title has the whole width.
    '2x1': VStack([
      HStack([Shape('circle', 'accent'), Caption('Next up'), Spacer(), ...when(next)], { gap: 2 }),
      Title(next('title'), { lines: 1, when: next('title') }), empty,
    ], { gap: 1, justify: 'center' }),
  },
  preview: {
    inputs: {
      calendar: {
        events: [
          { title: 'Design review', start: '2026-11-30T09:30:00.000Z', end: '2026-11-30T10:15:00.000Z', allDay: false, calendar: 'Studio room' },
          { title: 'Bins out', start: '2026-11-30T00:00:00.000Z', end: '2026-12-01T00:00:00.000Z', allDay: true, calendar: 'Family' },
          { title: 'Dinner with Sam', start: '2026-11-30T19:00:00.000Z', end: '2026-11-30T21:00:00.000Z', allDay: false, calendar: 'Family' },
        ],
      },
    },
  },
})
