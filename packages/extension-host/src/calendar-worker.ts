// Reads calendar files in a process of its own (HAK-551), started by calendar.ts under Node's permission model with an
// empty environment. It gets a file's bytes and the dates wanted, and answers with events. It never sees the address.
import { readCalendarFile } from './calendar-file.ts'
import type { CalendarFile, CalendarQuery } from './calendar-file.ts'

export type CalendarJob = { bytes: Uint8Array; query: CalendarQuery }
export type CalendarAnswer = { file: CalendarFile | null } | { error: string }

process.on('message', ({ bytes, query }: CalendarJob) => {
  let answer: CalendarAnswer
  try { answer = { file: readCalendarFile(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('utf8'), query) } }
  catch { answer = { error: 'Haku couldn’t read the calendar.' } }
  process.send?.(answer)
})
