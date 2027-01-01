import { v1BoundResourceIds, withoutRemovedWidgets } from '@haku/contracts'
import type { V1Binding, V1Configuration, V1DisplayLoss } from '@haku/contracts'
import type { PoolClient } from 'pg'
import { recordAudit } from '../operations/audit.ts'
import type { AuditActor } from '../operations/audit.ts'
import { backgroundPhotos, recordDisplayPhotos, widgetPhotos } from '../photos/playlists.ts'
import { appendRevision } from './publications.ts'
import { lockSpaces, readDisplays } from './replacement.ts'
import type { StoredDisplay } from './replacement.ts'
import { readRevisionBindings } from './revision-bindings.ts'
import type { RevisionBindings } from './revision-bindings.ts'
import { readSettingsRow } from './settings.ts'

// Removing an extension takes what used it off every display (HAK-643): its own widgets, and other widgets left with
// nothing to show once its connections go. Retiring one connection does the same for that connection. The published revision and the draft change alike, so publishing the draft
// later doesn't bring anything back.

type Inputs = Record<string, { optional?: boolean }>
type Leaving = {
  /** Every widget the extension ever had here, or none when only a connection goes, so a display held on an older version is covered too. */
  definitions: ReadonlySet<string>
  resources: ReadonlySet<string>
  integrations: ReadonlySet<string>
}

const showsPhotosFrom = (leaving: Leaving, photos: { source: { integrationId: string } } | undefined) =>
  photos !== undefined && leaving.integrations.has(photos.source.integrationId)

/**
 * The configuration without what is leaving, or the same object when nothing is. An input loses the resources that go;
 * a widget or complication goes when an input it needs is left with none, or when the photos it shows go.
 */
export function withoutExtension(configuration: V1Configuration, leaving: Leaving, inputsOf: (definitionId: string) => Inputs | undefined) {
  const gone = new Set<string>()
  const places = new Map(configuration.pages.flatMap(page => page.widgets.flatMap(widget =>
    Object.values(widget.complications ?? {}).map(item => [item.id, widget.id] as const))))
  let photoBackground = false
  let changed = false
  const unbind = <T extends { id: string; definitionId: string; bindings: Record<string, V1Binding> }>(item: T): T => {
    if (leaving.definitions.has(item.definitionId)) gone.add(item.id)
    const lost = Object.entries(item.bindings).filter(([, binding]) => v1BoundResourceIds(binding).some(id => leaving.resources.has(id)))
    if (!lost.length) return item
    changed = true
    const inputs = inputsOf(item.definitionId)
    const bindings = { ...item.bindings }
    for (const [key, binding] of lost) {
      const left = v1BoundResourceIds(binding).filter(id => !leaving.resources.has(id))
      bindings[key] = left.length ? left : null
      if (!left.length && !inputs?.[key]?.optional) gone.add(item.id)
    }
    return { ...item, bindings }
  }
  const pages = configuration.pages.map(page => {
    for (const { widgetId, photos } of widgetPhotos(page.widgets)) if (showsPhotosFrom(leaving, photos)) gone.add(widgetId)
    const losesBackground = showsPhotosFrom(leaving, backgroundPhotos(page.background))
    if (losesBackground) changed = photoBackground = true
    return {
      ...page,
      background: losesBackground ? null : page.background,
      widgets: page.widgets.map(widget => {
        const kept = unbind(widget)
        return {
          ...kept,
          ...(kept.inputEntries ? { inputEntries: Object.fromEntries(Object.entries(kept.inputEntries).map(([key, entries]) =>
            [key, Object.fromEntries(Object.entries(entries).filter(([id]) => !leaving.resources.has(id)))])) } : {}),
          ...(kept.complications ? { complications: Object.fromEntries(Object.entries(kept.complications).map(([slot, item]) => [slot, unbind(item)])) } : {}),
        }
      }),
    }
  })
  return {
    configuration: changed || gone.size ? withoutRemovedWidgets({ ...configuration, pages }, item => gone.has(item.id)) : configuration,
    removedWidgets: [...gone].filter(id => !places.has(id)),
    // One on a page that goes too isn't counted.
    removedComplications: [...gone].filter(id => places.has(id) && !gone.has(places.get(id)!)), photoBackground,
  }
}

type Edit = ReturnType<typeof withoutExtension>
type DisplayPlan = {
  display: StoredDisplay
  published: Edit | null; draft: Edit | null; settingsBackground: boolean
  /** What the published revision pins, less what goes, when that differs. */
  bindings: RevisionBindings | null
  widgetCount: number; complicationCount: number; photoBackground: boolean
}

/** What a revision pins, without the widgets its new configuration lacks and the resources that go. */
function remainingBindings(current: RevisionBindings, configuration: V1Configuration, leaving: Leaving): RevisionBindings {
  const kept = new Set(configuration.pages.flatMap(page => page.widgets.flatMap(widget =>
    [widget.id, ...Object.values(widget.complications ?? {}).map(item => item.id)])))
  // A list's entries close up, as publishing it would number them.
  const next = new Map<string, number>()
  return {
    widgets: current.widgets.filter(widget => kept.has(widget.instance_id)),
    resources: current.resources.filter(binding => kept.has(binding.instance_id) && !leaving.resources.has(binding.resource_id)).map(binding => {
      const input = `${binding.instance_id}:${binding.input_key}`
      const position = next.get(input) ?? 0
      next.set(input, position + 1)
      return { ...binding, position }
    }),
  }
}

