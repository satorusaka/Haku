import { clock, concat, defineComplication, fmt, input, pick } from 'haku-sdk/widgets'
import { events, moment } from './samples.ts'

// How many of today’s events aren’t over.
const calendar = input('calendar', 'calendar.events.v1', { multiple: { combine: { events: { by: ['start'] } } } })
const left = pick('left', calendar.all('events'), item => [{ field: item.end!, after: clock.now }, { field: item.start!, days: 1 }])

export default defineComplication({
  key: 'haku.events-left', release: '1.0.0', title: 'Events left today', shape: 'inline', inputs: [calendar], picks: [left],
  content: { icon: 'event_upcoming', text: left.count, label: 'Events today', spoken: concat(left.count, fmt.when([{ field: left.count, equals: 1 }], ' event', ' events'), ' left today'), short: 'Events' },
  preview: { ...moment, reports: { calendar: events } },
})
