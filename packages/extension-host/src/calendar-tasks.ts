// The tasks in a calendar file (iCalendar VTODO, RFC 5545) and marking one done (HAK-779). Runs in calendar-worker.ts,
// because the file comes from outside.
import { createHash } from 'node:crypto'
import { namedZone, plain, readLine, readStamp, ruleTimes, utc, zonesIn } from './calendar-file.ts'
import type { Line, Stamp, Zone } from './calendar-file.ts'

export type FileTask = {
  /** The same each time the file is read. Each date of a repeating task has its own. */
  id: string
  title: string
  done: boolean
  /** A date, or a time with the offset of the asked zone. */
  due: string | null
  timed: boolean
  doneAt: string | null
  /** Where it goes in its list, lowest first. */
  order: number
}
/** Marks the task `id` of a file done or not done. `restore` puts a repeating task back to the date it had. */
export type TaskMark = { text: string; id: string; done: boolean; now: number; zone: string; restore?: readonly string[] }
export type TaskMarked = {
  text: string
  /** A repeating task went on to its next date: its id there, and the lines that take it back. */
  next?: { id: string; restore: string[] }
}

const day = 86_400_000
/** How far ahead a repeating task's next date may be, and how many dates are tried to find one that wasn't removed. */
const aheadMs = 20 * 366 * day
const datesMax = 100
const ruleMs = 1000

type Task = { lines: Line[]; from: number; to: number }
type File = { raw: string[]; tasks: Task[]; zoneFor: ReturnType<typeof zonesIn>; here: Zone }

const nameOf = (line: string) => /^[A-Za-z0-9-]+/.exec(line)?.[0].toUpperCase()
const lineOf = (task: Task, name: string) => task.lines.find(line => line.name === name)
const textOf = (task: Task, name: string) => lineOf(task, name)?.value.trim() ?? ''

/** Finds the tasks, with where each is among the file's lines as written. Dates changed one at a time are left out. */
function open(source: string, zone: string): File {
  const raw = source.replace(/^\uFEFF/, '').split(/\r?\n/)
  const tasks: Task[] = []
  const zones = new Map<string, string>()
  const inside: string[] = []
  let task: Task | undefined
  let zoneLines: string[] | undefined
  for (let at = 0; at < raw.length; at++) {
    const from = at
    let text = raw[at]!
    while (/^[ \t]/.test(raw[at + 1] ?? '')) text += raw[++at]!.slice(1)
    zoneLines?.push(text)
    const [, mark, name] = /^(BEGIN|END):([A-Za-z-]+)\s*$/i.exec(text) ?? []
    const component = name?.toUpperCase()
    if (mark?.toUpperCase() === 'BEGIN') {
      inside.push(component!)
      if (component === 'VTODO') task = { lines: [], from, to: raw.length }
      else if (component === 'VTIMEZONE') zoneLines = [text]
    } else if (mark) {
      inside.pop()
      if (component === 'VTODO' && task) {
        task.to = at
        if (!lineOf(task, 'RECURRENCE-ID')) tasks.push(task)
        task = undefined
      } else if (component === 'VTIMEZONE' && zoneLines) {
        const id = zoneLines.map(readLine).find(line => line?.name === 'TZID')?.value.trim()
        if (id) zones.set(id, zoneLines.join('\r\n'))
        zoneLines = undefined
      }
    } else if (task && inside.at(-1) === 'VTODO') {
      const line = readLine(text)
      if (line) task.lines.push(line)
    }
  }
  const here = namedZone(zone) ?? utc
  return { raw, tasks, zoneFor: zonesIn(zones, here), here }
}

const stampOf = (line: Line | undefined) => line && readStamp(line.value) || undefined
const isDone = (task: Task) => {
  const status = textOf(task, 'STATUS').toUpperCase()
  return status ? status === 'COMPLETED' : textOf(task, 'COMPLETED') !== ''
}

function idOf(task: Task) {
  const name = textOf(task, 'UID') || textOf(task, 'SUMMARY')
  const date = lineOf(task, 'RRULE') ? (lineOf(task, 'DUE') ?? lineOf(task, 'DTSTART'))?.value.trim() ?? '' : ''
  return createHash('sha256').update([name, date].join('\u0000')).digest('hex').slice(0, 24)
}

/** A time as the household's clock has it, with its offset, so dates and times sort together. */
function localTime(at: number, here: Zone) {
  const offset = Math.round((here.toWall(at) - at) / 60_000)
  const two = (value: number) => String(value).padStart(2, '0')
  return `${new Date(at + offset * 60_000).toISOString().slice(0, 19)}${offset < 0 ? '-' : '+'}${two(Math.floor(Math.abs(offset) / 60))}:${two(Math.abs(offset) % 60)}`
}

/** The order apps such as Nextcloud Tasks give a list: the one its owner dragged it in, or else when tasks were made. */
function orderOf(task: Task) {
  const dragged = textOf(task, 'X-APPLE-SORT-ORDER')
  if (/^-?\d{1,15}$/.test(dragged)) return Number(dragged)
  const made = stampOf(lineOf(task, 'CREATED'))
  return made ? (made.wall - Date.UTC(2001, 0, 1)) / 1000 : 0
}

export function readTasks(source: string, zone: string): FileTask[] {
  const { tasks, zoneFor, here } = open(source, zone)
  return tasks.flatMap(task => {
    const title = plain(lineOf(task, 'SUMMARY')?.value, 120)
    if (!title || /^cancelled$/i.test(textOf(task, 'STATUS'))) return []
    const line = lineOf(task, 'DUE'), due = stampOf(line)
    const finished = stampOf(lineOf(task, 'COMPLETED')), done = isDone(task)
    return [{
      id: idOf(task), title, done,
      due: !due ? null : due.date ? new Date(due.wall).toISOString().slice(0, 10) : localTime(zoneFor(line!, due).toInstant(due.wall), here),
      timed: Boolean(due && !due.date), doneAt: done && finished ? localTime(finished.wall, here) : null, order: orderOf(task),
    }]
  })
}

