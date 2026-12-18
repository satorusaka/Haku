import { v1ConfigurationSchema } from '@haku/contracts'
import type { FieldIssue, V1Configuration } from '@haku/contracts'
import { validateSettings, type V3Manifest } from '@haku/contracts/v3'
import type { PoolClient } from 'pg'
import { V1Problem } from '../../problem.ts'
import { appendRevision } from '../displays/publications.ts'
import { prepareRevisionBindings } from '../displays/revision-bindings.ts'
import { lockSpace } from '../spaces/store.ts'
import { builtInLightKey } from './catalog.ts'
import type { WidgetPackage, WidgetVersion } from './catalog.ts'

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
 * A new widget version may change a setting's kind (such as text to a list). A placed widget's value for a setting
 * the new version no longer accepts is dropped, so the widget uses that setting's default instead of refusing the update.
 */
function dropRefusedSettings(configuration: V1Configuration, targets: Map<string, WidgetVersion<WidgetPackage>>) {
  let changed = false
  const clean = <T extends Record<string, unknown>>(definitionId: string, settings: T): T => {
    const target = targets.get(definitionId)
    if (!target) return settings
    const refused = new Set(validateSettings(target.package as unknown as V3Manifest, settings)
      .map(issue => issue.path.match(/^\/settings\/([^/]+)$/)?.[1]?.replaceAll('~1', '/').replaceAll('~0', '~'))
      .filter(key => key !== undefined))
    if (!refused.size) return settings
    changed = true
    return Object.fromEntries(Object.entries(settings).filter(([key]) => !refused.has(key))) as T
  }
  const pages = configuration.pages.map(page => ({
    ...page,
    widgets: page.widgets.map(widget => ({
      ...widget,
      settings: clean(widget.definitionId, widget.settings),
      ...(widget.complications ? {
        complications: Object.fromEntries(Object.entries(widget.complications)
          .map(([slot, item]) => [slot, { ...item, settings: clean(item.definitionId, item.settings) }])),
      } : {}),
    })),
  }))
  return changed ? { ...configuration, pages } : configuration
}

/** The display's draft drops the same values, so the next publish from Studio doesn't refuse them. */
async function dropRefusedDraftSettings(db: PoolClient, displayId: string, targets: Map<string, WidgetVersion<WidgetPackage>>) {
  const { rows: [draft] } = await db.query<{ document: unknown }>(
    'SELECT document FROM haku_v1.display_drafts WHERE display_id = $1 FOR UPDATE', [displayId],
  )
  const parsed = v1ConfigurationSchema.safeParse(draft?.document)
  if (!parsed.success) return
  const cleaned = dropRefusedSettings(parsed.data, targets)
  if (cleaned === parsed.data) return
  await db.query('UPDATE haku_v1.display_drafts SET document = $2, version = version + 1 WHERE display_id = $1', [displayId, cleaned])
}

