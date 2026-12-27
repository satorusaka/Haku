// Home Assistant's to-do lists as tasks.list.v1 (HAK-736). A list's state only counts what is left to do, so its tasks
// are read on their own, and again each time Home Assistant says they changed.
import { ask, HomeAssistantError, listed } from './home.ts'
import type { Context } from './home.ts'
import { dateOnly, reportText } from './state.ts'
import type { HomeAssistantState, ServiceCall } from './state.ts'

/** A task as Home Assistant lists it. `completed` is when it was finished, for lists that keep it. */
export type TodoItem = { uid?: unknown; summary?: unknown; status?: unknown; due?: unknown; completed?: unknown }

/** The bit of `supported_features` for a list whose tasks can be changed. */
const canUpdate = 4
/** The most tasks a report holds, and how many of them may be finished ones. */
const most = { tasks: 80, done: 20 }
/** A task finished longer ago than this is left out. */
const doneForMs = 7 * 24 * 60 * 60 * 1000

/** A time with its offset or a date, as Home Assistant wrote it. */
const when = (value: unknown) => typeof value === 'string' && value.length <= 32 && Number.isFinite(Date.parse(value)) ? value : null

/** An id that fits a report. Some services give a task an id of hundreds of characters, which is shortened the same way each time. */
function idOf(uid: string) {
  if (uid.length <= 48 && !/[\p{Cc}\p{Cs}]/u.test(uid)) return uid
  let a = 0xdeadbeef, b = 0x41c6ce57
  for (let index = 0; index < uid.length; index++) {
    const code = uid.charCodeAt(index)
    a = Math.imul(a ^ code, 2654435761)
    b = Math.imul(b ^ code, 1597334677)
  }
  return `long-${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}-${uid.length}`
}

/**
 * The list's report, in the list's own order, and Home Assistant's id of each task in it. When there are too many, tasks
 * due first come before those without a date, and the ones finished last before older ones.
 */
export function taskReport(items: readonly TodoItem[], now: number) {
  const found = new Map<string, { uid: string; title: string; done: boolean; due: string | null; doneAt: string | null }>()
  for (const { uid, summary, status, due, completed } of items) {
    const title = reportText(summary, 120)
    // Home Assistant takes a task's name for one without an id.
    const name = typeof uid === 'string' && uid ? uid : typeof summary === 'string' ? summary : ''
    if (!title || !name || found.has(idOf(name))) continue
    const done = status === 'completed'
    found.set(idOf(name), { uid: name, title, done, due: when(due), doneAt: done ? when(completed) : null })
  }
  const all = [...found]
  const open = all.filter(([, { done }]) => !done)
  const time = (value: string | null, missing: number) => value === null ? missing : Date.parse(value)
  const finished = all.filter(([, { done, doneAt }]) => done && time(doneAt, now) > now - doneForMs)
    .sort(([, a], [, b]) => time(b.doneAt, 0) - time(a.doneAt, 0)).slice(0, most.done)
  const first = [...open].sort(([, a], [, b]) => time(a.due, Infinity) === time(b.due, Infinity) ? 0 : time(a.due, Infinity) - time(b.due, Infinity))
  const shown = new Set([...first.slice(0, most.tasks - finished.length), ...finished].map(([id]) => id))
  const kept = all.filter(([id]) => shown.has(id))
  return {
    uids: new Map(kept.map(([id, { uid }]) => [id, uid])),
    report: {
      items: kept.map(([id, { title, done, due, doneAt }]) => ({
        id, title, done, due, timed: due !== null && !dateOnly.test(due), ...doneAt === null ? {} : { doneAt },
      })),
      open: Math.min(10_000, open.length),
    },
  }
}

export function createTaskLists() {
  /** The subscription of each list that is followed. */
  const followed = new Map<string, number>()
  /** Home Assistant's id of each task that was reported, by list. */
  const reported = new Map<string, ReadonlyMap<string, string>>()

  return {
    /** Follows exactly these lists from now on. */
    async follow(ctx: Context, wanted: ReadonlySet<string>) {
      const refused = (error: unknown) => { if (!(error instanceof HomeAssistantError)) throw error }
      for (const [entity, id] of [...followed]) if (!wanted.has(entity)) {
        followed.delete(entity)
        await ask(ctx, { type: 'unsubscribe_events', subscription: id }).catch(refused)
      }
      // A list that can't be followed is still read every few minutes.
      for (const entity of wanted) if (!followed.has(entity)) {
        await ask(ctx, { type: 'todo/item/subscribe', entity_id: entity }).then(({ id }) => followed.set(entity, id), refused)
      }
    },
    /** The list a message is about. */
    changed: (id: number) => [...followed].find(([, subscription]) => subscription === id)?.[0],
    async read(ctx: Context, entity: string) {
      const items = await listed<TodoItem>(ctx, { type: 'todo/item/list', entity_id: entity }, 'result.items', ['uid', 'summary', 'status', 'due', 'completed'], 3000)
      const { uids, report } = taskReport(items, ctx.now())
      reported.set(entity, uids)
      return report
    },
    /** Marks a task done or not done. Undefined for one that isn't in the list any more, or a list that only reads. */
    service({ entity_id: entity, attributes }: HomeAssistantState, action: string, { item, done, ...rest }: Record<string, unknown>): ServiceCall | undefined {
      const uid = reported.get(entity)?.get(String(item))
      if (!(Number(attributes.supported_features) & canUpdate) || action !== 'setDone' || uid === undefined || typeof done !== 'boolean' || Object.keys(rest).length) return undefined
      return { domain: 'todo', service: 'update_item', service_data: { item: uid, status: done ? 'completed' : 'needs_action' } }
    },
    /** The connection dropped: nothing is followed any more. */
    forget: () => followed.clear(),
  }
}
