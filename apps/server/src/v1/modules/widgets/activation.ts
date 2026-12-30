import { v1ConfigurationSchema, withoutRemovedWidgets } from '@haku/contracts'
import type { V1Configuration } from '@haku/contracts'
import { validateSettings, widgetFootprint, widgetFootprintKey, widgetFootprintWithin, type WidgetManifest } from '@haku/contracts/widgets'
import type { PoolClient } from 'pg'
import { V1Problem } from '../../problem.ts'
import { appendRevision, withoutRetiredWidgets } from '../displays/publications.ts'
import { prepareRevisionBindings } from '../displays/revision-bindings.ts'
import { prepareWithoutUnfit } from '../displays/unfit-widgets.ts'
import { lockSpace } from '../spaces/store.ts'
import { builtInLightKey } from './catalog.ts'
import type { WidgetVersion } from './catalog.ts'
import { inputKind, readKeptValues, sameInput, updateKeptValues } from './kept-values.ts'
import type { KeptValue } from './kept-values.ts'

async function lockDefinition(db: PoolClient, id: string) {
  const { rows: [definition] } = await db.query<{ id: string; key: string; activeVersionId: string | null; extensionId: string | null }>(`
    SELECT id, key, active_version_id AS "activeVersionId", extension_id AS "extensionId"
    FROM haku_v1.widget_definitions WHERE id = $1 AND NOT retired FOR UPDATE
  `, [id])
  if (!definition) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  if (definition.extensionId !== null) throw new V1Problem(409, 'WIDGET_MANAGED_BY_EXTENSION', 'Conflict')
  return definition
}

const currentUse = `NOT display.archived AND EXISTS (
  SELECT 1 FROM haku_v1.display_revision_widgets AS widget
  WHERE widget.definition_id = ANY($1::uuid[]) AND widget.display_id = display.id AND widget.revision_id = display.active_revision_id
)`

/**
 * Displays whose published revision pins a version of a target definition other than its target version ($2), and
 * that aren't already held at that target: one that couldn't take it isn't retried until something changes.
 */
const outdatedUse = `NOT display.archived AND EXISTS (
  SELECT 1 FROM haku_v1.display_revision_widgets AS widget
  WHERE widget.definition_id = ANY($1::uuid[]) AND widget.display_id = display.id AND widget.revision_id = display.active_revision_id
    AND widget.version_id <> ALL($2::uuid[])
    AND NOT EXISTS (
      SELECT 1 FROM haku_v1.display_widget_holds AS hold
      WHERE hold.display_id = display.id AND hold.definition_id = widget.definition_id AND hold.target_version_id = ANY($2::uuid[])
    )
)`

/** A switch to or from an extension's test build (HAK-618). `from` has the packages it replaces, by definition. */
type TestSwitch = { extensionId: string; toTest: boolean; from: Map<string, WidgetManifest> }
type PlacedItem = { definitionId: string; settings: Record<string, unknown>; bindings: Record<string, unknown> }

/**
 * A new widget version may change a setting's kind (such as text to a list) or drop an input. A placed widget's value
 * for a setting the new version no longer accepts is dropped, so the widget uses that setting's default, and a binding
 * to an input the new version doesn't declare is dropped too, instead of refusing the update. `kept` values, which an
 * earlier test build dropped, go back where the new version accepts them and nothing was chosen since.
 *
 * With `resize`, a tile at a size the new version no longer has shrinks where it is to the largest size that fits
 * inside it (HAK-814). Not for a test build, which would lose the Owner's size for good.
 */
