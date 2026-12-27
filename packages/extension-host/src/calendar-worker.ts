// Reads calendar files in a process of its own (HAK-551), started by calendar.ts under Node's permission model with an
// empty environment. It gets a file's bytes and the dates wanted, and answers with events. It never sees the address.
// It reads what a CalDAV server answers too (HAK-557): with a query its events, and without one what it lists. Tasks
// (HAK-779) are read and marked done here as well.
import { readMultistatus } from './calendar-dav.ts'
import type { DavItem } from './calendar-dav.ts'
import { readCalendarFile } from './calendar-file.ts'
import type { CalendarFile, CalendarQuery } from './calendar-file.ts'
import { markTask, readTasks } from './calendar-tasks.ts'
import type { FileTask, TaskMark, TaskMarked } from './calendar-tasks.ts'

export type CalendarJob = { bytes: Uint8Array; query: CalendarQuery; dav?: boolean } | { bytes: Uint8Array; query?: undefined; dav: true }
  | { bytes: Uint8Array; tasksIn: string } | { mark: TaskMark }
export type CalendarAnswer = { file: CalendarFile | null } | { items: DavItem[] | null } | { tasks: (FileTask & { href: string })[] | null } | { marked: TaskMarked | null } | { error: string }

function answer(job: CalendarJob): CalendarAnswer {
  if ('mark' in job) return { marked: markTask(job.mark) }
  const { bytes } = job
  const text = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('utf8')
  if ('tasksIn' in job) return { tasks: readMultistatus(text)?.flatMap(({ href, data }) => data === null ? [] : readTasks(data, job.tasksIn).map(task => ({ ...task, href }))) ?? null }
  const { query, dav } = job
  if (!dav) return { file: readCalendarFile(text, query) }
  const items = readMultistatus(text)
  if (!query) return { items }
  const files = items?.flatMap(({ data }) => data ?? [])
  if (!files) return { file: null }
  return { file: files.length ? readCalendarFile(files.join('\r\n'), query) : { name: null, events: [], truncated: false } }
}

process.on('message', (job: CalendarJob) => {
  let result: CalendarAnswer
  try { result = answer(job) } catch { result = { error: 'Haku couldn’t read the calendar.' } }
  process.send?.(result)
})
