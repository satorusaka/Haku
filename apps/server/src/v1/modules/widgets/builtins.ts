import { readFile } from 'node:fs/promises'
import type { Pool, PoolClient } from 'pg'
import { v1ConfigurationSchema, v1DraftParkingSchema, withoutRemovedWidgets } from '@haku/contracts'
import { validateManifest } from '@haku/contracts/widgets'
import type { WidgetManifest } from '@haku/contracts/widgets'
import { inV1Transaction } from '../../database.ts'
import { republishOutdatedDisplays } from './activation.ts'
import { stageWidgetVersion } from './catalog.ts'
import { readWidgetRegistry } from './format.ts'

const builtinsFile = new URL('builtins.json', import.meta.url)

/**
 * Seeds the built-in widgets when the server starts (HAK-295). Each built-in release is content-addressed
 * (dev/widgets/build-builtins.mjs), so a changed widget stages a new version and becomes active. Displays whose published
 * revision pins an older version of any widget, built-in or from an extension, are then republished with the active
 * one, so a Haku update reaches them without a publish from Studio; one that can't take it is held (HAK-463).
 *
 * A built-in Haku no longer ships is retired: it leaves the catalog and every display draft, and the next publish of a
 * display that still shows it drops it there too. A retired built-in that ships again comes back.
 */
export async function seedBuiltins(pool: Pool, packages?: WidgetManifest[]) {
  const builtins = packages ?? JSON.parse(await readFile(builtinsFile, 'utf8')) as WidgetManifest[]
  return inV1Transaction(pool, async db => {
    const registry = await readWidgetRegistry(db)
    const seeded: Array<{ key: string; definitionId: string; versionId: string }> = []
    await db.query(`
      UPDATE haku_v1.widget_definitions SET retired = false
      WHERE retired AND extension_id IS NULL AND key = ANY($1::text[])
    `, [builtins.map(manifest => manifest.key)])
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
    const retired = await retireUnshippedBuiltins(db, builtins.map(manifest => manifest.key))
    const republished = await republishOutdatedDisplays(db)
    return { seeded, retired, ...republished }
  })
}

async function retireUnshippedBuiltins(db: PoolClient, shipped: string[]) {
  const { rows: retired } = await db.query<{ id: string; key: string }>(`
    UPDATE haku_v1.widget_definitions SET retired = true, active_version_id = NULL, previous_version_id = NULL
    WHERE NOT retired AND extension_id IS NULL AND key ~ '^haku[.-]' AND NOT (key = ANY($1::text[]))
    RETURNING id, key
  `, [shipped])
  if (retired.length) await dropFromDrafts(db, new Set(retired.map(row => row.id)))
  return retired.map(row => row.key)
}

/** Takes retired widgets out of every display draft, so Studio stops showing them and the next publish leaves them out. */
async function dropFromDrafts(db: PoolClient, removed: Set<string>) {
  const { rows: drafts } = await db.query<{ displayId: string; document: unknown; parking: unknown }>(`
    SELECT display_id AS "displayId", document, parked_positions AS parking FROM haku_v1.display_drafts
    ORDER BY display_id FOR UPDATE
  `)
  for (const draft of drafts) {
    const parsed = v1ConfigurationSchema.safeParse(draft.document)
    if (!parsed.success) continue
    const configuration = withoutRemovedWidgets(parsed.data, item => removed.has(item.definitionId))
    if (configuration === parsed.data) continue
    const instances = new Set(configuration.pages.flatMap(page => page.widgets.map(widget => widget.id)))
    const parking = (v1DraftParkingSchema.safeParse(draft.parking).data ?? []).filter(point => instances.has(point.instanceId))
    await db.query(`
      UPDATE haku_v1.display_drafts SET document = $2, parked_positions = $3, version = version + 1 WHERE display_id = $1
    `, [draft.displayId, configuration, JSON.stringify(parking)])
  }
}
