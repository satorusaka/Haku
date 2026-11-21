import type { PoolClient } from 'pg'
import { V1Problem } from '../../problem.ts'

async function lockDefinition(db: PoolClient, id: string) {
  const { rows: [definition] } = await db.query<{ id: string; key: string; activeVersionId: string | null }>(`
    SELECT id, key, active_version_id AS "activeVersionId"
    FROM haku_v1.widget_definitions WHERE id = $1 AND NOT retired FOR UPDATE
  `, [id])
  if (!definition) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  return definition
}

async function requireUnreferencedDefinition(db: PoolClient, id: string, code: string) {
  const { rows } = await db.query<{ id: string }>(`
    SELECT DISTINCT display.id FROM haku_v1.display_revision_widgets AS widget
    JOIN haku_v1.displays AS display ON display.id = widget.display_id AND display.active_revision_id = widget.revision_id
    WHERE widget.definition_id = $1 AND NOT display.archived ORDER BY display.id LIMIT 500
  `, [id])
  if (rows.length) throw new V1Problem(409, code, 'Conflict', undefined, { affectedDisplayIds: rows.map(display => display.id) })
}

export async function activateWidgetVersion(db: PoolClient, id: string, versionId: string, expectedActiveVersionId: string | null) {
  const definition = await lockDefinition(db, id)
  if (definition.activeVersionId !== expectedActiveVersionId) throw new V1Problem(409, 'WIDGET_VERSION_CHANGED', 'Conflict')
  const { rows: [target] } = await db.query<{ title: string }>(
    `SELECT artifact->>'title' AS title FROM haku_v1.widget_versions WHERE definition_id = $1 AND id = $2`, [id, versionId],
  )
  if (!target) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  if (definition.activeVersionId !== versionId) {
    await requireUnreferencedDefinition(db, id, 'WIDGET_UPGRADE_REQUIRED')
    await db.query('UPDATE haku_v1.widget_definitions SET active_version_id = $2 WHERE id = $1', [id, versionId])
  }
  return { ...definition, activeVersionId: versionId, title: target.title, retired: false }
}

export async function retireWidgetDefinition(db: PoolClient, id: string) {
  await lockDefinition(db, id)
  await requireUnreferencedDefinition(db, id, 'WIDGET_IN_USE')
  await db.query('UPDATE haku_v1.widget_definitions SET retired = true, active_version_id = NULL WHERE id = $1', [id])
}
