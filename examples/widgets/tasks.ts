import { preview } from 'haku-sdk/widgets'
import { moment, tasks } from './samples.ts'
import { upcoming } from './upcoming.ts'
const base = upcoming('demo.tasks', 'Deadlines', 'demo.tasks.v1',{one:'task',other:'tasks'})

// Made-up sample data for the catalog and the loading skeleton (doc 30).
export default preview(base, { ...moment, reports: { schedule: { events: tasks } } })
