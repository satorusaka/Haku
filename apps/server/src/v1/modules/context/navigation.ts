import type { V1Configuration, V1ManualNavigation, V1Navigation } from '@haku/contracts'
import type { Pool, PoolClient } from 'pg'
import { inV1Transaction } from '../../database.ts'
import { V1Problem } from '../../problem.ts'
import { lockDisplaySession } from '../displays/pairings.ts'

export async function readContextNavigation(
  db: PoolClient, displayId: string, pairingId: string, revisionId: string, configuration: V1Configuration,
) {
  const { rows: [active] } = await db.query<{
    navigationId: string; pageId: string; manualPage: string | null; expiresAt: Date; integrationId: string
  }>(`
    SELECT intent.id AS "navigationId", intent.page_id AS "pageId", manual.page_id AS "manualPage",
      intent.expires_at AS "expiresAt", integration.id AS "integrationId"
    FROM haku_v1.context_navigation_intents AS intent
    JOIN haku_v1.context_events AS event ON event.id = intent.event_id
    JOIN haku_v1.integrations AS integration ON integration.id = event.integration_id
      AND integration.connection_generation = event.generation AND integration.provider_instance_id = event.provider_instance_id
    LEFT JOIN haku_v1.context_manual_navigation AS manual ON manual.display_id = intent.display_id AND manual.pairing_id = $3
    WHERE intent.display_id = $1 AND intent.revision_id = $2 AND intent.expires_at > clock_timestamp()
      AND integration.enabled AND integration.status = 'ready' AND integration.retired_at IS NULL
  `, [displayId, revisionId, pairingId])
  if (!active || !configuration.pages.some(page => page.id === active.pageId)) return undefined
  const { pageId, manualPage, navigationId, expiresAt, integrationId } = active
  const returnPageId = manualPage && configuration.pages.some(page => page.id === manualPage) ? manualPage : configuration.homePageId
  if (!returnPageId) return undefined
  const navigation: V1Navigation = { revisionId, navigationId, pageId, returnPageId, expiresAt: expiresAt.toISOString() }
  return { navigation, integrationId }
}

export function recordManualNavigation(pool: Pool, token: string | undefined, request: V1ManualNavigation) {
  return inV1Transaction(pool, async db => {
    const { displayId, pairingId, activeRevisionId } = await lockDisplaySession(db, token)
    const { revisionId, pageId } = request
    if (revisionId !== activeRevisionId) {
      throw new V1Problem(409, 'REVISION_CHANGED', 'Conflict', undefined, { currentRevisionId: activeRevisionId })
    }
    const page = await db.query(`
      SELECT 1 FROM haku_v1.display_revisions WHERE display_id = $1 AND id = $2
        AND document -> 'pages' @> jsonb_build_array(jsonb_build_object('id', $3::text))
    `, [displayId, revisionId, pageId])
    if (!page.rowCount) throw new V1Problem(422, 'INVALID_NAVIGATION_PAGE', 'Unprocessable Content')
    await db.query(`
      INSERT INTO haku_v1.context_manual_navigation (display_id, pairing_id, revision_id, page_id)
      VALUES ($1, $2, $3, $4) ON CONFLICT (display_id) DO UPDATE
      SET pairing_id = EXCLUDED.pairing_id, revision_id = EXCLUDED.revision_id, page_id = EXCLUDED.page_id, recorded_at = clock_timestamp()
    `, [displayId, pairingId, revisionId, pageId])
    await db.query('DELETE FROM haku_v1.context_navigation_intents WHERE display_id = $1', [displayId])
    return displayId
  })
}
