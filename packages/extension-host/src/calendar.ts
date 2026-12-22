// Calendar files for modules (HAK-551): `ctx.readCalendar`. The file is fetched by the module's broker, under the same
// rules as its other requests, and read in one process shared by every module, which stops when nobody uses it.
import { fork } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { createBroker, RawResponse } from './broker.ts'
import type { CalendarFile, CalendarQuery } from './calendar-file.ts'
import type { CalendarAnswer, CalendarJob } from './calendar-worker.ts'

const here = dirname(fileURLToPath(import.meta.url))
// Source here, compiled in the `haku-sdk` package.
const workerPath = `${here}/calendar-worker.${import.meta.url.endsWith('.ts') ? 'ts' : 'js'}`
const library = fileURLToPath(new URL('..', import.meta.resolve('ical.js')))

/** The process that reads files: one at a time, each with a time limit. A file that breaks it fails alone. */
export function createCalendarReader({ jobMs = 10_000, idleMs = 30_000, memoryMb = 256 } = {}) {
  let child: ChildProcess | undefined
  let idle: NodeJS.Timeout | undefined
  let queue: Promise<unknown> = Promise.resolve()

  function stop() {
    clearTimeout(idle)
    child?.kill('SIGKILL')
    child = undefined
  }

  function started() {
    if (child) return child
    const next = fork(workerPath, [], {
      execArgv: ['--permission', `--allow-fs-read=${here}`, `--allow-fs-read=${library}`, `--max-old-space-size=${memoryMb}`],
      env: {}, stdio: ['ignore', 'ignore', 'ignore', 'ipc'], serialization: 'advanced',
    })
    next.on('exit', () => { if (child === next) child = undefined })
    // Failing to start or to take a message shows as an exit, which the job waits for.
    next.on('error', () => next.kill('SIGKILL'))
    child = next
    return next
  }

  function run(job: CalendarJob) {
    clearTimeout(idle)
    const worker = started()
    // Only a job keeps the server or a test running, not the idle process.
    worker.ref()
    worker.channel?.ref()
    return new Promise<CalendarFile | null>((resolve, reject) => {
      const deadline = setTimeout(() => {
        finish(() => reject(new Error('The calendar took too long to read.')))
        stop()
      }, jobMs)
      const onMessage = (answer: CalendarAnswer) => finish(() => 'error' in answer ? reject(new Error(answer.error)) : resolve(answer.file))
      const onExit = () => finish(() => reject(new Error('The calendar took too much memory to read.')))
      function finish(settle: () => void) {
        clearTimeout(deadline)
        worker.off('message', onMessage)
        worker.off('exit', onExit)
        worker.unref()
        worker.channel?.unref()
        idle = setTimeout(stop, idleMs)
        idle.unref()
        settle()
      }
      worker.on('message', onMessage)
      worker.on('exit', onExit)
      worker.send(job)
    })
  }

  return {
    get pid() { return child?.pid },
    /** The file's events on the asked dates, or null when it isn't a calendar. */
    read(bytes: Uint8Array, query: CalendarQuery): Promise<CalendarFile | null> {
      const result = queue.then(() => run({ bytes, query }))
      queue = result.catch(() => {})
      return result
    },
    stop,
  }
}

const shared = createCalendarReader()

/** How long a download serves further reads, such as another month of the same calendar, and how much is kept. */
const keepMs = 2 * 60_000
const keptBytes = 20 * 1024 * 1024
const spanMs = 400 * 86_400_000
const itemsMax = 500

function readQuery(given: Record<string, unknown>, zone: string): CalendarQuery {
  const at = (value: unknown) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}(T.+(Z|[+-]\d{2}:\d{2}))?$/.test(value) ? Date.parse(value) : NaN
  const { start, end, maxItems = itemsMax } = given
  const span = at(end) - at(start)
  if (!(span > 0)) throw new Error('readCalendar needs a start and end: dates such as 2026-12-22, or times with an offset, the end after the start.')
  if (span > spanMs) throw new Error('readCalendar reads at most 400 days at once.')
  if (!Number.isInteger(maxItems) || (maxItems as number) < 1 || (maxItems as number) > itemsMax) throw new Error(`readCalendar: maxItems is 1 to ${itemsMax}.`)
  const wanted = typeof given.zone === 'string' ? given.zone : zone
  try { new Intl.DateTimeFormat('en', { timeZone: wanted }) } catch { throw new Error(`readCalendar doesn't know the time zone ${wanted.slice(0, 64)}.`) }
  return { start: start as string, end: end as string, zone: wanted, maxItems: maxItems as number }
}

/** Answers one module's `ctx.readCalendar` calls. */
export function createCalendars(broker: ReturnType<typeof createBroker>, options: { zone: string; now?: () => number }) {
  const clock = options.now ?? Date.now
  const kept = new Map<string, { at: number; response: Promise<RawResponse>; bytes: number }>()

  function download(request: string) {
    for (const [key, { at }] of kept) if (clock() - at >= keepMs) kept.delete(key)
    const known = kept.get(request)
    if (known) return known.response
    const entry = { at: clock(), response: broker.calendar(request), bytes: 0 }
    kept.set(request, entry)
    const drop = () => { if (kept.get(request) === entry) kept.delete(request) }
    entry.response.then(({ status, body }) => {
      if (status !== 200) return drop()
      entry.bytes = body.length
      let total = 0
      for (const [key, { bytes }] of [...kept].reverse()) if ((total += bytes) > keptBytes) kept.delete(key)
    }, drop)
    return entry.response
  }

  return {
    /** Answers as JSON: the events, or `{ error }`. Never echoes a secret value back. */
    async handle(raw: string) {
      const { url, headers, ...given } = JSON.parse(raw) as Record<string, unknown>
      const request = JSON.stringify({ url, headers })
      try {
        const query = readQuery(given, options.zone)
        const { status, headers: answered, body } = await download(request)
        const ok = status >= 200 && status < 300
        const file = ok ? await shared.read(body, query) : { name: null, events: [], truncated: false }
        if (!file) throw new Error(`${URL.parse(String(url))?.host ?? 'The address'} didn't answer with a calendar.`)
        return JSON.stringify({ status, ok, headers: answered, ...file })
      } catch (error) {
        return JSON.stringify({ error: broker.problem(request, error) })
      }
    },
  }
}
