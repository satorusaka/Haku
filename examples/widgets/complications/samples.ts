import { forecast as sampleForecast, moment, nowPlaying } from '../samples.ts'

// Made-up data the complications are shown with before a resource is chosen, at 10:09 on Saturday 12 December 2026.
export { moment }
export const forecast = sampleForecast()
export const song = nowPlaying

const entry = (name: string) => ({ key: 'sample', name, color: 'blue', index: 0, availability: 'ready' })
const event = (title: string, start: string, end: string) => ({ title, start: `2026-12-12T${start}:00+08:00`, end: `2026-12-12T${end}:00+08:00`, allDay: false })
export const events = { entries: [{ entry: entry('Home'), events: [event('Dentist', '15:00', '16:00'), event('Dinner with Mei', '19:30', '21:00')] }] }
const task = (id: string, title: string, due: string | null) => ({ id, title, done: false, due, timed: false, doneAt: null })
export const tasks = { entries: [{ entry: entry('Home'), open: 3, items: [task('1', 'Water the plants', '2026-12-12'), task('2', 'Pay the gas bill', '2026-12-14'), task('3', 'Buy stamps', null)] }] }