function repairForTargets(
  configuration: V1Configuration, targets: Map<string, WidgetVersion<WidgetManifest>>, kept: KeptValue[] = [], from?: Map<string, WidgetManifest>, resize = true,
) {
  const dropped: KeptValue[] = []
  const settled: KeptValue[] = []
  let restored = false
  let resized = false
  const clean = <T extends PlacedItem>(placed: T, at: string): T => {
    const target = targets.get(placed.definitionId)
    if (!target) return placed
    const manifest = target.package
    const inputs = manifest.inputs as Record<string, { capability: string; multiple?: unknown }>
    const settings = { ...placed.settings }
    const bindings = { ...placed.bindings }
    for (const value of kept.filter(({ item }) => item === at)) {
      const chosen = value.kind === 'setting' ? settings : bindings
      if (!Object.hasOwn(chosen, value.key)) {
        const accepted = value.kind === 'setting' ? !validateSettings(manifest, { [value.key]: value.value }).length
          : Object.hasOwn(inputs, value.key) && sameInput(inputKind(inputs[value.key]), value.input)
        if (!accepted) continue
        chosen[value.key] = value.value
        restored = true
      }
      settled.push(value)
    }
    const refused = new Set(validateSettings(manifest, settings)
      .map(issue => issue.path.match(/^\/settings\/([^/]+)$/)?.[1]?.replaceAll('~1', '/').replaceAll('~0', '~'))
      .filter(key => key !== undefined))
    const before = from?.get(placed.definitionId)?.inputs as typeof inputs | undefined
    const missing = Object.keys(bindings).filter(key => !Object.hasOwn(inputs, key))
    for (const key of refused) {
      dropped.push({ item: at, kind: 'setting', key, value: settings[key], input: null })
      delete settings[key]
    }
    for (const key of missing) {
      dropped.push({ item: at, kind: 'binding', key, value: bindings[key], input: inputKind(before?.[key]) })
      delete bindings[key]
    }
    return { ...placed, settings, bindings }
  }
  const resizePlacements = (page: V1Configuration['pages'][number]) => {
    const manifests = new Map(page.widgets.map(widget => [widget.id, targets.get(widget.definitionId)?.package]))
    return Object.fromEntries(Object.entries(page.layouts).map(([orientation, layout]) => [orientation, { ...layout, placements: layout.placements.map(placement => {
      const footprints = manifests.get(placement.instanceId)?.layouts.map(({ footprint }) => footprint)
      if (!footprints || widgetFootprintKey(footprints, widgetFootprint(placement.cols, placement.rows))) return placement
      const size = widgetFootprintWithin(footprints, placement)
      if (!size) return placement
      resized = true
      return { ...placement, ...size }
    }) }]))
  }
  const pages = configuration.pages.map(page => ({
    ...page,
    widgets: page.widgets.map(widget => {
      const repaired = clean(widget, widget.id)
      return repaired.complications
        ? { ...repaired, complications: Object.fromEntries(Object.entries(repaired.complications).map(([slot, item]) => [slot, clean(item, `${widget.id}/${slot}`)])) }
        : repaired
    }),
    layouts: resize ? resizePlacements(page) : page.layouts,
  }))
  return { configuration: dropped.length || restored || resized ? { ...configuration, pages } as V1Configuration : configuration, dropped, settled, restored }
}

/** The display's draft gets the same repairs and loses what the display lost, so the next publish from Studio doesn't refuse them. */
async function repairDraft(
  db: PoolClient, displayId: string, targets: Map<string, WidgetVersion<WidgetManifest>>, tests?: TestSwitch, gone?: (item: { id: string; definitionId: string }) => boolean,
) {
  const { rows: [draft] } = await db.query<{ document: unknown }>(
    'SELECT document FROM haku_v1.display_drafts WHERE display_id = $1 FOR UPDATE', [displayId],
  )
  const parsed = v1ConfigurationSchema.safeParse(draft?.document)
  if (!parsed.success) return
  const { configuration: repaired, dropped, settled } = repairForTargets(parsed.data, targets, tests && await readKeptValues(db, displayId, 'draft'), tests?.from, !tests?.toTest)
  const configuration = gone ? withoutRemovedWidgets(repaired, gone) : repaired
  if (tests) await updateKeptValues(db, tests.extensionId, displayId, 'draft', settled, tests.toTest ? dropped : [])
  if (configuration === parsed.data) return
  await db.query(`
    UPDATE haku_v1.display_drafts SET document = $2, version = version + 1, parked_positions = COALESCE((
      SELECT jsonb_agg(point) FROM jsonb_array_elements(parked_positions) AS point WHERE NOT point ->> 'instanceId' = ANY($3::text[])
    ), '[]') WHERE display_id = $1
  `, [displayId, configuration, gone ? parsed.data.pages.flatMap(page => page.widgets.filter(gone).map(widget => widget.id)) : []])
}

/** What a display loses to an extension update: the titles of its widgets that went, and of complications on pages that stay. */
export type DisplayLoss = { id: string; name: string; widgets: string[]; complications: string[] }

export type Republished = {
  /** Displays republished with the new versions. */
  affectedDisplayIds: string[]
  /** Displays that couldn't take a new version and kept their published revision, pinned to the old one (HAK-463). */
  heldDisplayIds: string[]
  /** Those of them that would grow past what Haku can send to a display. */
  tooLargeDisplayIds: string[]
  /** What displays lost, when the switch may remove widgets (HAK-659). */
  losses: DisplayLoss[]
}

