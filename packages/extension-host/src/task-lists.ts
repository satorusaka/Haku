// Task lists for modules (HAK-779): `ctx.readTasks` and `ctx.setTaskDone`, for the lists on a CalDAV server the Owner
// signed in to. Haku asks the server itself, so the module sees tasks and never the sign-in or a file.
import type { createBroker } from './broker.ts'
import { markDavTask, readDavItems, readDavTasks } from './calendar.ts'
import type { FileTask } from './calendar-tasks.ts'

type Item = { id: string; title: string; done: boolean; due: string | null; timed: boolean; doneAt?: string }
type Found = FileTask & { href: string }
/** A repeating task that was ticked. The server has it at its next date, so Haku remembers this one for a day. */
type Ticked = { task: Found; nextId: string; restore: string[]; at: number }
type List = { changed: string | null; tasks: Found[]; ticked: Map<string, Ticked> }

/** The most tasks an answer holds, how many of them may be finished, and how long a finished one stays. */
const most = { tasks: 80, done: 20 }
const doneForMs = 7 * 86_400_000
const tickedForMs = 86_400_000

const body = (inside: string, root: string) => `<?xml version="1.0" encoding="utf-8"?><${root} xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:s="http://calendarserver.org/ns/">${inside}</${root.split(' ')[0]}>`
const changedBody = body('<d:prop><s:getctag/></d:prop>', 'd:propfind')
const tasksBody = body('<d:prop><d:getetag/><c:calendar-data/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VTODO"/></c:comp-filter></c:filter>', 'c:calendar-query')
const escaped = (text: string) => text.replace(/[&<>]/g, character => `&#${character.charCodeAt(0)};`)
const fileBody = (href: string) => body(`<d:prop><d:getetag/><c:calendar-data/></d:prop><d:href>${escaped(href)}</d:href>`, 'c:calendar-multiget')

/** What fits an answer: tasks due first before those without a date, and those finished last, in the list's own order. */
function shaped(all: readonly Found[], now: number) {
  const time = (value: string | null, missing: number) => value === null ? missing : Date.parse(value)
  const open = all.filter(({ done }) => !done)
  const finished = all.filter(({ done, doneAt }) => done && time(doneAt, 0) > now - doneForMs)
    .sort((a, b) => time(b.doneAt, 0) - time(a.doneAt, 0)).slice(0, most.done)
  const first = [...open].sort((a, b) => time(a.due, Number.MAX_VALUE) - time(b.due, Number.MAX_VALUE)).slice(0, most.tasks - finished.length)
  return {
    items: [...first, ...finished].sort((a, b) => a.order - b.order || time(a.due, 0) - time(b.due, 0))
      .map(({ id, title, done, due, timed, doneAt }): Item => ({ id, title, done, due, timed, ...doneAt === null ? {} : { doneAt } })),
    open: open.length,
  }
}

/** Answers one module's `ctx.readTasks` and `ctx.setTaskDone` calls. */
export function createTaskLists(broker: ReturnType<typeof createBroker>, options: { zone: string; writes: boolean; now?: () => number }) {
  const clock = options.now ?? Date.now
  const lists = new Map<string, List>()
  /** Two ticks right after each other are saved in turn: Nextcloud can fail when it writes to a calendar twice at once. */
  let saving: Promise<unknown> = Promise.resolve()
  type Calendar = NonNullable<ReturnType<typeof broker.accountCalendar>>
  const ok = (status: number) => status >= 200 && status < 300

  /** Reads the list, unless the server says nothing in it changed. Answers the status when it wouldn't say. */
  async function read(calendar: Calendar, key: string): Promise<List | number> {
    const known = lists.get(key)
    const state = await calendar.ask({ method: 'PROPFIND', depth: 0, body: changedBody })
    if (state.status === 401) return 401
    const changed = ok(state.status) ? (await readDavItems(state.body))?.[0]?.changed ?? null : null
    if (known && changed !== null && known.changed === changed) return known
    const answer = await calendar.ask({ method: 'REPORT', depth: 1, body: tasksBody })
    if (!ok(answer.status)) return answer.status
    const tasks = await readDavTasks(answer.body, options.zone)
    if (!tasks) throw new Error(`${calendar.url.host} didn't answer with a task list.`)
    // One id each: a copy of a task keeps the first.
    const list = { changed, tasks: [...new Map(tasks.reverse().map(task => [task.id, task])).values()].reverse(), ticked: known?.ticked ?? new Map<string, Ticked>() }
    lists.set(key, list)
    return list
  }

  function show({ tasks, ticked }: List) {
    const now = clock()
    for (const [id, { at }] of ticked) if (now - at > tickedForMs || tasks.some(task => task.id === id)) ticked.delete(id)
    return shaped([...tasks, ...[...ticked.values()].map(({ task }) => task)], now)
  }

  /** Marks a task in its file, and saves it as long as nobody else changed the file since. Answers the server's status. */
  async function mark(calendar: Calendar, key: string, id: string, done: boolean): Promise<number> {
    let list = lists.get(key)
    if (!list) {
      const found = await read(calendar, key)
      if (typeof found === 'number') return found
      list = found
    }
    const ticked = list.ticked.get(id)
    if (ticked && done) return 200
    const task = ticked?.task ?? list.tasks.find(item => item.id === id)
    if (!task) return 404
    for (let attempt = 0; ; attempt++) {
      const href = URL.parse(task.href, calendar.url)?.pathname ?? task.href
      const answer = await calendar.ask({ method: 'REPORT', depth: 1, body: fileBody(href) })
      if (!ok(answer.status)) return answer.status
      const file = (await readDavItems(answer.body))?.find(({ data }) => data !== null)
      if (!file) return 404
      const marked = await markDavTask({ text: file.data!, id: ticked?.nextId ?? id, done, now: clock(), zone: options.zone, ...ticked ? { restore: ticked.restore } : {} })
      if (!marked) return 404
      const { status } = await calendar.ask({ method: 'PUT', body: marked.text, etag: file.etag }, task.href)
      // Someone changed the task in between: read it again, once.
      if (status === 412 && attempt === 0) continue
      if (ok(status)) {
        list.changed = null
        if (ticked) list.ticked.delete(id)
        const { next } = marked
        if (next) {
          const at = clock()
          list.ticked.set(id, { task: { ...task, done: true, doneAt: new Date(at).toISOString() }, nextId: next.id, restore: next.restore, at })
          // Until the list is read again, the one ticked is the only one there.
          list.tasks = list.tasks.filter(item => item !== task)
        }
      }
      return status
    }
  }

  return {
    /** Answers as JSON: the tasks, or whether a task was marked, or `{ error }`. Never echoes a secret value back. */
    async handle(raw: string) {
      const { url, id, done } = JSON.parse(raw) as { url: string; id?: string; done?: boolean }
      try {
        const calendar = broker.accountCalendar(url)
        if (!calendar?.tasks) throw new Error('Only a task list the Owner signed in to has tasks: pass ctx.address for a saved address with tasks.')
        if (id !== undefined) {
          if (!options.writes) throw new Error('Declare runtime.actions to use ctx.setTaskDone.')
          const saved = saving.then(() => mark(calendar, url, id, done === true))
          saving = saved.catch(() => {})
          const status = await saved
          return JSON.stringify({ status, ok: ok(status) })
        }
        const list = await read(calendar, url)
        return JSON.stringify(typeof list === 'number' ? { status: list, ok: false, items: [], open: 0 } : { status: 200, ok: true, ...show(list) })
      } catch (error) {
        return JSON.stringify({ error: broker.problem(JSON.stringify({ url }), error) })
      }
    },
  }
}
