// The widget packages published revisions use, kept in memory. A package is by far the largest part of a snapshot and
// never changes once stored, while a display's snapshot is read again on every report its integrations send.
import type { PoolClient } from 'pg'
import type { WidgetVersion } from '../widgets/catalog.ts'
import { usedIconNames } from './icons.ts'

export type RevisionPackage = {
  version: WidgetVersion
  /** The version as a snapshot carries it, and its size as JSON. */
  definition: Omit<WidgetVersion, 'createdAt'> & { createdAt: string }
  bytes: number
  /** Every icon the package names. */
  icons: ReadonlySet<string>
}

/** Packages kept at once. The ones used longest ago go first. */
const packageLimit = 256
const packages = new Map<string, RevisionPackage>()

function remember(version: WidgetVersion): RevisionPackage {
  const definition = { ...version, createdAt: version.createdAt.toISOString() }
  return { version, definition, bytes: Buffer.byteLength(JSON.stringify(definition)), icons: usedIconNames(version.package) }
}

/** The packages of one display revision, in a stable order. Only those not in memory yet are read whole. */
export async function readRevisionPackages(db: PoolClient, displayId: string, revisionId: string): Promise<RevisionPackage[]> {
  const { rows } = await db.query<{ id: string; definitionId: string; digest: string }>(`
    SELECT DISTINCT version.id, version.definition_id AS "definitionId", version.digest
    FROM haku_v1.display_revision_widgets AS widget
    JOIN haku_v1.widget_versions AS version ON version.definition_id = widget.definition_id AND version.id = widget.version_id
    WHERE widget.display_id = $1 AND widget.revision_id = $2
    ORDER BY "definitionId", version.id
  `, [displayId, revisionId])
  const keyOf = (row: { id: string; definitionId: string; digest: string }) => `${row.definitionId}:${row.id}:${row.digest}`
  const found = new Map(rows.flatMap(row => {
    const known = packages.get(keyOf(row))
    return known ? [[keyOf(row), known] as const] : []
  }))
  const missing = rows.filter(row => !found.has(keyOf(row)))
  if (missing.length) {
    const { rows: versions } = await db.query<WidgetVersion>(`
      SELECT id, definition_id AS "definitionId", digest, artifact AS "package", created_at AS "createdAt"
      FROM haku_v1.widget_versions
      WHERE (definition_id, id) IN (SELECT * FROM unnest($1::uuid[], $2::uuid[]))
    `, [missing.map(row => row.definitionId), missing.map(row => row.id)])
    for (const version of versions) found.set(keyOf(version), remember(version))
  }
  for (const [key, entry] of found) {
    packages.delete(key)
    packages.set(key, entry)
  }
  for (const key of packages.keys()) {
    if (packages.size <= packageLimit) break
    packages.delete(key)
  }
  return rows.map(row => found.get(keyOf(row))!)
}
