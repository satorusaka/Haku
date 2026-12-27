import { isDeepStrictEqual } from 'node:util'
import type { WidgetManifest } from '@haku/contracts/widgets'
import {
  calibratedConfiguration, leftOutWidgets, refitParking, v1ConfigurationSchema, v1PublicationIssues, withoutWorkBoard, type V1Calibration, type V1DraftParking,
} from '@haku/contracts'
import type { PoolClient } from 'pg'
import { V1Problem } from '../../problem.ts'
import { lockSpace } from '../spaces/store.ts'
import type { WidgetVersion } from '../widgets/catalog.ts'
import { appendRevision, maximumDraftVersion } from './publications.ts'
import { prepareRevisionBindings } from './revision-bindings.ts'

type Screen = { widthCssPx: number; heightCssPx: number }
type Layouts = 'switch' | 'add'

/**
 * Calibration (ADR-028): a paired display measured its screen and the person confirmed it. The draft and the published
 * pages are each refitted to that screen (`calibratedConfiguration`), and the published ones go live at once (HAK-731).
 * They are refitted on their own, so edits nobody published stay unpublished. Widgets with no room left leave the
 * published pages and wait on the draft's work board. An open editor picks the new draft up.
 */
export async function calibrateDisplay(db: PoolClient, displayId: string, screen: Screen, layouts: Layouts = 'switch') {
  // The Space before the display and its draft, like saving and publishing.
  const { rows: [location] } = await db.query<{ space_id: string }>('SELECT space_id FROM haku_v1.displays WHERE id = $1', [displayId])
  if (!location) throw new Error('Paired display is not registered.')
  await lockSpace(db, location.space_id)
  const { rows: [display] } = await db.query<{ active_revision_id: string | null }>(
    'SELECT active_revision_id FROM haku_v1.displays WHERE id = $1 FOR UPDATE', [displayId],
  )
  const draft = await calibrateDraft(db, displayId, screen, layouts)
  const live = display!.active_revision_id ? await calibrateLive(db, displayId, display!.active_revision_id, screen, layouts) : null
  const { orientation, profile, leftOut, change } = live ?? draft
  const calibration: V1Calibration = { version: draft.version, live: Boolean(live), orientation, profile, unplaced: leftOutWidgets(leftOut), change }
  return { calibration, revisionId: live?.revisionId }
}

/** Refits only the draft, for a display that has never been published. */
export async function calibrateDraft(db: PoolClient, displayId: string, screen: Screen, layouts: Layouts = 'switch') {
  const { rows: [draft] } = await db.query<{ version: number; document: unknown; parking: V1DraftParking }>(
    'SELECT version, document, parked_positions AS parking FROM haku_v1.display_drafts WHERE display_id = $1 FOR UPDATE', [displayId],
  )
  if (!draft) throw new Error('Registered display has no draft.')
  if (draft.version >= maximumDraftVersion) throw new V1Problem(409, 'DRAFT_LIMIT', 'Conflict')
  const result = calibratedConfiguration(v1ConfigurationSchema.parse(draft.document), screen, layouts)
  if (!result) throw new V1Problem(422, 'SCREEN_TOO_SMALL', 'Unprocessable Content')
  const { rows: [saved] } = await db.query<{ version: number }>(
    'UPDATE haku_v1.display_drafts SET document = $2, parked_positions = $3, version = version + 1 WHERE display_id = $1 RETURNING version',
    [displayId, result.configuration, JSON.stringify(refitParking(draft.parking, result))],
  )
  return { ...result, version: saved!.version }
}

/**
 * Publishes the active revision again on the measured screen, with the widget versions it pins. Null when it can no
 * longer publish, such as a required input whose resource is gone: the display keeps showing it scaled to the screen.
 */
async function calibrateLive(db: PoolClient, displayId: string, revisionId: string, screen: Screen, layouts: Layouts) {
  const { rows: [revision] } = await db.query<{ document: unknown }>(
    'SELECT document FROM haku_v1.display_revisions WHERE display_id = $1 AND id = $2', [displayId, revisionId],
  )
  const before = v1ConfigurationSchema.parse(revision!.document)
  const result = calibratedConfiguration(before, screen, layouts)
  if (!result) return null
  // Calibrated to the screen it already has: nothing to publish.
  if (isDeepStrictEqual(result.profile, before.profiles[result.orientation])) return { ...result, revisionId: undefined }
  const configuration = withoutWorkBoard(result.configuration)
  if (v1PublicationIssues(configuration, true).length) return null
  const { rows: versions } = await db.query<WidgetVersion<WidgetManifest>>(`
    SELECT DISTINCT version.id, version.definition_id AS "definitionId", version.digest,
      version.artifact AS "package", version.created_at AS "createdAt"
    FROM haku_v1.display_revision_widgets AS widget
    JOIN haku_v1.widget_versions AS version ON version.definition_id = widget.definition_id AND version.id = widget.version_id
    WHERE widget.display_id = $1 AND widget.revision_id = $2
  `, [displayId, revisionId])
  await db.query('SAVEPOINT calibrate_live')
  try {
    const next = await appendRevision(db, displayId, configuration, await prepareRevisionBindings(db, displayId, configuration, versions))
    await db.query('RELEASE SAVEPOINT calibrate_live')
    return { ...result, revisionId: next!.id }
  } catch (error) {
    if (!(error instanceof V1Problem) || error.status !== 422) throw error
    await db.query('ROLLBACK TO SAVEPOINT calibrate_live')
    return null
  }
}
