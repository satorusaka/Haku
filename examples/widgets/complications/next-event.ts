import { clock, concat, defineComplication, fmt, input, pick } from 'haku-sdk/widgets'
import { events, moment } from './samples.ts'

// The next event in any calendar, after its time: "15:00 Dentist". All-day events have no time to wait for.
const calendar = input('calendar', 'calendar.events.v1', { multiple: { combine: { events: { by: ['start'] } } } })
const next = pick('next', calendar.all('events'), item => [{ field: item.start!, after: clock.now }, { field: item.allDay!, equals: false }])
const { start, title } = next.item
const any = [{ field: next.count, above: 0 }]
const at = fmt.when([{ field: start!, days: 1 }], fmt.time(start!), concat(fmt.weekday(start!), ' ', fmt.time(start!)))

export default defineComplication({
  key: 'haku.next-event', release: '1.0.0', title: 'Next event', shape: 'inline', inputs: [calendar], picks: [next],
  content: {
    icon: 'event', text: fmt.when(any, title!, 'No events'), label: fmt.when(any, at),
    spoken: fmt.when(any, concat('Next: ', title!, ', ', at), 'No events coming up'), short: 'Events',
  },
  preview: { ...moment, reports: { calendar: events } },
})
