import { v1PublicationIssues } from '@haku/contracts'
import type { V1RuntimeSnapshot } from '@haku/contracts'

/** What the controller tracks for the published revision: its pages, and which instances may send `setPower` now. */
export type V1DisplayView = {
  displayId: string
  revisionId: string
  homePageId: string
  pageIds: string[]
  powerAllowed: Set<string>
}

/** Only the built-in Light switches power for now; other widget packages are read-only. */
export function v1DisplayView(displayId: string, snapshot: V1RuntimeSnapshot): V1DisplayView {
  const { homePageId, pages } = snapshot.configuration
  if (!homePageId || v1PublicationIssues(snapshot.configuration).length) throw new Error('Invalid published display.')
  const keys = new Map(snapshot.definitions.map(version => [version.definitionId, version.package.key]))
  const lights = new Set<string>()
  for (const page of pages) {
    for (const widget of page.widgets) {
      if (!keys.has(widget.definitionId)) throw new Error('Missing published widget definition.')
      if (keys.get(widget.definitionId) === 'haku.light' && widget.bindings.light) lights.add(widget.id)
    }
  }
  const powerAllowed = new Set(snapshot.widgets.filter(state => lights.has(state.instanceId)
    && state.inputs.light?.availability === 'ready' && 'isOn' in state.inputs.light.value
    && state.availableActions.some(grant => grant.inputKey === 'light' && grant.action === 'setPower')).map(state => state.instanceId))
  return { displayId, revisionId: snapshot.revisionId, homePageId, pageIds: pages.map(page => page.id), powerAllowed }
}
