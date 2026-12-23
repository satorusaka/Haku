// Cover pages (doc 29, HAK-326). A published cover page's widget presents an event kind: while the display shows the
// kind's newest occurrence as a cover, the widget's presenting input is bound to that occurrence's resource. Nothing
// is stored for it; the snapshot and command checks ask the display events engine which resource fills it now.
import type { V1Configuration, V1DisplayEvent } from '@haku/contracts'
import { placedGrants, type WidgetManifest } from '@haku/contracts/widgets'
import type { PoolClient } from 'pg'
import { readWidgetRegistry } from '../widgets/format.ts'

/** The resource each cover page's widget presents now, by instance: the newest event of the page's kind. */
export function presentedResources(configuration: V1Configuration, events: readonly V1DisplayEvent[]) {
  const found = new Map<string, { kind: string; resourceId: string }>()
  for (const page of configuration.pages) {
    if (!page.cover || !page.fullPage) continue
    const event = events.find(item => item.kind === page.cover && item.pageId === page.id)
    if (event) found.set(page.fullPage.instanceId, { kind: page.cover, resourceId: event.resourceId })
  }
  return found
}

/** The input a cover widget fills from its event's resource, if the manifest presents the kind. */
export function presentingInput(manifest: unknown, kind: string): string | undefined {
  const presents = (manifest as { formatVersion?: number; presents?: Array<{ event: string; input: string }> }).presents
  return presents?.find(item => item.event === kind)?.input
}

/** The actions a cover's presenting input may send: what its page layout sends to that input. */
export async function coverGrants(db: PoolClient, manifest: unknown, input: string) {
  const grants = placedGrants(manifest as WidgetManifest, ['page'], await readWidgetRegistry(db))
  return grants[input] ?? []
}