/** What each display would lose with an extension, or with only connections when `extensionId` is null. Displays nothing changes on are left out. */
export async function planRemoval(db: PoolClient, extensionId: string | null, integrationIds: string[], lock = false): Promise<DisplayPlan[]> {
  const ids = async (sql: string, value: string | string[] | null) => new Set((await db.query<{ id: string }>(sql, [value])).rows.map(row => row.id))
  const leaving: Leaving = {
    definitions: await ids('SELECT id FROM haku_v1.widget_definitions WHERE extension_id = $1', extensionId),
    resources: await ids('SELECT id FROM haku_v1.resources WHERE integration_id = ANY($1::uuid[])', integrationIds),
    integrations: new Set(integrationIds),
  }
  const active = new Map((await db.query<{ id: string; inputs: Inputs | null }>(`
    SELECT definition.id, version.artifact -> 'inputs' AS inputs FROM haku_v1.widget_definitions AS definition
    JOIN haku_v1.widget_versions AS version ON version.definition_id = definition.id AND version.id = definition.active_version_id
  `)).rows.map(row => [row.id, row.inputs ?? {}]))
  const plans: DisplayPlan[] = []
  for (const display of await readDisplays(db, lock)) {
    const pinned = new Map((await db.query<{ id: string; inputs: Inputs | null }>(`
      SELECT DISTINCT version.definition_id AS id, version.artifact -> 'inputs' AS inputs FROM haku_v1.display_revision_widgets AS widget
      JOIN haku_v1.widget_versions AS version ON version.definition_id = widget.definition_id AND version.id = widget.version_id
      WHERE widget.display_id = $1 AND widget.revision_id = $2
    `, [display.id, display.activeRevisionId])).rows.map(row => [row.id, row.inputs ?? {}]))
    const edit = (configuration: V1Configuration | null, inputsOf: (id: string) => Inputs | undefined) => {
      const result = configuration && withoutExtension(configuration, leaving, inputsOf)
      return result && result.configuration !== configuration ? result : null
    }
    const published = edit(display.published, id => pinned.get(id))
    const draft = edit(display.draft, id => active.get(id))
    const settingsBackground = showsPhotosFrom(leaving, backgroundPhotos((await readSettingsRow(db, display.id, lock)).settings.background))
    let bindings: RevisionBindings | null = null
    if (display.published) {
      const current = await readRevisionBindings(db, display.id, display.activeRevisionId!)
      // A widget that follows the household can be bound to what goes without naming it. It stays, unbound, until the
      // household's next default takes over.
      if (published || current.resources.some(binding => leaving.resources.has(binding.resource_id))) {
        bindings = remainingBindings(current, published?.configuration ?? display.published, leaving)
      }
    }
    if (!bindings && !draft && !settingsBackground) continue
    plans.push({
      display, published, draft, settingsBackground, bindings,
      widgetCount: new Set([...published?.removedWidgets ?? [], ...draft?.removedWidgets ?? []]).size,
      complicationCount: new Set([...published?.removedComplications ?? [], ...draft?.removedComplications ?? []]).size,
      photoBackground: settingsBackground || Boolean(published?.photoBackground || draft?.photoBackground),
    })
  }
  return plans
}

/** The displays that visibly lose something, for the Owner to confirm. */
export const displayLosses = (plans: DisplayPlan[]): V1DisplayLoss[] => plans
  .filter(plan => plan.widgetCount || plan.complicationCount || plan.photoBackground)
  .map(({ display, widgetCount, complicationCount, photoBackground }) => ({ id: display.id, name: display.name, widgetCount, complicationCount, photoBackground }))

/**
 * Takes an extension and its connections, or only connections, off every display, in the caller's transaction, and answers which displays
 * changed. A display is published again with what its revision already pins, less what goes, so nothing unrelated on it
 * can refuse the removal.
 */
export async function clearFromDisplays(db: PoolClient, extensionId: string | null, integrationIds: string[], audit: AuditActor) {
  await lockSpaces(db)
  const plans = await planRemoval(db, extensionId, integrationIds, true)
  for (const { display, published, draft, settingsBackground, bindings } of plans) {
    if (settingsBackground) {
      await db.query(`
        UPDATE haku_v1.display_settings SET settings = jsonb_set(settings, '{background}', 'null'), version = version + 1 WHERE display_id = $1
      `, [display.id])
      await recordDisplayPhotos(db, display.id)
    }
    if (draft) {
      const placed = draft.configuration.pages.flatMap(page => page.widgets.map(widget => widget.id))
      await db.query(`
        UPDATE haku_v1.display_drafts SET document = $2, version = version + 1, parked_positions = COALESCE((
          SELECT jsonb_agg(point) FROM jsonb_array_elements(parked_positions) AS point WHERE point ->> 'instanceId' = ANY($3::text[])
        ), '[]') WHERE display_id = $1
      `, [display.id, draft.configuration, placed])
    }
    if (bindings) {
      const revision = await appendRevision(db, display.id, published?.configuration ?? display.published!, bindings)
      await recordAudit(db, audit, 'display.publish', [display.id, revision!.id])
    }
  }
  await db.query(`
    DELETE FROM haku_v1.display_widget_holds WHERE definition_id IN (SELECT id FROM haku_v1.widget_definitions WHERE extension_id = $1)
  `, [extensionId])
  return plans.map(plan => plan.display.id)
}
