import { v1ConfigurationSchema } from '@haku/contracts'
import type { FieldIssue } from '@haku/contracts'
import type { PoolClient } from 'pg'
import { V1Problem } from '../../problem.ts'
import { appendRevision } from '../displays/publications.ts'
import { prepareRevisionBindings } from '../displays/revision-bindings.ts'
import { lockSpace } from '../spaces/store.ts'
import { builtInLightKey } from './catalog.ts'
import type { WidgetPackage, WidgetVersion } from './catalog.ts'
import { v2Publishing } from './format.ts'
import type { WidgetFormat, WidgetPublishing } from './format.ts'

async function lockDefinition(db: PoolClient, id: string, format: WidgetFormat) {
  const { rows: [definition] } = await db.query<{ id: string; key: string; activeVersionId: string | null; extensionId: string | null }>(`
    SELECT id, key, active_version_id AS "activeVersionId", extension_id AS "extensionId"
    FROM haku_v1.widget_definitions WHERE id = $1 AND NOT retired AND format_version = $2 FOR UPDATE
  `, [id, format])
  if (!definition) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  if (definition.extensionId !== null) throw new V1Problem(409, 'WIDGET_MANAGED_BY_EXTENSION', 'Conflict')
  return definition
}

const currentUse = `NOT display.archived AND EXISTS (
  SELECT 1 FROM haku_v1.display_revision_widgets AS widget
  WHERE widget.definition_id = ANY($1::uuid[]) AND widget.display_id = display.id AND widget.revision_id = display.active_revision_id
)`

async function republishAffectedDisplays(db: PoolClient, targets: WidgetVersion<WidgetPackage>[], publishing: WidgetPublishing = v2Publishing) {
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
    const configuration = v1ConfigurationSchema.parse(revision.document)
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
      const bindings = await prepareRevisionBindings(db, display.id, configuration, [...versions.values()], publishing)
      await appendRevision(db, display.id, configuration, bindings)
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
  db: PoolClient, id: string, versionId: string, expectedActiveVersionId: string | null, publishing: WidgetPublishing = v2Publishing,
) {
  const definition = await lockDefinition(db, id, publishing.format)
  if (definition.activeVersionId !== expectedActiveVersionId) throw new V1Problem(409, 'WIDGET_VERSION_CHANGED', 'Conflict')
  const target = await loadVersion(db, id, versionId)
  let affectedDisplayIds: string[] = []
  if (definition.activeVersionId !== versionId) {
    affectedDisplayIds = await republishAffectedDisplays(db, [target], publishing)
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
 * Switches an extension's widgets to another release. Displays that use a changed widget are republished in the
 * server's own widget format, so a format 3 server checks them with the v3 rules.
 */
export async function activateExtensionWidgets(
  db: PoolClient, extensionId: string, current: Map<string, string>, next: Map<string, string>, rollback: Map<string, string>,
  publishing: WidgetPublishing,
) {
  const changes: WidgetVersion<WidgetPackage>[] = []
  for (const [id, versionId] of next) {
    if (current.get(id) !== versionId) changes.push(await loadVersion(db, id, versionId))
  }
  for (const id of current.keys()) {
    if (!next.has(id)) await requireUnreferencedDefinition(db, id)
  }
  const affectedDisplayIds = await republishAffectedDisplays(db, changes, publishing)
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

export async function retireWidgetDefinition(db: PoolClient, id: string, format: WidgetFormat = 2) {
  const definition = await lockDefinition(db, id, format)
  if (definition.key === builtInLightKey || definition.key.startsWith('haku.')) throw new V1Problem(409, 'BUILTIN_WIDGET', 'Conflict')
  await requireUnreferencedDefinition(db, id)
  await db.query('UPDATE haku_v1.widget_definitions SET retired = true, active_version_id = NULL WHERE id = $1', [id])
}
