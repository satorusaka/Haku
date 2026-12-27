import { idOf, type Account, type Due, type Task } from './account.ts'

/** The most tasks a report holds, and how many of them may be finished ones. */
const most = { tasks: 80, done: 20 }
const hour = 60 * 60 * 1000

/** Dates where the household is, as `ctx.time` has them. */
export type Zone = { date(at: number): string; midnight(date: string): string }

/** A task's name as Todoist shows it: links by their text, and without the marks for bold, italic and code. */
export function plain(content: string) {
  const text = content.replace(/\[([^\]]+)\]\([^)\s]+\)/g, '$1').replace(/(\*\*|__|~~|`)(?=\S)(.+?)(?<=\S)\1/g, '$2')
    .replace(/(?<![\w*])\*(?=\S)([^*]+?)(?<=\S)\*(?![\w*])/g, '$1').replace(/(?<![\w_])_(?=\S)([^_]+?)(?<=\S)_(?![\w_])/g, '$1')
    .replace(/[\p{Cc}\p{Cs}]/gu, found => found.length > 1 ? found : ' ').trim()
  if (text.length <= 120) return text
  // Cut between whole characters: half an emoji isn't text.
  return text.slice(0, 120).replace(/[\ud800-\udbff]$/, '').trimEnd()
}

/** Turns Todoist's due dates into days, and times with the household's offset, so that they sort together. */
export function dueDates(zone: Zone) {
  const days = new Map<string, { start: number; early: number; late: number }>()
  /** When a day starts, and its offset before and after a clock change, which comes in the early hours. */
  function day(date: string) {
    let found = days.get(date)
    if (!found) {
      const wall = Date.parse(`${date}T00:00:00Z`)
      const next = new Date(wall + 24 * hour).toISOString().slice(0, 10)
      const start = Date.parse(zone.midnight(date))
      days.set(date, found = { start, early: wall - start, late: wall + 24 * hour - Date.parse(zone.midnight(next)) })
    }
    return found
  }
  function at(time: number, offset: number) {
    const minutes = Math.abs(offset) / 60_000
    const two = (value: number) => String(Math.floor(value)).padStart(2, '0')
    return `${new Date(time + offset).toISOString().slice(0, 19)}${offset < 0 ? '-' : '+'}${two(minutes / 60)}:${two(minutes % 60)}`
  }
  return (due: Due | null) => {
    const [, date, clock, utc] = /^(\d{4}-\d\d-\d\d)(?:T(\d\d:\d\d:\d\d)(?:\.\d+)?(Z)?)?$/.exec(due?.date ?? '') ?? []
    if (!date || !Number.isFinite(Date.parse(date))) return { due: null, timed: false }
    if (!clock) return { due: date, timed: false }
    const written = Date.parse(`${date}T${clock}Z`)
    if (!Number.isFinite(written)) return { due: null, timed: false }
    if (utc) {
      const { start, early, late } = day(zone.date(written))
      return { due: at(written, written - start < 3 * hour ? early : late), timed: true }
    }
    const { early, late } = day(date)
    const offset = clock < '03' ? early : late
    return { due: at(written - offset, offset), timed: true }
  }
}

/**
 * One list as `tasks.list.v1`, in Todoist's order. When there are too many tasks, those due first come before those
 * without a date, and the ones finished last before older ones.
 */
export function report(account: Account, projects: readonly string[], dates: ReturnType<typeof dueDates>, wanted: (task: Task) => boolean = () => true) {
  const { open, finished } = account.tasks(projects)
  // "* " starts a task that can't be ticked, which people use as a heading.
  const shown = (task: Task) => !task.content.startsWith('* ') && wanted(task)
  const done = finished.filter(({ task }) => shown(task)).sort((a, b) => b.at - a.at).slice(0, most.done)
  const left = open.filter(shown)
  let kept = left.map(task => ({ task, ...dates(task.due) }))
  if (kept.length > most.tasks - done.length) {
    const time = (due: string | null) => due === null ? Infinity : Date.parse(due)
    const first = new Set(kept.map((item, index) => ({ item, index, time: time(item.due) }))
      .sort((a, b) => a.time === b.time ? a.index - b.index : a.time - b.time).slice(0, most.tasks - done.length).map(({ item }) => item))
    kept = kept.filter(item => first.has(item))
  }
  const title = (task: Task) => plain(task.content) || 'Untitled'
  return {
    items: [
      ...kept.map(({ task, due, timed }) => ({ id: idOf(task), title: title(task), done: false, due, timed })),
      ...done.map(({ id, task, at }) => ({ id, title: title(task), done: true, ...dates(task.due), doneAt: new Date(at).toISOString() })),
    ],
    open: Math.min(10_000, left.length),
  }
}
