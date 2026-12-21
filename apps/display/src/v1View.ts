import { v1PublicationIssues } from '@haku/contracts'
import type { V1Binding, V1RuntimeSnapshot as V1RuntimeSnapshot } from '@haku/contracts'

/** What the controller tracks for the published revision: its pages, and which actions each instance may send now. */
export type V1DisplayView = {
  displayId: string
  revisionId: string
  homePageId: string
  pageIds: string[]
  /** Instance ID to the `inputKey/action` pairs the server allows now, for inputs with a fresh report. */
  allowedActions: Map<string, Set<string>>
}

/** A granted action; a list input's entry names its resource (HAK-482). */
export const actionKey = (inputKey: string, action: string, resourceId?: string) => `${inputKey}/${action}` + (resourceId ? '@' + resourceId : '')
/** The server grants actions per published binding (ADR-025); the display only sends those on a fresh report. */
export function v1DisplayView(displayId: string, snapshot: V1RuntimeSnapshot): V1DisplayView {
  const { homePageId, pages } = snapshot.configuration
  if (!homePageId || v1PublicationIssues(snapshot.configuration).length) throw new Error('Invalid published display.')
  const definitions = new Set(snapshot.definitions.map(version => version.definitionId))
  const placed = new Map<string, Record<string, V1Binding>>()
  for (const page of pages) {
    for (const widget of page.widgets) {
      if (!definitions.has(widget.definitionId)) throw new Error('Missing published widget definition.')
      placed.set(widget.id, widget.bindings)
    }
  }
  const allowedActions = new Map<string, Set<string>>()
  for (const state of snapshot.widgets) {
    const bindings = placed.get(state.instanceId)
    const actions = new Set(state.availableActions
      .filter(grant => bindings?.[grant.inputKey] && state.inputs[grant.inputKey]?.availability === 'ready')
      .map(grant => actionKey(grant.inputKey, grant.action, grant.resourceId)))
    if (actions.size) allowedActions.set(state.instanceId, actions)
  }
  return { displayId, revisionId: snapshot.revisionId, homePageId, pageIds: pages.map(page => page.id), allowedActions }
}
