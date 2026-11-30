import { bind, Caption, defineWidget, format, HStack, item, Label, not, Repeat, setting, Text, Title, VStack } from '../src/index.ts'

// A plain Calendar widget for calendar.events.v1 (HAK-133), so a page can hold the calendar Smart rotate brings
// forward when an event starts (ADR-026). Visual polish is HAK-119.
const when = (path: (field: string) => { bind: string }) => [
  Caption('All day', { when: path('allDay') }),
  Caption(format.time(path('start')), { when: not(path('allDay')) }),
]
const row = HStack([...when(item), Text(item('title'), { lines: 1 })], { gap: 2 })
const empty = Text('No upcoming events', { when: not(bind('calendar.events.0')) })
const next = (field: string) => bind('calendar.events.0.' + field)

export default defineWidget({
  key: 'haku.calendar', release: '1.0.0', title: 'Calendar',
  inputs: { calendar: 'calendar.events.v1' },
  settings: { label: 'Calendar' },
  layouts: {
    '2x2': VStack([
      Label(setting('label')),
      Title(next('title'), { lines: 2, when: next('title') }),
      ...when(next),
      Caption(format.relative(next('start')), { when: not(next('allDay')) }),
      empty,
    ]),
    '4x2': VStack([Label(setting('label')), Repeat('calendar.events', 3, row, { gap: 1 }), empty]),
    '4x4': VStack([Label(setting('label')), Repeat('calendar.events', 7, row, { gap: 1 }), empty]),
    '2x1': HStack([Text(next('title'), { lines: 1, when: next('title') }), ...when(next), empty], { justify: 'between' }),
  },
  preview: {
    inputs: {
      calendar: {
        events: [
          { title: 'School run', start: '2026-11-30T08:15:00.000Z', end: '2026-11-30T08:45:00.000Z', allDay: false, calendar: 'Family' },
          { title: 'Bins out', start: '2026-11-30T00:00:00.000Z', end: '2026-12-01T00:00:00.000Z', allDay: true, calendar: 'Family' },
          { title: 'Dinner with Sam', start: '2026-11-30T19:00:00.000Z', end: '2026-11-30T21:00:00.000Z', allDay: false, calendar: 'Family' },
        ],
      },
    },
  },
})
