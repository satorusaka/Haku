// Reads calendar files in a process of its own (HAK-551), started by calendar.ts under Node's permission model with an
// empty environment. It gets a file's bytes and the dates wanted, and answers with events. It never sees the address.
// It reads what a CalDAV server answers too (HAK-557): with a query its events, and without one what it lists.
import { readMultistatus } from './calendar-dav.ts'
import type { DavItem } from './calendar-dav.ts'
import { readCalendarFile } from './calendar-file.ts'
import type { CalendarFile, CalendarQuery } from './calendar-file.ts'

export type CalendarJob = { bytes: Uint8Array; query: CalendarQuery; dav?: boolean } | { bytes: Uint8Array; query?: undefined; dav: true }
export type CalendarAnswer = { file: CalendarFile | null } | { items: DavItem[] | null } | { error: string }

function answer({ bytes, query, dav }: CalendarJob): CalendarAnswer {
  const text = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('utf8')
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
