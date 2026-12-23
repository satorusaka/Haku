import { createHash, randomUUID } from 'node:crypto'
import type { WidgetManifest } from '@haku/contracts/widgets'
import type { Pool, PoolClient } from 'pg'
import { V1Problem } from '../../problem.ts'

/** A stored widget package. A complication is stored the same way and checked by `kind` where it matters. */
export type WidgetVersion<P extends WidgetManifest = WidgetManifest> = { id: string; definitionId: string; digest: string; package: P; createdAt: Date }
export const builtInLightKey = 'haku.light'
type Definition = {
  id: string; key: string; title: string; formatVersion: 1; activeVersionId: string; retired: false
  /** The installed extension that supplies the widget, so the picker can group by it; null for built-in and imported widgets. */
  extension: { id: string; title: string; version: string } | null
}
const columns = 'id, definition_id AS "definitionId", digest, artifact AS "package", created_at AS "createdAt"'

export function widgetPackageDigest(manifest: WidgetManifest) {
  const canonical = JSON.stringify(manifest, (_key, value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value
    const fields = value as Record<string, unknown>
    return Object.fromEntries(Object.keys(fields).sort().map(key => [key, fields[key]]))
  })
  return createHash('sha256').update(canonical).digest('hex')
}

/**
 * Stores a widget version. A published release number means one widget for good. A test build's (HAK-600) reserves
 * nothing: any number of them may share a release number, which the published version then takes. `builtIn` is a widget
 * that comes with Haku, alone or in a bundled extension: only those have a `haku.` key.
 */
export async function stageWidgetVersion<P extends WidgetManifest>(
  db: PoolClient, manifest: P, extensionId: string | null = null, builtIn = false, test = false,
) {
  if (/^haku[.-]/.test(manifest.key) !== builtIn) throw new V1Problem(422, 'RESERVED_WIDGET_KEY', 'Unprocessable Content')
  await db.query(`
    INSERT INTO haku_v1.widget_definitions (id, key, extension_id) VALUES ($1, $2, $3)
    ON CONFLICT (format_version, key) DO NOTHING
  `, [randomUUID(), manifest.key, extensionId])
  const { rows: [definition] } = await db.query<{ id: string; retired: boolean; extensionId: string | null }>(`
    SELECT id, retired, extension_id AS "extensionId" FROM haku_v1.widget_definitions WHERE key = $1 FOR UPDATE
  `, [manifest.key])
  if (definition.extensionId !== extensionId) throw new V1Problem(409, 'WIDGET_SOURCE_CONFLICT', 'Conflict')
  if (definition.retired) throw new V1Problem(409, 'WIDGET_RETIRED', 'Conflict')
  const digest = widgetPackageDigest(manifest)
  if (test) {
    const { rows: [version] } = await db.query<WidgetVersion<P>>(`
      INSERT INTO haku_v1.widget_versions (definition_id, id, digest, release, artifact, test) VALUES ($1, $2, $3, $4, $5, true)
      ON CONFLICT (definition_id, digest) DO NOTHING RETURNING ${columns}
    `, [definition.id, randomUUID(), digest, manifest.release, manifest])
    return version ?? (await db.query<WidgetVersion<P>>(`
      SELECT ${columns} FROM haku_v1.widget_versions WHERE definition_id = $1 AND digest = $2
    `, [definition.id, digest])).rows[0]!
  }
  if (extensionId || builtIn) {
    const { rows: [existing] } = await db.query<WidgetVersion<P>>(`
      SELECT ${columns} FROM haku_v1.widget_versions WHERE definition_id = $1 AND release = $2 AND NOT test
    `, [definition.id, manifest.release])
    if (existing?.digest === digest) return existing
  }
  const reserved = await db.query(`
    INSERT INTO haku_v1.widget_version_releases (definition_id, release)
    VALUES ($1, $2) ON CONFLICT DO NOTHING
  `, [definition.id, manifest.release])
  if (!reserved.rowCount) throw new V1Problem(409, 'WIDGET_VERSION_EXISTS', 'Conflict')
  // The very widget a test build brought becomes the published one, so displays that show it stay as they are.
  const { rows: [tested] } = await db.query<WidgetVersion<P>>(`
    UPDATE haku_v1.widget_versions SET test = false WHERE definition_id = $1 AND digest = $2 AND test RETURNING ${columns}
  `, [definition.id, digest])
  if (tested) return tested
  const { rows: [version] } = await db.query<WidgetVersion<P>>(`
    INSERT INTO haku_v1.widget_versions (definition_id, id, digest, release, artifact)
    VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING RETURNING ${columns}
  `, [definition.id, randomUUID(), digest, manifest.release, manifest])
  if (!version) throw new V1Problem(409, 'WIDGET_VERSION_EXISTS', 'Conflict')
  return version
}

