import { v1PublicationIssues, v2CapabilityRegistry, v2StandardCapabilities } from '@haku/contracts'
import type { V1Binding, V1RuntimeSnapshot, V2CapabilityRegistry } from '@haku/contracts'

/** What the controller tracks for the published revision: its pages, and which actions each instance may send now. */
export type V1DisplayView = {
  displayId: string
  revisionId: string
  homePageId: string
  pageIds: string[]
  /** Instance ID to the `inputKey/action` pairs the server allows now, for inputs with a fresh report. */
  allowedActions: Map<string, Set<string>>
}

/** The capabilities the widgets render with: the standard ones and the extension ones the snapshot carries (ADR-031). */
export function snapshotCapabilities(snapshot: V1RuntimeSnapshot | null | undefined): V2CapabilityRegistry {
  const extensions = snapshot?.capabilities ?? []
  return extensions.length ? { ...v2CapabilityRegistry(extensions), ...v2StandardCapabilities } : v2StandardCapabilities
}

export const actionKey = (inputKey: string, action: string) => `${inputKey}/${action}`
/**
 * The lane a command travels in: its input and action, and for a group's setMemberPower the member too, so switching
 * one member never replaces another's command. Feedback is kept per lane.
 */
export const laneKey = (intent: { inputKey: string; action: string; args: Record<string, unknown> }) =>
  actionKey(intent.inputKey, intent.action) + (typeof intent.args.member === 'string' ? `#${intent.args.member}` : '')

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
      .map(grant => actionKey(grant.inputKey, grant.action)))
    if (actions.size) allowedActions.set(state.instanceId, actions)
  }
  return { displayId, revisionId: snapshot.revisionId, homePageId, pageIds: pages.map(page => page.id), allowedActions }
}