/**
 * Republishes the displays that use the target versions. A display that can't take them, after the repairs above,
 * keeps its published revision, which pins the versions it was published with, so it keeps working. It never refuses
 * the switch: one display's problem, maybe on an unrelated widget, doesn't hold back every other display (HAK-463).
 * The hold is recorded with its issues for the notification tray, until the display is published again.
 *
 * With `removal`, the target widgets a display can't take leave it instead, as do those of the `dropped` definitions.
 */
async function republishAffectedDisplays(
  db: PoolClient, targets: WidgetVersion<WidgetManifest>[], { outdatedOnly = false, tests, removal }: { outdatedOnly?: boolean; tests?: TestSwitch; removal?: { dropped: ReadonlySet<string> } } = {},
): Promise<Republished> {
  const definitionIds = [...targets.map(target => target.definitionId), ...removal?.dropped ?? []]
  if (!definitionIds.length) return { affectedDisplayIds: [], heldDisplayIds: [], tooLargeDisplayIds: [], losses: [] }
  const use = outdatedOnly ? outdatedUse : currentUse
  const parameters = outdatedOnly ? [definitionIds, targets.map(target => target.id)] : [definitionIds]
  const { rows: spaces } = await db.query<{ id: string }>(`
    SELECT DISTINCT display.space_id AS id FROM haku_v1.displays AS display
    WHERE ${use} ORDER BY id
  `, parameters)
  for (const space of spaces) await lockSpace(db, space.id)

  // The definition lock prevents new uses while the Space locks stabilize current uses.
  const { rows: displays } = await db.query<{ id: string; name: string; space_id: string; active_revision_id: string }>(`
    SELECT display.id, display.name, display.space_id, display.active_revision_id FROM haku_v1.displays AS display
    WHERE ${use} ORDER BY display.id FOR UPDATE OF display
  `, parameters)
  const byDefinition = new Map(targets.map(target => [target.definitionId, target]))
  const republished: string[] = []
  const held: string[] = []
  const tooLarge: string[] = []
  const losses: DisplayLoss[] = []
  const changing = new Set(definitionIds)
  for (const display of displays) {
    const { rows: [revision] } = await db.query<{ document: unknown }>(
      'SELECT document FROM haku_v1.display_revisions WHERE display_id = $1 AND id = $2',
      [display.id, display.active_revision_id],
    )
    const published = v1ConfigurationSchema.parse(revision.document)
    const kept = tests ? await readKeptValues(db, display.id, 'published') : []
    const repaired = repairForTargets(published, byDefinition, kept, tests?.from, !tests?.toTest)
    // A device a test build dropped may no longer suit the display, such as one turned off since. Then it stays aside.
    const attempts = repaired.restored
      ? [repaired, repairForTargets(published, byDefinition, kept.filter(({ kind }) => kind === 'setting'), tests?.from, !tests?.toTest)] : [repaired]
    const { rows: pinned } = await db.query<WidgetVersion<WidgetManifest>>(`
      SELECT DISTINCT version.id, version.definition_id AS "definitionId", version.digest,
        version.artifact AS "package", version.created_at AS "createdAt"
      FROM haku_v1.display_revision_widgets AS widget
      JOIN haku_v1.widget_versions AS version ON version.definition_id = widget.definition_id AND version.id = widget.version_id
      WHERE widget.display_id = $1 AND widget.revision_id = $2
    `, [display.id, display.active_revision_id])
    const previous = new Map(pinned.map(version => [version.definitionId, version.id]))
    const titles = new Map(pinned.map(version => [version.definitionId, version.package.title]))
    const versions = new Map(pinned.map(version => [version.definitionId, version]))
    for (const target of targets) if (versions.has(target.definitionId)) versions.set(target.definitionId, target)
    let refusal: V1Problem | undefined
    for (const attempt of attempts) {
      await db.query('SAVEPOINT republish_display')
      try {
        // A retired widget leaves the display here too, as it would on the next publish (HAK-442).
        const current = await withoutRetiredWidgets(db, attempt.configuration)
        const { configuration, bindings, removed } = removal
          ? await prepareWithoutUnfit(db, display, current, [...versions.values()], changing, removal.dropped)
          : { configuration: current, bindings: await prepareRevisionBindings(db, display.id, current, [...versions.values()]), removed: undefined }
        await appendRevision(db, display.id, configuration, bindings, tests?.toTest)
        if (tests) {
          await updateKeptValues(db, tests.extensionId, display.id, 'published', attempt.settled, tests.toTest ? attempt.dropped : [])
          await db.query('SELECT haku_v1.drop_test_revision($1, $2)', [display.id, display.active_revision_id])
        }
        await repairDraft(db, display.id, byDefinition, tests, removed?.size ? item => removed.has(item.id) || removal!.dropped.has(item.definitionId) : undefined)
        if (removed?.size) losses.push({ id: display.id, name: display.name, ...removedTitles(current, removed, titles) })
        await db.query('RELEASE SAVEPOINT republish_display')
        refusal = undefined
        break
      } catch (error) {
        if (!(error instanceof V1Problem) || error.status !== 422) throw error
        await db.query('ROLLBACK TO SAVEPOINT republish_display')
        refusal = error
      }
    }
    if (!refusal) {
      await db.query('DELETE FROM haku_v1.display_widget_holds WHERE display_id = $1 AND definition_id = ANY($2::uuid[])', [display.id, definitionIds])
      republished.push(display.id)
    } else {
      const oversize = refusal.code === 'PUBLICATION_TOO_LARGE'
      if (oversize) tooLarge.push(display.id)
      const issues = (refusal.details?.issues ?? [{ path: '/configuration', code: refusal.code,
        message: oversize ? 'The display would be too big. Remove some widgets.' : 'Review this display configuration.' }]).slice(0, 20)
      for (const target of targets) {
        const from = previous.get(target.definitionId)
        if (!from || from === target.id) continue
        await db.query(`
          INSERT INTO haku_v1.display_widget_holds (display_id, definition_id, held_version_id, target_version_id, issues)
          VALUES ($1, $2, $3, $4, $5::jsonb)
          ON CONFLICT (display_id, definition_id) DO UPDATE SET held_version_id = EXCLUDED.held_version_id,
            target_version_id = EXCLUDED.target_version_id, issues = EXCLUDED.issues, held_at = statement_timestamp()
        `, [display.id, target.definitionId, from, target.id, JSON.stringify(issues)])
      }
      held.push(display.id)
    }
  }
  return { affectedDisplayIds: republished, heldDisplayIds: held, tooLargeDisplayIds: tooLarge, losses }
}

