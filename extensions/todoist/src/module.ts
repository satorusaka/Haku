import { defineRuntimeModule, type RuntimeContext, type RuntimeResponse } from 'haku-sdk/runtime'
import { createAccount, doneForMs, type Changes, type Task } from './account.ts'
import { dueDates, report } from './report.ts'

const capability = 'tasks.list.v1'
const everything = 'all'
const api = 'https://api.todoist.com/api/v1'
const resources = ['user', 'projects', 'sections', 'items']
/** An answer this recent still counts: Haku reads up to 20 lists at a time, and again right after a tick. */
const recentMs = 3_000

type Command = { type: string; args: object }

const account = createAccount()
/** Where the last answer ended. The next one has only what changed since. */
let token = '*'
let readAt = -Infinity
let waitUntil = -Infinity
let historyRead = false
let listed = ''
let asked = 0
let taken = 0

async function read<T>(ctx: RuntimeContext, response: RuntimeResponse) {
  if (response.ok) return response.json<T>()
  if (response.status === 401 || response.status === 403) throw ctx.keyRejected('Todoist doesn’t accept this API token.')
  if (response.status === 429) {
    waitUntil = ctx.now() + Math.min(900, Math.max(15, Number(response.headers['retry-after']) || 60)) * 1000
    throw new Error('Todoist is getting too many requests. Haku tries again in a while.')
  }
  throw new Error(`Todoist answered ${response.status}.`)
}

/** Reads what changed, after carrying out a command if there is one. */
async function sync(ctx: RuntimeContext, command?: Command) {
  if (ctx.now() < waitUntil) throw new Error('Todoist is getting too many requests. Haku tries again in a while.')
  const order = ++asked
  const uuid = crypto.randomUUID()
  const response = await ctx.fetch(`${api}/sync`, {
    method: 'POST', headers: { authorization: `Bearer ${ctx.secret('token')}`, 'content-type': 'application/json' },
    body: JSON.stringify({ sync_token: token, resource_types: resources, ...command ? { commands: [{ ...command, uuid }] } : {} }),
  })
  // Todoist may not know an old token any more. Everything is read again then.
  if (response.status === 400) token = '*'
  const changes = await read<Changes>(ctx, response)
  const status = changes.sync_status?.[uuid]
  const refused = command && status !== 'ok' ? (typeof status === 'object' ? status.error : undefined) ?? 'no reason given' : undefined
  return {
    refused,
    take() {
      // An answer overtaken by a later question's is older news. The later one, or the next, has the same changes.
      if (order < taken) return
      taken = order
      token = changes.sync_token
      readAt = ctx.now()
      account.apply(changes, readAt)
    },
  }
}

async function update(ctx: RuntimeContext) {
  if (ctx.now() - readAt >= recentMs) (await sync(ctx)).take()
}

/** Todoist's answers leave out what was finished before Haku connected. The lists work without it. */
async function readHistory(ctx: RuntimeContext) {
  const url = new URL(`${api}/tasks/completed/by_completion_date`)
  const until = ctx.now()
  url.search = new URLSearchParams({ since: new Date(until - doneForMs).toISOString(), until: new Date(until).toISOString(), limit: '200' }).toString()
  try {
    const { items } = await read<{ items: Task[] }>(ctx, await ctx.fetch(url, { headers: { authorization: `Bearer ${ctx.secret('token')}` } }))
    account.remember(items)
  } catch (error) {
    ctx.log('warn', `Tasks finished before now don’t show: ${(error as Error).message}`)
  }
}

const lists = () => [
  { key: everything, label: 'All tasks' }, ...account.projects().map(({ id, name }) => ({ key: id, label: name.trim().slice(0, 120) || 'Untitled' })),
].map((list, order) => ({ ...list, order, icon: 'checklist', capabilities: [capability] }))

/** Ticks or unticks a task. Undefined when it isn't in the state the display saw. */
function change(id: string, done: boolean, now: number): { command: Command; show: () => void } | undefined {
  if (done) {
    const task = account.openTask(id)
    // For a repeating task this moves it to its next date, as ticking it in Todoist does.
    return task && { command: { type: 'item_close', args: { id: task.id } }, show: () => account.finish(task, now) }
  }
  const found = account.finishedTask(id)
  if (!found) return undefined
  const { task, moved } = found
  return {
    command: moved ? { type: 'item_update_date_complete', args: { id: task.id, due: task.due, is_forward: 0 } } : { type: 'item_uncomplete', args: { id: task.id } },
    show: () => account.reopen(task),
  }
}

export const { catalog, refresh, invoke } = defineRuntimeModule({
  async catalog(ctx) {
    await update(ctx)
    if (!historyRead) {
      historyRead = true
      await readHistory(ctx)
    }
    const found = lists()
    listed = JSON.stringify(found)
    return found
  },

  async refresh(ctx, keys) {
    await update(ctx)
    if (JSON.stringify(lists()) !== listed) await ctx.resources.reload().catch(() => {})
    const dates = dueDates(ctx.time)
    const projects = account.projects().map(({ id }) => id)
    return keys.map(key => ({
      key, capability,
      value: key === everything ? report(account, projects, dates, task => !account.isOthers(task))
        : projects.includes(key) ? report(account, [key], dates) : null,
    }))
  },

  async invoke(ctx, { action, args }) {
    const { item, done } = args
    if (action !== 'setDone' || typeof item !== 'string' || typeof done !== 'boolean') return 'declined'
    const wanted = change(item, done, ctx.now())
    // Ticked already, on another display or in Todoist.
    if (!wanted) return (done ? account.finishedTask(item) : account.openTask(item)) ? 'accepted' : 'declined'
    const answer = await sync(ctx, wanted.command)
    if (answer.refused === undefined) wanted.show()
    else ctx.log('warn', `Todoist didn’t change the task: ${answer.refused}`)
    answer.take()
    // Shows the change on every display now, and not with the next reading.
    await ctx.resources.reload().catch(() => {})
    return answer.refused === undefined ? 'accepted' : 'declined'
  },
})
