import type { WidgetManifest } from '@haku/contracts/widgets'
import { v1ConfigurationSchema } from '@haku/contracts'
import type { Pool, PoolClient } from 'pg'
import { afterCommit, inV1Transaction } from '../../database.ts'
import { V1Problem } from '../../problem.ts'
import { lockSpace } from '../spaces/store.ts'
import type { WidgetVersion } from '../widgets/catalog.ts'
import { appendRevision } from './publications.ts'
import { prepareRevisionBindings } from './revision-bindings.ts'

// Displays whose published widgets follow the household (P-HAK-17, HAK-473) are published again when what the household's
// defaults stand for changes: the Owner changes them, a calendar joins, or a resource is enabled, disabled or retired.

/** Active revisions with an input bound to the household marker. */
const following = `
  SELECT display.id, display.space_id, display.active_revision_id FROM haku_v1.displays AS display
  JOIN haku_v1.display_revisions AS revision ON revision.display_id = display.id AND revision.id = display.active_revision_id
  WHERE NOT display.archived AND jsonb_path_exists(revision.document, '$.pages[*].widgets[*].** ? (@ == "household")')
`

/**
 * Publishes again each following display whose household bindings would change, with the widget versions its revision
 * pins. One that can no longer publish (a required input lost its resource) keeps its revision. Returns the displays
 * published again.
 */
export async function refreshHouseholdFollowers(db: PoolClient): Promise<string[]> {
  const { rows: spaces } = await db.query<{ space_id: string }>(`SELECT DISTINCT space_id FROM (${following}) AS found ORDER BY space_id`)
  for (const space of spaces) await lockSpace(db, space.space_id)
  const { rows: displays } = await db.query<{ id: string; active_revision_id: string }>(`
    ${following} ORDER BY display.id FOR UPDATE OF display
  `)
  const republished: string[] = []
  for (const display of displays) {
    const { rows: [revision] } = await db.query<{ document: unknown }>(
      'SELECT document FROM haku_v1.display_revisions WHERE display_id = $1 AND id = $2', [display.id, display.active_revision_id])
    const configuration = v1ConfigurationSchema.parse(revision!.document)
    const { rows: versions } = await db.query<WidgetVersion<WidgetManifest>>(`
      SELECT DISTINCT version.id, version.definition_id AS "definitionId", version.digest,
        version.artifact AS "package", version.created_at AS "createdAt"
      FROM haku_v1.display_revision_widgets AS widget
      JOIN haku_v1.widget_versions AS version ON version.definition_id = widget.definition_id AND version.id = widget.version_id
      WHERE widget.display_id = $1 AND widget.revision_id = $2
    `, [display.id, display.active_revision_id])
    await db.query('SAVEPOINT household_followers')
    try {
      const bindings = await prepareRevisionBindings(db, display.id, configuration, versions)
      const { rows: current } = await db.query<{ instance_id: string; input_key: string; position: number; resource_id: string }>(`
        SELECT instance_id, input_key, position, resource_id FROM haku_v1.display_revision_bindings
        WHERE display_id = $1 AND revision_id = $2
      `, [display.id, display.active_revision_id])
      const key = (row: { instance_id: string; input_key: string; position: number; resource_id: string }) =>
        [row.instance_id, row.input_key, row.position, row.resource_id].join('|')
      const before = current.map(key).sort().join('\n')
      const after = bindings.resources.map(key).sort().join('\n')
      if (before === after) {
        await db.query('RELEASE SAVEPOINT household_followers')
        continue
      }
      await appendRevision(db, display.id, configuration, bindings)
      await db.query('RELEASE SAVEPOINT household_followers')
      republished.push(display.id)
    } catch (error) {
      if (!(error instanceof V1Problem) || error.status !== 422) throw error
      await db.query('ROLLBACK TO SAVEPOINT household_followers')
    }
  }
  return republished
}

let refresher: (() => void) | undefined

/** Registers how the server publishes following displays again: once per app, with its pool and display stream. */
export function serveHouseholdFollowers(pool: Pool, published: (displayIds: string[]) => void) {
  let running: Promise<void> | undefined
  let again = false
  const run = () => {
    if (running) { again = true; return }
    running = inV1Transaction(pool, refreshHouseholdFollowers).then(published, () => undefined).finally(() => {
      running = undefined
      if (again) { again = false; run() }
    })
  }
  refresher = run
  return {
    stop() { if (refresher === run) refresher = undefined },
    /** Settles once no refresh is running: for tests. */
    async idle() { while (running) await running },
  }
}

/**
 * What the household's defaults stand for may have changed: publish following displays again once this transaction
 * commits. A separate transaction, so a connection's catalog write never waits on Space locks.
 */
export function refreshHouseholdFollowersLater(db: object) {
  afterCommit(db, () => refresher?.())
}