async function republishAffectedDisplays(db: PoolClient, targets: WidgetVersion<WidgetPackage>[]) {
  if (!targets.length) return []
  const definitionIds = targets.map(target => target.definitionId)
  const { rows: spaces } = await db.query<{ id: string }>(`
    SELECT DISTINCT display.space_id AS id FROM haku_v1.displays AS display
    WHERE ${currentUse} ORDER BY id
  `, [definitionIds])
  for (const space of spaces) await lockSpace(db, space.id)

  // The definition lock prevents new uses while the Space locks stabilize current uses.
  const { rows: displays } = await db.query<{ id: string; space_id: string; active_revision_id: string }>(`
    SELECT display.id, display.space_id, display.active_revision_id FROM haku_v1.displays AS display
    WHERE ${currentUse} ORDER BY display.id FOR UPDATE OF display
  `, [definitionIds])
  const incompatibleDisplays: string[] = []
  const issues: FieldIssue[] = []
  for (const display of displays) {
    const { rows: [revision] } = await db.query<{ document: unknown }>(
      'SELECT document FROM haku_v1.display_revisions WHERE display_id = $1 AND id = $2',
      [display.id, display.active_revision_id],
    )
    const byDefinition = new Map(targets.map(target => [target.definitionId, target]))
    const configuration = dropRefusedSettings(v1ConfigurationSchema.parse(revision.document), byDefinition)
    const { rows: pinned } = await db.query<WidgetVersion<WidgetPackage>>(`
      SELECT DISTINCT version.id, version.definition_id AS "definitionId", version.digest,
        version.artifact AS "package", version.created_at AS "createdAt"
      FROM haku_v1.display_revision_widgets AS widget
      JOIN haku_v1.widget_versions AS version ON version.definition_id = widget.definition_id AND version.id = widget.version_id
      WHERE widget.display_id = $1 AND widget.revision_id = $2
    `, [display.id, display.active_revision_id])
    const versions = new Map(pinned.map(version => [version.definitionId, version]))
    for (const target of targets) if (versions.has(target.definitionId)) versions.set(target.definitionId, target)
    try {
      const bindings = await prepareRevisionBindings(db, display.id, configuration, [...versions.values()])
      await appendRevision(db, display.id, configuration, bindings)
      await dropRefusedDraftSettings(db, display.id, byDefinition)
    } catch (error) {
      if (!(error instanceof V1Problem) || error.status !== 422) throw error
      if (incompatibleDisplays.length < 500) incompatibleDisplays.push(display.id)
      const displayIssues = error.details?.issues ?? [{ path: '/configuration', code: error.code, message: 'Review this display configuration.' }]
      for (const issue of displayIssues.slice(0, 100 - issues.length)) {
        issues.push({ ...issue, path: '/displays/' + display.id + issue.path })
      }
    }
  }
  if (incompatibleDisplays.length) {
    throw new V1Problem(422, 'INCOMPATIBLE_WIDGET_VERSION', 'Unprocessable Content', undefined, {
      affectedDisplayIds: incompatibleDisplays, issues,
    })
  }
  return displays.map(display => display.id)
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
  let affectedDisplayIds: string[] = []
  if (definition.activeVersionId !== versionId) {
    affectedDisplayIds = await republishAffectedDisplays(db, [target])
    await db.query(`
      UPDATE haku_v1.widget_definitions SET previous_version_id = active_version_id, active_version_id = $2 WHERE id = $1
    `, [id, versionId])
  }
  const { extensionId: _extensionId, ...summary } = definition
  return {
    definition: { ...summary, activeVersionId: versionId, title: target.package.title, retired: false },
    affectedDisplayIds,
  }
}

async function loadVersion(db: PoolClient, id: string, versionId: string) {
  const { rows: [target] } = await db.query<WidgetVersion<WidgetPackage>>(`
    SELECT id, definition_id AS "definitionId", digest, artifact AS "package", created_at AS "createdAt"
    FROM haku_v1.widget_versions WHERE definition_id = $1 AND id = $2
  `, [id, versionId])
  if (!target) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  return target
}

/**
 * Switches an extension's widgets to another release. Displays that use a changed widget are republished.
 */
export async function activateExtensionWidgets(
  db: PoolClient, extensionId: string, current: Map<string, string>, next: Map<string, string>, rollback: Map<string, string>
) {
  const changes: WidgetVersion<WidgetPackage>[] = []
  for (const [id, versionId] of next) {
    if (current.get(id) !== versionId) changes.push(await loadVersion(db, id, versionId))
  }
  for (const id of current.keys()) {
    if (!next.has(id)) await requireUnreferencedDefinition(db, id)
  }
  const affectedDisplayIds = await republishAffectedDisplays(db, changes)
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
  return affectedDisplayIds
}

export async function retireWidgetDefinition(db: PoolClient, id: string) {
  const definition = await lockDefinition(db, id)
  if (definition.key === builtInLightKey || definition.key.startsWith('haku.')) throw new V1Problem(409, 'BUILTIN_WIDGET', 'Conflict')
  await requireUnreferencedDefinition(db, id)
  await db.query('UPDATE haku_v1.widget_definitions SET retired = true, active_version_id = NULL WHERE id = $1', [id])
}
