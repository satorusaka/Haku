// A Todoist account as Haku keeps it: what the sync endpoint last said, and the tasks finished lately.

/** `date` is a day, a time without a zone (nine in the morning wherever you are), or a UTC time. */
export type Due = { date: string; is_recurring: boolean; string?: string; lang?: string | null; timezone?: string | null }
export type Task = {
  id: string; content: string; project_id: string; section_id: string | null; parent_id: string | null; child_order: number
  responsible_uid: string | null; due: Due | null; checked: boolean; is_deleted: boolean; completed_at: string | null
}
export type Project = {
  id: string; name: string; parent_id?: string | null; workspace_id?: string | null; child_order: number
  inbox_project?: boolean; is_archived: boolean; is_deleted: boolean
}
export type Section = { id: string; section_order: number; is_deleted: boolean }
/** What changed since the last answer, or everything when `full_sync` is true. */
export type Changes = {
  sync_token: string; full_sync: boolean; items?: Task[]; projects?: Project[]; sections?: Section[]; user?: { id: string }
  /** `ok` for each command, or what went wrong. */
  sync_status?: Record<string, 'ok' | { error?: string }>
}

/** A task finished longer ago than this is left out, as with every to-do list in Haku. */
export const doneForMs = 7 * 24 * 60 * 60 * 1000

/**
 * A task's id in a report. A repeating task has one for each date: ticking it moves the same task to its next date, and
 * the date that was ticked has to stay on the display as done, where it can be unticked.
 */
export const idOf = ({ id, due }: Task) => due?.is_recurring ? `${id}@${due.date.replace(/[-:]|\.\d+/g, '')}` : id

export function createAccount() {
  let user: string | undefined
  const projects = new Map<string, Project>()
  const sections = new Map<string, Section>()
  /** Every task still to do, by Todoist's id. */
  const open = new Map<string, Task>()
  /** Tasks finished lately, by their id in reports. `moved` is a date of a repeating task that goes on. */
  const finished = new Map<string, { task: Task; at: number; moved: boolean }>()

  const byOrder = <Item extends { child_order: number }>(items: Item[]) => items.sort((a, b) => a.child_order - b.child_order)
  /** Items with a parent directly after it, each level in its own order. One whose parent isn't there counts as having none. */
  function inTree<Item extends { id: string; parent_id?: string | null; child_order: number }>(items: Item[], top: (roots: Item[]) => Item[] = byOrder) {
    const ids = new Set(items.map(({ id }) => id))
    const children = new Map<string, Item[]>()
    const roots: Item[] = []
    for (const item of items) {
      if (!item.parent_id || !ids.has(item.parent_id)) roots.push(item)
      else children.set(item.parent_id, [...children.get(item.parent_id) ?? [], item])
    }
    const walk = (item: Item): Item[] => [item, ...byOrder(children.get(item.id) ?? []).flatMap(walk)]
    return top(roots).flatMap(walk)
  }

  return {
    /** Takes in an answer of the sync endpoint. */
    apply(changes: Changes, now: number) {
      if (changes.full_sync) for (const kept of [projects, sections, open]) kept.clear()
      user = changes.user?.id ?? user
      const gone = (item: { is_deleted: boolean; is_archived?: boolean }) => item.is_deleted || item.is_archived === true
      for (const project of changes.projects ?? []) gone(project) ? projects.delete(project.id) : projects.set(project.id, project)
      for (const section of changes.sections ?? []) gone(section) ? sections.delete(section.id) : sections.set(section.id, section)
      for (const task of changes.items ?? []) {
        open.delete(task.id)
        if (task.is_deleted) for (const [id, done] of finished) { if (done.task.id === task.id) finished.delete(id) }
        else if (task.checked) finished.set(idOf(task), { task, at: Date.parse(task.completed_at ?? '') || now, moved: false })
        else {
          open.set(task.id, task)
          finished.delete(idOf(task))
        }
      }
      for (const [id, { at }] of finished) if (at < now - doneForMs) finished.delete(id)
    },
    /** Tasks finished before Haku connected. Earlier dates of a repeating task are left out: they can't be unticked. */
    remember(tasks: Task[]) {
      for (const task of tasks) {
        const at = Date.parse(task.completed_at ?? '')
        if (at && !open.has(task.id) && !finished.has(idOf(task))) finished.set(idOf(task), { task, at, moved: false })
      }
    },

    openTask(id: string) {
      const task = open.get(id.split('@')[0]!)
      return task && idOf(task) === id ? task : undefined
    },
    finishedTask: (id: string) => finished.get(id),
    /** Shows a change Todoist accepted. Its own answer comes after, and wins. */
    finish(task: Task, at: number) {
      open.delete(task.id)
      finished.set(idOf(task), { task, at, moved: task.due?.is_recurring === true })
    },
    reopen(task: Task) {
      finished.delete(idOf(task))
      open.set(task.id, { ...task, checked: false })
    },

    /** The Inbox first, then your own projects and those of each team, in Todoist's order. */
    projects() {
      const place = ({ inbox_project, workspace_id }: Project) => inbox_project ? 0 : workspace_id ? 2 : 1
      return inTree([...projects.values()], roots => roots.sort((a, b) => place(a) - place(b)
        || Number(a.workspace_id ?? 0) - Number(b.workspace_id ?? 0) || a.child_order - b.child_order))
    },
    /** The tasks of these projects as Todoist lists them: without a section first, then section by section. */
    tasks(wanted: readonly string[]) {
      const lists = new Map<string, Task[]>(wanted.map(id => [id, []]))
      for (const task of open.values()) lists.get(task.project_id)?.push(task)
      const section = ({ section_id }: Task) => section_id === null ? -Infinity : sections.get(section_id)?.section_order ?? -Infinity
      return {
        open: [...lists.values()].flatMap(tasks => inTree(tasks, roots => roots.sort((a, b) =>
          (section(a) === section(b) ? 0 : section(a) - section(b)) || a.child_order - b.child_order))),
        finished: [...finished].filter(([, { task }]) => lists.has(task.project_id)).map(([id, { task, at }]) => ({ id, task, at })),
      }
    },
    /** Whether someone else has to do it, in a shared project. */
    isOthers: ({ responsible_uid }: Task) => Boolean(responsible_uid) && responsible_uid !== user,
  }
}
export type Account = ReturnType<typeof createAccount>
