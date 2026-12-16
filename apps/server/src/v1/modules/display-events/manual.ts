import type { V1ManualNavigation } from '@haku/contracts'
import type { Pool } from 'pg'
import { inV1Transaction } from '../../database.ts'
import { V1Problem } from '../../problem.ts'
import { lockDisplaySession } from '../displays/pairings.ts'

/** Checks a page someone chose on a paired display against its active revision, and names the display. */
export function checkManualNavigation(pool: Pool, token: string | undefined, request: V1ManualNavigation) {
  return inV1Transaction(pool, async db => {
    const { displayId, activeRevisionId } = await lockDisplaySession(db, token)
    const { revisionId, pageId } = request
    if (revisionId !== activeRevisionId) {
      throw new V1Problem(409, 'REVISION_CHANGED', 'Conflict', undefined, { currentRevisionId: activeRevisionId })
    }
    const page = await db.query(`
      SELECT 1 FROM haku_v1.display_revisions WHERE display_id = $1 AND id = $2
        AND document -> 'pages' @> jsonb_build_array(jsonb_build_object('id', $3::text))
    `, [displayId, revisionId, pageId])
    if (!page.rowCount) throw new V1Problem(422, 'INVALID_NAVIGATION_PAGE', 'Unprocessable Content')
    return displayId
  })
}
