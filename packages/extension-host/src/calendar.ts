// Calendar files for modules (HAK-551): `ctx.readCalendar`. The file is fetched by the module's broker, under the same
// rules as its other requests, and read in one process shared by every module, which stops when nobody uses it.
import { fork } from 'node:child_process'
import type { ChildProcess } from 'node:child_process'
import { createRequire } from 'node:module'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { createBroker, RawResponse } from './broker.ts'
import type { DavItem } from './calendar-dav.ts'
import type { CalendarFile, CalendarQuery } from './calendar-file.ts'
import type { CalendarAnswer, CalendarJob } from './calendar-worker.ts'
import type { FileTask, TaskMark, TaskMarked } from './calendar-tasks.ts'
import { sourceExtension } from './source-extension.ts'

const here = dirname(fileURLToPath(import.meta.url))
const workerPath = `${here}/calendar-worker.${sourceExtension}`
const xml = import.meta.resolve('saxes')
const libraries = [new URL('..', import.meta.resolve('ical.js')), new URL('.', xml)].map(url => fileURLToPath(url))
  // The XML reader's own dependency, wherever a package manager puts it.
  .concat(dirname(createRequire(xml).resolve('xmlchars/package.json')))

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
      execArgv: ['--permission', `--allow-fs-read=${here}`, ...libraries.map(path => `--allow-fs-read=${path}`), `--max-old-space-size=${memoryMb}`],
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
    return new Promise<Exclude<CalendarAnswer, { error: string }>>((resolve, reject) => {
      const deadline = setTimeout(() => {
        finish(() => reject(new Error('The calendar took too long to read.')))
        stop()
      }, jobMs)
      const onMessage = (answer: CalendarAnswer) => finish(() => 'error' in answer ? reject(new Error(answer.error)) : resolve(answer))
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

  function turn(job: CalendarJob) {
    const result = queue.then(() => run(job))
    queue = result.catch(() => {})
    return result
  }

  return {
    get pid() { return child?.pid },
    /** The file's events on the asked dates, or null when it isn't a calendar. `dav`: files inside a CalDAV answer. */
    async read(bytes: Uint8Array, query: CalendarQuery, dav = false): Promise<CalendarFile | null> {
      const answer = await turn({ bytes, query, dav })
      return 'file' in answer ? answer.file : null
    },
    /** What a CalDAV answer lists, or null when it isn't one. */
    async readDav(bytes: Uint8Array): Promise<DavItem[] | null> {
      const answer = await turn({ bytes, dav: true })
      return 'items' in answer ? answer.items : null
    },
    /** The tasks of the files inside a CalDAV answer, or null when it isn't one. */
    async readTasks(bytes: Uint8Array, zone: string): Promise<(FileTask & { href: string })[] | null> {
      const answer = await turn({ bytes, tasksIn: zone })
      return 'tasks' in answer ? answer.tasks : null
    },
    /** A file with one of its tasks marked, or null when the task isn't in it. */
    async markTask(mark: TaskMark): Promise<TaskMarked | null> {
      const answer = await turn({ mark })
      return 'marked' in answer ? answer.marked : null
    },
    stop,
  }
}

const shared = createCalendarReader()
export const readDavItems = (bytes: Uint8Array) => shared.readDav(bytes)
export const readDavTasks = (bytes: Uint8Array, zone: string) => shared.readTasks(bytes, zone)
export const markDavTask = (mark: TaskMark) => shared.markTask(mark)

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

/**
 * Asks a CalDAV server for the events on some dates (RFC 4791, 7.8). A day more on each side covers every time zone; the
 * reader keeps to the asked dates.
 */
function reportBody({ start, end }: CalendarQuery) {
  const at = (value: string, days: number) => new Date(Date.parse(value) + days * 86_400_000).toISOString().replace(/[-:]|\.\d{3}/g, '')
  return `<?xml version="1.0" encoding="utf-8"?><c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><c:calendar-data/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range start="${at(start, -1)}" end="${at(end, 1)}"/></c:comp-filter></c:comp-filter></c:filter></c:calendar-query>`
}

/** Answers one module's `ctx.readCalendar` calls. */
export function createCalendars(broker: ReturnType<typeof createBroker>, options: { zone: string; now?: () => number }) {
  const clock = options.now ?? Date.now
  const kept = new Map<string, { at: number; response: Promise<RawResponse>; bytes: number }>()

  function download(request: string, fetch: () => Promise<RawResponse>) {
    for (const [key, { at }] of kept) if (clock() - at >= keepMs) kept.delete(key)
    const known = kept.get(request)
    if (known) return known.response
    const entry = { at: clock(), response: fetch(), bytes: 0 }
    kept.set(request, entry)
    const drop = () => { if (kept.get(request) === entry) kept.delete(request) }
    entry.response.then(({ status, body }) => {
      if (status !== 200 && status !== 207) return drop()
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
        // A calendar of an account is asked for its dates; a link is the whole file.
        const calendar = broker.accountCalendar(url)
        if (calendar?.tasks) throw new Error('Read a task list with ctx.readTasks.')
        const report = calendar && reportBody(query)
        const { status: answeredWith, headers: answered, body } = await (report === undefined ? download(request, () => broker.calendar(request))
          : download(JSON.stringify({ url, report }), () => calendar!.ask({ method: 'REPORT', depth: 1, body: report })))
        const ok = answeredWith >= 200 && answeredWith < 300
        // How CalDAV says 200 is its own business.
        const status = ok ? 200 : answeredWith
        const file = ok ? await shared.read(body, query, report !== undefined) : { name: null, events: [], truncated: false }
        if (!file) throw new Error(`${URL.parse(String(url))?.host ?? 'The address'} didn't answer with a calendar.`)
        return JSON.stringify({ status, ok, headers: answered, ...file })
      } catch (error) {
        return JSON.stringify({ error: broker.problem(request, error) })
      }
    },
  }
}
