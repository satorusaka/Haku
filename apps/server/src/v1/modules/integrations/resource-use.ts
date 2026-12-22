// Which of a connection's resources Haku shows now (HAK-564), for an extension that keeps only those up to date: the ones
// published widgets are bound to, every one the Owner turned on while Studio shows a Space's values, and the ones of
// events a display may show.
import type { Pool } from 'pg'

/** How long Studio's use lasts after it last asked, so a page that reloads doesn't end it. Studio asks every 15 s. */
const studioLingerMs = 60_000
/** Changes closer together than this are looked at once. */
const settleMs = 50

export function createResourceUse(pool: Pool, lingerMs = studioLingerMs) {
  const listeners = new Set<() => void>()
  let studioUntil = -Infinity
  let expiry: NodeJS.Timeout | undefined
  let settling: NodeJS.Timeout | undefined
  let shownByEvents: () => Iterable<string> = () => []

  /** What is in use may have changed. Listeners ask again for what they need. */
  function changed() {
    settling ??= setTimeout(() => {
      settling = undefined
      for (const listen of listeners) listen()
    }, settleMs).unref()
  }

  return {
    changed,
    subscribe(listen: () => void) {
      listeners.add(listen)
      return () => { listeners.delete(listen) }
    },
    /** Studio shows a Space's values now. */
    studio() {
      const before = studioUntil
      studioUntil = performance.now() + lingerMs
      clearTimeout(expiry)
      expiry = setTimeout(changed, lingerMs + 1).unref()
      if (before < performance.now()) changed()
    },
    /** Where to ask for the resources of the events displays may show. */
    events(resourceIds: () => Iterable<string>) { shownByEvents = resourceIds },
    /** The provider keys of the connection's resources in use. */
    async keys(integrationId: string) {
      const { rows } = await pool.query<{ key: string }>(`
        SELECT resource.external_key AS key FROM haku_v1.resources AS resource
        WHERE resource.integration_id = $1 AND resource.retired_at IS NULL AND resource.enablement_id IS NOT NULL
          AND ($2 OR resource.id = ANY($3::uuid[]) OR resource.id IN (
            SELECT binding.resource_id FROM haku_v1.display_revision_bindings AS binding
            JOIN haku_v1.displays AS display ON display.id = binding.display_id AND display.active_revision_id = binding.revision_id
            WHERE NOT display.archived))
      `, [integrationId, performance.now() < studioUntil, [...shownByEvents()]])
      return new Set(rows.map(row => row.key))
    },
    close() {
      clearTimeout(expiry)
      clearTimeout(settling)
      listeners.clear()
    },
  }
}

export type ResourceUse = ReturnType<typeof createResourceUse>
