import { readFile } from 'node:fs/promises'
import type { Pool } from 'pg'
import { validateManifest } from '@haku/contracts/v3'
import type { V3Manifest } from '@haku/contracts/v3'
import { inV1Transaction } from '../../database.ts'
import { stageWidgetVersion } from './catalog.ts'
import { readV3Registry } from './format.ts'

const builtinsFile = new URL('v3-builtins.json', import.meta.url)

/**
 * Seeds the v3 built-in widgets when a format 3 server starts (HAK-295). Each built-in release is content-addressed
 * (dev/v3/build-builtins.mjs), so a changed widget stages a new version and becomes active; revisions that pinned
 * the old version keep it until they are published again.
 */
export async function seedV3Builtins(pool: Pool, packages?: V3Manifest[]) {
  const builtins = packages ?? JSON.parse(await readFile(builtinsFile, 'utf8')) as V3Manifest[]
  return inV1Transaction(pool, async db => {
    const registry = await readV3Registry(db)
    const seeded: Array<{ key: string; definitionId: string; versionId: string }> = []
    for (const manifest of builtins) {
      const errors = validateManifest(manifest, registry).filter(item => item.severity === 'error')
      if (errors.length) throw new Error(`Built-in widget ${manifest.key} is invalid: ${errors[0]!.code} at ${errors[0]!.path}`)
      const version = await stageWidgetVersion(db, manifest, null, true)
      await db.query(`
        UPDATE haku_v1.widget_definitions
        SET previous_version_id = active_version_id, active_version_id = $2
        WHERE id = $1 AND active_version_id IS DISTINCT FROM $2
      `, [version.definitionId, version.id])
      seeded.push({ key: manifest.key, definitionId: version.definitionId, versionId: version.id })
    }
    return seeded
  })
}
