import { defineRuntimeModule, type RuntimeCalendar, type RuntimeContext, type RuntimeSettingAddress } from 'haku-sdk/runtime'

type Settings = { calendars: readonly RuntimeSettingAddress[] | null }
type Context = RuntimeContext<Settings>

/** Haku lets a module make 4 requests at once; one stays free for a widget that shows other dates. */
const together = 3
const day = 24 * 60 * 60 * 1000
/** The most events Haku reads at once. */
const most = 500

const read = (ctx: Context, id: string, days: number, maxItems: number) => {
  const now = ctx.now()
  return ctx.readCalendar(ctx.address('calendars', id), { start: new Date(now).toISOString(), end: new Date(now + days * day).toISOString(), maxItems })
}

async function upcoming(ctx: Context, id: string) {
  const { ok, status, events } = await read(ctx, id, 7, 40)
  if (!ok) throw new Error(status === 401 ? 'its password no longer works.' : `its link answered ${status}.`)
  return { events: events.map(({ title, start, end, allDay }) => ({ title: title.slice(0, 200), start, end, allDay })) }
}

const readUpcoming = new Map<string, { at: number; value: Awaited<ReturnType<typeof upcoming>> }>()
/** A calendar is read again after this long, since many are large files. A to-do list is asked every time Haku refreshes. */
const eventsMs = 15 * 60 * 1000

async function events(ctx: Context, id: string) {
  const kept = readUpcoming.get(id)
  if (kept && ctx.now() - kept.at < eventsMs) return kept.value
  const value = await upcoming(ctx, id)
  readUpcoming.set(id, { at: ctx.now(), value })
  return value
}

async function toDo(ctx: Context, id: string) {
  const { ok, status, items, open } = await ctx.readTasks(ctx.address('calendars', id))
  if (!ok) throw new Error(status === 401 ? 'its password no longer works.' : `its server answered ${status}.`)
  return { items, open }
}

const list = 'tasks.list.v1'
const isList = (ctx: Context, key: string) => ctx.settings.calendars?.some(({ id, tasks }) => id === key && tasks) ?? false

export const { catalog, refresh, calendar, invoke, check } = defineRuntimeModule<Settings>({
  catalog: ctx => (ctx.settings.calendars ?? []).map(({ id, label, color, tasks }, order) => ({
    key: id, label, order, ...tasks ? { icon: 'checklist', capabilities: [list] } : { ...color ? { color } : {}, icon: 'calendar_month', capabilities: ['calendar.events.v1'] },
  })),

  async refresh(ctx, keys) {
    const reports: { key: string; capability: string; value: unknown }[] = []
    const problems: string[] = []
    const names = new Map(ctx.settings.calendars?.map(({ id, label }) => [id, label]))
    for (let start = 0; start < keys.length; start += together) {
      const some = keys.slice(start, start + together)
      const answers = await Promise.allSettled(some.map(key => isList(ctx, key) ? toDo(ctx, key) : events(ctx, key)))
      answers.forEach((answer, index) => {
        const key = some[index]!
        if (answer.status === 'fulfilled') reports.push({ key, capability: isList(ctx, key) ? list : 'calendar.events.v1', value: answer.value })
        else problems.push(`${names.get(key) ?? 'A calendar'}: ${(answer.reason as Error).message}`)
      })
    }
    // One calendar's trouble leaves the others fresh.
    if (!reports.length && problems[0]) throw new Error(problems[0])
    for (const problem of problems) ctx.log('warn', problem)
    return reports
  },

  async invoke(ctx, { key, capability, action, args }) {
    if (capability !== list || action !== 'setDone' || !isList(ctx, key)) return 'declined'
    const { ok, status } = await ctx.setTaskDone(ctx.address('calendars', key), String(args.item), args.done === true)
    if (!ok) ctx.log('warn', `${ctx.settings.calendars?.find(({ id }) => id === key)?.label}: ${status === 403 ? 'you may only read this list.' : status === 404 ? 'the task is gone.' : `its server answered ${status}.`}`)
    // Shows the list as the server has it now, also when it refused.
    await ctx.resources.reload().catch(() => { /* It is being read already. */ })
    return ok ? 'accepted' : 'declined'
  },

  calendar: (ctx, { key, start, end, zone, maxItems }) => ctx.readCalendar(ctx.address('calendars', key), { start, end, zone, maxItems }),

  async check(ctx, { id }) {
    let found: RuntimeCalendar
    try { found = await read(ctx, id, 365, most) } catch (error) {
      throw /didn't answer with a calendar/.test((error as Error).message) ? new Error('This isn’t a calendar link.') : error
    }
    if (!found.ok) throw new Error('This link doesn’t work. Copy it again.')
    const count = found.events.length
    return { label: found.name, detail: found.truncated ? `more than ${most} events` : count ? `${count} event${count === 1 ? '' : 's'}` : 'no events yet' }
  },
})
