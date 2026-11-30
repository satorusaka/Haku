import type { PoolClient } from 'pg'
import { generateGrid, gridFits, v1ConfigurationSchema, type Orientation, type V1Configuration } from '@haku/contracts'
import { V1Problem } from '../../problem.ts'
import { maximumDraftVersion } from './publications.ts'

/**
 * Calibration (ADR-028): a paired display measured its screen and the person confirmed it. The draft takes the grid
 * generated for that screen, in the orientation its shape suggests, at that orientation's zoom (100% for a new one).
 * Placements that no longer fit move to Unplaced. Nothing goes live until someone publishes in Studio.
 */
export function calibratedConfiguration(configuration: V1Configuration, screen: { widthCssPx: number; heightCssPx: number }) {
  const orientation: Orientation = screen.widthCssPx >= screen.heightCssPx ? 'landscape' : 'portrait'
  const zoom = configuration.profiles[orientation]?.zoom ?? 100
  const profile = generateGrid(screen, zoom) ?? generateGrid(screen, 100)
  if (!profile) return null
  let unplaced = 0
  const pages = configuration.pages.map(page => {
    const placements = page.layouts[orientation]?.placements ?? []
    const kept = placements.filter(placement => gridFits(profile, placement))
    unplaced += placements.length - kept.length
    return { ...page, layouts: { ...page.layouts, [orientation]: { type: 'grid' as const, placements: kept } } }
  })
  const next: V1Configuration = {
    ...configuration,
    // The first measured screen becomes the default; a display calibrated in its other orientation keeps its default.
    defaultOrientation: configuration.profiles[configuration.defaultOrientation] ? configuration.defaultOrientation : orientation,
    profiles: { ...configuration.profiles, [orientation]: profile },
    pages,
  }
  return { configuration: next, orientation, profile, unplaced }
}

export async function calibrateDraft(db: PoolClient, displayId: string, screen: { widthCssPx: number; heightCssPx: number }) {
  const { rows: [draft] } = await db.query<{ version: number; document: unknown }>(
    'SELECT version, document FROM haku_v1.display_drafts WHERE display_id = $1 FOR UPDATE', [displayId],
  )
  if (!draft) throw new Error('Registered display has no draft.')
  if (draft.version >= maximumDraftVersion) throw new V1Problem(409, 'DRAFT_LIMIT', 'Conflict')
  const result = calibratedConfiguration(v1ConfigurationSchema.parse(draft.document), screen)
  if (!result) throw new V1Problem(422, 'SCREEN_TOO_SMALL', 'Unprocessable Content')
  const { rows: [saved] } = await db.query<{ version: number }>(
    'UPDATE haku_v1.display_drafts SET document = $2, version = version + 1 WHERE display_id = $1 RETURNING version',
    [displayId, result.configuration],
  )
  return { version: saved!.version, orientation: result.orientation, profile: result.profile, unplaced: result.unplaced }
}
