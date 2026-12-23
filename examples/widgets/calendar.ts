import { preview } from 'haku-sdk/widgets'
import { moment, calendarRange } from './samples.ts'
import { upcoming } from './upcoming.ts'
const base = upcoming('demo.calendar', 'Up Next', 'calendar.range.v1',{one:'event',other:'events'})

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, reports: { schedule: calendarRange() } })