/** The titles of what went, in page order. A widget that went takes its complications with it, unnamed. */
function removedTitles(configuration: V1Configuration, removed: ReadonlySet<string>, titles: ReadonlyMap<string, string>) {
  const placed = configuration.pages.flatMap(page => page.widgets)
  const titled = (items: { id: string; definitionId: string }[], other: string) =>
    items.filter(item => removed.has(item.id)).map(item => titles.get(item.definitionId) ?? other)
  return {
    widgets: titled(placed, 'A widget'),
    complications: titled(placed.filter(widget => !removed.has(widget.id)).flatMap(widget => Object.values(widget.complications ?? {})), 'A complication'),
  }
}

/**
 * When the server starts, republishes every display whose published revision still pins an older version of a widget
 * than its active one: a built-in a Haku update changed, or an extension widget a display was left on. It then shows
 * the active version without being published again from Studio. A display that can't take it is held, as for an
 * extension update (HAK-463), and isn't retried on later starts until that widget changes again.
 */
export async function republishOutdatedDisplays(db: PoolClient) {
  const { rows: targets } = await db.query<WidgetVersion<WidgetManifest>>(`
    SELECT version.id, version.definition_id AS "definitionId", version.digest,
      version.artifact AS "package", version.created_at AS "createdAt"
    FROM haku_v1.widget_definitions AS definition
    JOIN haku_v1.widget_versions AS version ON version.definition_id = definition.id AND version.id = definition.active_version_id
    WHERE NOT definition.retired
    ORDER BY definition.id
  `)
  return republishAffectedDisplays(db, targets, { outdatedOnly: true })
}

export async function widgetUsage(db: PoolClient, id: string) {
  const { rows } = await db.query<{ id: string }>(`
    SELECT display.id FROM haku_v1.displays AS display
    WHERE ${currentUse} ORDER BY display.id LIMIT 500
  `, [[id]])
  return rows.map(display => display.id)
}

async function requireUnreferencedDefinition(db: PoolClient, id: string) {
  const affectedDisplayIds = await widgetUsage(db, id)
  if (affectedDisplayIds.length) throw new V1Problem(409, 'WIDGET_IN_USE', 'Conflict', undefined, { affectedDisplayIds })
}

