import type { PoolClient } from 'pg'
import { generateGrid, switchedProfile, v1ConfigurationSchema, withProfile, type Orientation, type V1Configuration } from '@haku/contracts'
import { V1Problem } from '../../problem.ts'
import { maximumDraftVersion } from './publications.ts'

type Screen = { widthCssPx: number; heightCssPx: number }

/**
 * Calibration (ADR-028): a paired display measured its screen and the person confirmed it. The draft takes the grid
 * generated for that screen, in the orientation its shape suggests, at that orientation's zoom (100% for a new one).
 * A screen of a shape the display has no layout for, while it has one for the other shape, switches the display to the
 * new shape by default: its pages move onto the new grid and the old layout goes. `add` keeps both layouts instead, for
 * a screen that rotates, and the new one starts from the old. Placements move with the grid, and only widgets with no room left go to the work board. Nothing goes
 * live until someone publishes in Studio, where an open editor picks the new grid up.
 */
export function calibratedConfiguration(configuration: V1Configuration, screen: Screen, layouts: 'switch' | 'add' = 'switch') {
  const orientation: Orientation = screen.widthCssPx >= screen.heightCssPx ? 'landscape' : 'portrait'
  const other: Orientation = orientation === 'landscape' ? 'portrait' : 'landscape'
  const switching = layouts === 'switch' && !configuration.profiles[orientation] && Boolean(configuration.profiles[other])
  const zoom = configuration.profiles[orientation]?.zoom ?? (switching ? configuration.profiles[other]?.zoom : undefined) ?? 100
  const profile = generateGrid(screen, zoom) ?? generateGrid(screen, 100)
  if (!profile) return null
  const { configuration: next, unplaced } = switching
    ? switchedProfile(configuration, orientation, profile)
    : withProfile(configuration, orientation, profile)
  const change = switching ? 'switched' as const : configuration.profiles[orientation] ? 'resized' as const
    : configuration.profiles[other] ? 'added' as const : 'first' as const
  return { configuration: next, orientation, profile, unplaced, change }
}

export async function calibrateDraft(db: PoolClient, displayId: string, screen: Screen, layouts: 'switch' | 'add' = 'switch') {
  const { rows: [draft] } = await db.query<{ version: number; document: unknown }>(
    'SELECT version, document FROM haku_v1.display_drafts WHERE display_id = $1 FOR UPDATE', [displayId],
  )
  if (!draft) throw new Error('Registered display has no draft.')
  if (draft.version >= maximumDraftVersion) throw new V1Problem(409, 'DRAFT_LIMIT', 'Conflict')
  const result = calibratedConfiguration(v1ConfigurationSchema.parse(draft.document), screen, layouts)
  if (!result) throw new V1Problem(422, 'SCREEN_TOO_SMALL', 'Unprocessable Content')
  const { rows: [saved] } = await db.query<{ version: number }>(
    'UPDATE haku_v1.display_drafts SET document = $2, version = version + 1 WHERE display_id = $1 RETURNING version',
    [displayId, result.configuration],
  )
  return { version: saved!.version, orientation: result.orientation, profile: result.profile, unplaced: result.unplaced, change: result.change }
}