const stampText = (wall: number, { date, utc }: Pick<Stamp, 'date' | 'utc'>) => {
  const text = new Date(wall).toISOString().replace(/[-:]|\.\d{3}/g, '')
  return date ? text.slice(0, 8) : utc ? text : text.slice(0, -1)
}

/**
 * The file with some of a task's properties replaced, and everything else as it was written, since other apps keep
 * things in there that Haku doesn't know.
 */
function edited({ raw }: File, task: Task, names: readonly string[], lines: readonly string[]) {
  const kept: string[] = []
  let depth = 0, dropping = false
  for (const line of raw.slice(task.from + 1, task.to)) {
    if (!/^[ \t]/.test(line)) {
      const name = nameOf(line)
      dropping = depth === 0 && name !== undefined && names.includes(name)
      if (name === 'BEGIN') depth++
      else if (name === 'END') depth--
    }
    if (!dropping) kept.push(line)
  }
  return [...raw.slice(0, task.from + 1), ...lines, ...kept, ...raw.slice(task.to)].join('\r\n')
}

/** A property as written, unfolded. */
function written({ raw }: File, task: Task, name: string) {
  const at = raw.findIndex((line, index) => index > task.from && index < task.to && nameOf(line) === name)
  if (at < 0) return []
  let text = raw[at]!
  for (let next = at + 1; /^[ \t]/.test(raw[next] ?? ''); next++) text += raw[next]!.slice(1)
  return [text]
}

/** Folds a property over lines of up to 75 bytes (RFC 5545, 3.1). These are all ASCII but for odd parameters. */
const folded = (line: string) => line.match(/.{1,70}/gu)?.join('\r\n ') ?? line

const statusNames = ['STATUS', 'COMPLETED', 'PERCENT-COMPLETE', 'LAST-MODIFIED']
const dateNames = ['DTSTART', 'DUE', 'RRULE']

/** The lines that take a repeating task to its first date after now, or undefined when there is none. */
function nextDates(file: File, task: Task, now: number): string[] | undefined {
  const rule = lineOf(task, 'RRULE')
  const anchorLine = lineOf(task, 'DTSTART') ?? lineOf(task, 'DUE')
  const start = stampOf(anchorLine)
  if (!rule || !anchorLine || !start) return undefined
  const zone = file.zoneFor(anchorLine, start)
  // A repeating date without time is over once its day has come. Late or early, the next one is still ahead.
  const from = Math.max(start.wall + 1, start.date ? Math.floor(file.here.toWall(now) / day) * day + 1 : zone.toWall(now) + 1)
  const entry = { start, zone, allDay: start.date }
  const removed = new Set(task.lines.filter(line => line.name === 'EXDATE').flatMap(line => line.value.split(',').flatMap(value => {
    const stamp = readStamp(value)
    return !stamp ? [] : stamp.date || start.date ? stamp.wall : zone.toWall(file.zoneFor(line, stamp).toInstant(stamp.wall))
  })))
  const next = ruleTimes(rule.value, entry, from, from + aheadMs, ruleMs, datesMax).find(wall => !removed.has(wall))
  if (next === undefined) return undefined
  const moved = (name: string) => {
    const line = lineOf(task, name), stamp = stampOf(line)
    if (!line || !stamp) return []
    const written = [...line.params].map(([key, value]) => `;${key}=${/[:;,]/.test(value) ? `"${value}"` : value}`).join('')
    // Both keep their distance on the clock. A date beside a time moves by whole days.
    const by = stamp.date ? Math.round((next - start.wall) / day) * day : next - start.wall
    return [`${name}${written}:${stampText(stamp.wall + by, stamp)}`]
  }
  const passed = /(?:^|;)COUNT=/i.test(rule.value) ? ruleTimes(rule.value, entry, start.wall + 1, next + 1, ruleMs).length : 0
  const left = rule.value.trim().replace(/((?:^|;)COUNT=)(\d+)/i, (_whole, name: string, count: string) => `${name}${Math.max(1, Number(count) - passed)}`)
  return [...moved('DTSTART'), ...moved('DUE'), `RRULE:${left}`]
}

/** Null when the task isn't in the file any more, or a repeating one is at another date by now. */
export function markTask({ text, id, done, now, zone, restore }: TaskMark): TaskMarked | null {
  const file = open(text, zone)
  const task = file.tasks.find(found => idOf(found) === id)
  if (!task) return null
  const at = new Date(now).toISOString().replace(/[-:]|\.\d{3}/g, '')
  const reopened = [`LAST-MODIFIED:${at}`, 'STATUS:NEEDS-ACTION']
  if (restore) return { text: edited(file, task, [...statusNames, ...dateNames], [...reopened, ...restore].map(folded)) }
  if (isDone(task) === done) return { text }
  if (!done) return { text: edited(file, task, statusNames, reopened) }
  const dates = nextDates(file, task, now)
  if (!dates) return { text: edited(file, task, statusNames, [`LAST-MODIFIED:${at}`, 'STATUS:COMPLETED', `COMPLETED:${at}`, 'PERCENT-COMPLETE:100']) }
  const next = edited(file, task, [...statusNames, ...dateNames], [...reopened, ...dates].map(folded))
  const uid = textOf(task, 'UID')
  const after = open(next, zone).tasks.find(found => textOf(found, 'UID') === uid)!
  return { text: next, next: { id: idOf(after), restore: dateNames.flatMap(name => written(file, task, name)) } }
}