export async function activateWidgetVersion(
  db: PoolClient, id: string, versionId: string, expectedActiveVersionId: string | null
) {
  const definition = await lockDefinition(db, id)
  if (definition.activeVersionId !== expectedActiveVersionId) throw new V1Problem(409, 'WIDGET_VERSION_CHANGED', 'Conflict')
  const target = await loadVersion(db, id, versionId)
  let republished: Pick<Republished, 'affectedDisplayIds' | 'heldDisplayIds'> = { affectedDisplayIds: [], heldDisplayIds: [] }
  if (definition.activeVersionId !== versionId) {
    const { affectedDisplayIds, heldDisplayIds } = await republishAffectedDisplays(db, [target])
    republished = { affectedDisplayIds, heldDisplayIds }
    await db.query(`
      UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = $2 WHERE id = $1
    `, [id, versionId])
  }
  const { extensionId: _extensionId, ...summary } = definition
  return {
    definition: { ...summary, activeVersionId: versionId, title: target.package.title, retired: false },
    ...republished,
  }
}

/** Whether a published display is held on another version of the widget. */
async function pinsAnotherVersion(db: PoolClient, id: string, versionId: string) {
  return (await db.query(`
    SELECT FROM haku_v1.display_revision_widgets AS widget
    JOIN haku_v1.displays AS display ON display.id = widget.display_id AND display.active_revision_id = widget.revision_id
    WHERE widget.definition_id = $1 AND widget.version_id <> $2 AND NOT display.archived LIMIT 1
  `, [id, versionId])).rowCount! > 0
}

async function loadVersion(db: PoolClient, id: string, versionId: string) {
  const { rows: [target] } = await db.query<WidgetVersion<WidgetManifest>>(`
    SELECT id, definition_id AS "definitionId", digest, artifact AS "package", created_at AS "createdAt"
    FROM haku_v1.widget_versions WHERE definition_id = $1 AND id = $2
  `, [id, versionId])
  if (!target) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  return target
}

/**
 * Switches an extension's widgets to another release. Displays that use a changed widget are republished, or keep
 * the old version when they can't take the new one. With `removal`, widgets that can't stay leave them instead.
 */
export async function activateExtensionWidgets(
  db: PoolClient, extensionId: string, current: Map<string, string>, next: Map<string, string>, rollback: Map<string, string>,
  /** Set when either release is a test build (HAK-600); `toTest` when the next one is. */
  tests?: { toTest: boolean },
  /** `catchUp` when no display may stay on an earlier version, whether or not this switch changes that widget. */
  { removal = false, catchUp = false } = {},
) {
  const changes: WidgetVersion<WidgetManifest>[] = []
  for (const [id, versionId] of next) {
    if (current.get(id) !== versionId || catchUp && await pinsAnotherVersion(db, id, versionId)) changes.push(await loadVersion(db, id, versionId))
  }
  const dropped = new Set([...current.keys()].filter(id => !next.has(id)))
  if (!removal) for (const id of dropped) await requireUnreferencedDefinition(db, id)
  const from = new Map<string, WidgetManifest>()
  if (tests) for (const { definitionId } of changes) {
    const versionId = current.get(definitionId)
    if (versionId) from.set(definitionId, (await loadVersion(db, definitionId, versionId)).package)
  }
  const republished = await republishAffectedDisplays(db, changes, {
    tests: tests && { extensionId, toTest: tests.toTest, from }, removal: removal ? { dropped } : undefined,
  })
  if (removal) for (const id of dropped) await requireUnreferencedDefinition(db, id)
  const ids = new Set([...current.keys(), ...next.keys(), ...rollback.keys()])
  await db.query(`
    UPDATE haku_v1.widget_definitions SET active_version_id = NULL, previous_version_id = NULL
    WHERE extension_id = $1 AND (active_version_id IS NOT NULL OR previous_version_id IS NOT NULL)
      AND NOT (id = ANY($2::uuid[]))
  `, [extensionId, [...ids]])
  for (const id of ids) {
    await db.query(`
      UPDATE haku_v1.widget_definitions SET active_version_id = $2, previous_version_id = $3
      WHERE extension_id = $4 AND id = $1
    `, [id, next.get(id) ?? null, rollback.get(id) ?? null, extensionId])
  }
  return republished
}

export async function retireWidgetDefinition(db: PoolClient, id: string) {
  const definition = await lockDefinition(db, id)
  if (definition.key === builtInLightKey || definition.key.startsWith('haku.')) throw new V1Problem(409, 'BUILTIN_WIDGET', 'Conflict')
  await requireUnreferencedDefinition(db, id)
  await db.query('UPDATE haku_v1.widget_definitions SET retired = true, active_version_id = NULL WHERE id = $1', [id])
}
