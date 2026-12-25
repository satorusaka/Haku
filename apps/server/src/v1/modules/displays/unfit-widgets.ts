import { withoutRemovedWidgets } from '@haku/contracts'
import type { FieldIssue, V1Configuration } from '@haku/contracts'
import type { WidgetManifest } from '@haku/contracts/widgets'
import type { PoolClient } from 'pg'
import { V1Problem } from '../../problem.ts'
import type { WidgetVersion } from '../widgets/catalog.ts'
import { prepareRevisionBindings, readRevisionBindings } from './revision-bindings.ts'

// When the Owner updates an extension knowing what goes (HAK-659), a widget the new release can't show leaves the
// display instead of refusing the update.

/**
 * Sorts what a publication was refused for: the changing extension's widgets and complications, which go, and other
 * widgets, whose problem is older than this update.
 */
export function sortUnfit(configuration: V1Configuration, issues: FieldIssue[], changing: ReadonlySet<string>) {
  const unfit = new Set<string>()
  const unrelated = new Set<string>()
  for (const { path } of issues) {
    const [, , , pageIndex, part, index, more, slot] = path.split('/')
    const page = configuration.pages[Number(pageIndex)]
    if (!page) continue
    const instanceId = part === 'layouts' ? page.layouts[index as 'landscape' | 'portrait']?.placements[Number(slot)]?.instanceId
      : part === 'fullPage' ? page.fullPage?.instanceId : page.widgets[Number(index)]?.id
    const widget = page.widgets.find(item => item.id === instanceId)
    if (!widget) continue
    const complications = widget.complications ?? {}
    const complication = part === 'widgets' && more === 'complications' && Object.hasOwn(complications, slot!) ? complications[slot!] : undefined
    if (complication && (changing.has(complication.definitionId) || changing.has(widget.definitionId))) unfit.add(complication.id)
    else if (changing.has(widget.definitionId)) unfit.add(widget.id)
    // One that carries a changing complication can't keep what it was published with.
    else if (!Object.values(complications).some(item => changing.has(item.definitionId))) unrelated.add(widget.id)
  }
  return { unfit, unrelated }
}

/**
 * Prepares a display without the changing extension's widgets that no longer fit. A widget from elsewhere that
 * couldn't be published now, such as one whose device is gone, keeps what its published revision pins.
 */
export async function prepareWithoutUnfit(
  db: PoolClient, display: { id: string; active_revision_id: string }, configuration: V1Configuration,
  versions: WidgetVersion<WidgetManifest>[], changing: ReadonlySet<string>, dropped: ReadonlySet<string>,
) {
  const removed = new Set(configuration.pages.flatMap(page => page.widgets.flatMap(widget => [widget, ...Object.values(widget.complications ?? {})]))
    .filter(item => dropped.has(item.definitionId)).map(item => item.id))
  const kept = new Set<string>()
  const active = versions.filter(version => !dropped.has(version.definitionId))
  for (;;) {
    const remaining = withoutRemovedWidgets(configuration, item => removed.has(item.id))
    const checked = withoutRemovedWidgets(remaining, item => kept.has(item.id))
    try {
      const bindings = await prepareRevisionBindings(db, display.id, checked, active)
      if (kept.size) {
        const instances = new Set(remaining.pages.flatMap(page => page.widgets.filter(widget => kept.has(widget.id))
          .flatMap(widget => [widget.id, ...Object.values(widget.complications ?? {}).map(item => item.id)])))
        const pinned = await readRevisionBindings(db, display.id, display.active_revision_id)
        bindings.widgets.push(...pinned.widgets.filter(item => instances.has(item.instance_id)))
        bindings.resources.push(...pinned.resources.filter(item => instances.has(item.instance_id)))
      }
      return { configuration: remaining, bindings, removed }
    } catch (error) {
      if (!(error instanceof V1Problem) || error.status !== 422) throw error
      const { unfit, unrelated } = sortUnfit(checked, (error.details?.issues ?? []) as FieldIssue[], changing)
      if (!unfit.size && !unrelated.size) throw error
      for (const id of unfit) removed.add(id)
      for (const id of unrelated) kept.add(id)
    }
  }
}
