import { standardRegistry, validateManifest } from '@haku/contracts/widgets'
import type { WidgetManifest } from '@haku/contracts/widgets'
import type { Pool } from 'pg'
import { readCapabilityRegistry } from './capabilities.ts'

/** SQL: this Haku can't draw some of the installed release's widgets. Another release takes the mark away. */
export const outdatedSql = '(extension.outdated_version IS NOT DISTINCT FROM extension.active_version AND extension.active_version IS NOT NULL)'

/**
 * Marks the installed extensions with widgets this Haku can't draw (HAK-713). Installing refuses such a release, so only
 * a Haku update can leave one behind: run this when the server starts. A marked extension is checked for an update at
 * once, and an update that the Haku before refused is tried again. Extensions bundled with Haku update with it.
 */
export async function markOutdatedExtensions(pool: Pool) {
  const { rows } = await pool.query<{ id: string; package: WidgetManifest }>(`
    SELECT extension.id, version.artifact AS package FROM haku_v1.extensions AS extension
    JOIN haku_v1.extension_release_widgets AS release ON release.extension_id = extension.id AND release.release_version = extension.active_version
    JOIN haku_v1.widget_versions AS version ON version.definition_id = release.definition_id AND version.id = release.widget_version_id
    WHERE NOT extension.bundled
  `)
  const registry = { ...await readCapabilityRegistry(pool), ...standardRegistry }
  const outdated = [...new Set(rows.filter(row => validateManifest(row.package, registry).some(item => item.severity === 'error')).map(row => row.id))]
  await pool.query(`
    UPDATE haku_v1.extensions AS extension SET
      outdated_version = CASE WHEN id = ANY($1::uuid[]) THEN active_version END,
      outdated_since = CASE WHEN id <> ALL($1::uuid[]) THEN NULL WHEN ${outdatedSql} THEN outdated_since ELSE statement_timestamp() END,
      candidate_waiting = CASE WHEN id = ANY($1::uuid[]) THEN NULLIF(candidate_waiting, 'refused') ELSE candidate_waiting END,
      next_check_at = CASE WHEN id = ANY($1::uuid[]) THEN NULL ELSE next_check_at END
    WHERE id = ANY($1::uuid[]) OR outdated_version IS NOT NULL
  `, [outdated])
  return outdated
}