export async function listWidgets(pool: Pool, after: string | null, limit: number) {
  const { rows } = await pool.query<Definition>(`
    SELECT definition.id, definition.key, version.artifact->>'title' AS title, definition.format_version AS "formatVersion",
      definition.active_version_id AS "activeVersionId", definition.retired,
      CASE WHEN release.version IS NULL THEN NULL
        ELSE json_build_object('id', extension.id, 'title', release.manifest->>'title', 'version', release.manifest->>'version') END AS extension
    FROM haku_v1.widget_definitions AS definition JOIN haku_v1.widget_versions AS version
      ON version.definition_id = definition.id AND version.id = definition.active_version_id
    LEFT JOIN haku_v1.extensions AS extension ON extension.id = definition.extension_id
    LEFT JOIN haku_v1.extension_releases AS release
      ON release.extension_id = extension.id AND release.version = extension.active_version
    WHERE NOT definition.retired AND ($1::uuid IS NULL OR definition.id > $1)
    ORDER BY definition.id LIMIT $2
  `, [after, limit])
  return rows
}

export async function listWidgetVersions(pool: Pool, definitionId: string, after: string | null, limit: number) {
  const found = await pool.query('SELECT 1 FROM haku_v1.widget_definitions WHERE id = $1', [definitionId])
  if (!found.rowCount) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  const { rows } = await pool.query<WidgetVersion>(`
    SELECT ${columns} FROM haku_v1.widget_versions
    WHERE definition_id = $1 AND ($2::uuid IS NULL OR id > $2) ORDER BY id LIMIT $3
  `, [definitionId, after, limit])
  return rows
}

export async function readWidgetVersion(pool: Pool, definitionId: string, versionId: string, owner: boolean) {
  const { rows: [version] } = await pool.query<WidgetVersion<WidgetManifest>>(`
    SELECT ${columns} FROM haku_v1.widget_versions AS version
    WHERE version.definition_id = $1 AND version.id = $2 AND EXISTS (
      SELECT 1 FROM haku_v1.widget_definitions AS definition
      WHERE definition.id = version.definition_id
        AND ($3 OR (NOT definition.retired AND definition.active_version_id = version.id))
    )
  `, [definitionId, versionId, owner])
  if (!version) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
  return version
}

export async function lockActiveWidgetVersions(db: PoolClient, definitionIds: string[]) {
  if (!definitionIds.length) return []
  const { rows } = await db.query<WidgetVersion<WidgetManifest>>(`
    SELECT version.id, version.definition_id AS "definitionId", version.digest,
      version.artifact AS "package", version.created_at AS "createdAt"
    FROM haku_v1.widget_definitions AS definition
    JOIN haku_v1.widget_versions AS version
      ON version.definition_id = definition.id AND version.id = definition.active_version_id
    WHERE definition.id = ANY($1::uuid[]) AND NOT definition.retired
    ORDER BY definition.id FOR SHARE OF definition
  `, [definitionIds])
  return rows
}
