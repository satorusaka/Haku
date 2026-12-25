// List inputs (HAK-481, HAK-482): a list over a list input's entries, or one it combines (HAK-672), draws each cell against that entry alone, so a
// control in the cell acts on the entry's own resource and keeps its own pressed, pending and failed state.
import type { WidgetIntent, WidgetResource } from './model.ts'

/**
 * One entry as a resource of its own: its report is the entry, its actions the entry's own grants, its availability the
 * entry's (loading while the whole list is). Undefined when the item isn't an entry.
 */
export function entryResource(list: WidgetResource, item: unknown): WidgetResource | undefined {
  const entry = item && typeof item === 'object' ? (item as { entry?: { key?: unknown; availability?: unknown } }).entry : undefined
  if (!entry || typeof entry.key !== 'string') return undefined
  const own = entry.availability === 'ready' || entry.availability === 'stale' ? entry.availability : 'unavailable'
  return { ...list, id: entry.key, report: item as Record<string, unknown>, availability: list.availability === 'loading' ? 'loading' : own,
    actions: list.entryActions?.[entry.key] ?? [], complete: own === 'ready' }
}

/** An intent from an entry's cell or row, naming the entry it acts on. */
export const entryIntent = (alias: string, key: string, send: (intent: WidgetIntent) => Promise<void>) =>
  (intent: WidgetIntent) => send(intent.input === alias ? { ...intent, entry: key } : intent)
