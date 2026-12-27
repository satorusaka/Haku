// A Todoist account that answers as api.todoist.com does: only what changed since a sync token, and the commands a tick
// sends. Written from Todoist's API documentation and its official SDK (@doist/todoist-sdk 11).
import type { Due, Project, Section, Task } from '../src/account.ts'

type Request = { url: URL; method: string; headers: Record<string, string>; body?: string }
type Command = { type: string; uuid: string; args: { id: string; due?: Due; is_forward?: number } }

export const project = (id: string, name: string, extra: Partial<Project> = {}): Project => ({ id, name, parent_id: null, child_order: 0, is_archived: false, is_deleted: false, ...extra })
export const task = (id: string, project_id: string, content: string, extra: Partial<Task> = {}): Task => ({
  id, project_id, content, section_id: null, parent_id: null, child_order: 0, responsible_uid: null, due: null, checked: false, is_deleted: false, completed_at: null, ...extra,
})
export const daily = (date: string): Due => ({ date, string: 'every day', lang: 'en', is_recurring: true, timezone: null })

export function fakeTodoist({ token = 'made-up', now = () => Date.now(), projects = [] as Project[], sections = [] as Section[], tasks = [] as Task[], history = [] as Task[] } = {}) {
  let version = 1
  const changed = new Map<string, number>()
  const seen = (item: { id: string }) => changed.get(item.id) ?? 1
  const items = new Map(tasks.map(item => [item.id, item]))
  const commands: Command[] = []
  const syncs: string[] = []
  const fake = {
    token, projects, sections, items, commands, syncs, history,
    /** Set to answer every request with this status. */
    status: 200,
    /** Changes a task or adds it, as another app would. */
    put(item: Task) { items.set(item.id, item); changed.set(item.id, ++version) },
    putProject(item: Project) {
      const index = projects.findIndex(({ id }) => id === item.id)
      if (index < 0) projects.push(item)
      else projects[index] = item
      changed.set(item.id, ++version)
    },
    respond(request: Request): Response | undefined {
      const { url, method, headers, body } = request
      if (url.host !== 'api.todoist.com') return undefined
      if (fake.status !== 200) return new Response('', { status: fake.status, headers: { 'retry-after': '60' } })
      if (headers.authorization !== `Bearer ${fake.token}`) return Response.json({ error: 'Unauthorized', error_tag: 'UNAUTHORIZED', error_code: 477, http_code: 401 }, { status: 401 })
      if (method === 'GET' && url.pathname === '/api/v1/tasks/completed/by_completion_date') return Response.json({ items: history, next_cursor: null })
      if (method !== 'POST' || url.pathname !== '/api/v1/sync') return new Response('', { status: 404 })
      const sent = JSON.parse(body!) as { sync_token: string; commands?: Command[] }
      syncs.push(sent.sync_token)
      const sync_status = Object.fromEntries((sent.commands ?? []).map(command => [command.uuid, run(command)]))
      const since = sent.sync_token === '*' ? 0 : Number(sent.sync_token)
      const newer = <Item extends { id: string }>(all: Iterable<Item>) => [...all].filter(item => seen(item) > since)
      const full_sync = since === 0
      return Response.json({
        sync_token: String(version), full_sync, sync_status, projects: newer(projects), sections: newer(sections),
        items: newer(items.values()).filter(item => !full_sync || !item.checked && !item.is_deleted), ...full_sync ? { user: { id: 'me' } } : {},
      })
    },
  }
  function run(command: Command) {
    commands.push(command)
    const { type, args: { id, due, is_forward } } = command
    const item = items.get(id)
    if (!item) return { error: 'Item not found', error_code: 22, http_code: 404 }
    if (type === 'item_close' && item.due?.is_recurring) {
      const next = new Date(Date.parse(item.due.date.slice(0, 10)) + 86_400_000).toISOString().slice(0, 10)
      fake.put({ ...item, due: { ...item.due, date: next + item.due.date.slice(10) } })
    } else if (type === 'item_close') fake.put({ ...item, checked: true, completed_at: new Date(now()).toISOString() })
    else if (type === 'item_uncomplete') fake.put({ ...item, checked: false, completed_at: null })
    else if (type === 'item_update_date_complete' && is_forward === 0) fake.put({ ...item, due: due! })
    else return { error: 'Invalid command', error_code: 1, http_code: 400 }
    return 'ok'
  }
  return fake
}
