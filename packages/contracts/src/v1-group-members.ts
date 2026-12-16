import { v2GroupMembersSchema, v2StandardCapabilities } from './v2-capabilities.ts'
import type { V1Configuration } from './v1-publication.ts'
import type { V1RuntimeSnapshot } from './v1-runtime.ts'

/**
 * A group's members are the same on every report of that group, and several widgets often show one group. Snapshots
 * and state frames therefore carry each group's members once, keyed by resource ID, and leave them out of the widget
 * inputs. Displays put them back into the inputs before anything reads them, so widget packages see the reports
 * unchanged.
 */

/** The standard capabilities whose reports carry a group's members. */
export const v1GroupMemberCapabilities: ReadonlySet<string> = new Set(Object.entries(v2StandardCapabilities)
  .filter(([, contract]) => contract.report.type === 'object' && contract.report.properties.members === v2GroupMembersSchema)
  .map(([name]) => name))

type AnyInputState = { availability: string; value: Record<string, unknown> | null; receivedAt: string | null }
type Definitions = readonly { definitionId: string; package: { inputs: Record<string, { capability: string }> } }[]
export type V1GroupMembers = Record<string, NonNullable<V1RuntimeSnapshot['members']>[string]>

function bindingsOf(configuration: V1Configuration) {
  return new Map(configuration.pages.flatMap(page => page.widgets.map(widget => [widget.id, widget] as const)))
}

function capabilitiesOf(configuration: V1Configuration, definitions: Definitions) {
  const packages = new Map(definitions.map(version => [version.definitionId, version.package]))
  const byInstance = new Map<string, Record<string, string>>()
  for (const page of configuration.pages) {
    for (const widget of page.widgets) {
      const inputs = packages.get(widget.definitionId)?.inputs ?? {}
      byInstance.set(widget.id, Object.fromEntries(Object.entries(inputs).map(([key, input]) => [key, input.capability])))
    }
  }
  return byInstance
}

/**
 * Moves group members out of the widget inputs into one entry per resource. A resource whose inputs report different
 * members keeps the later ones inline, so nothing is lost.
 */
export function hoistGroupMembers<W extends { instanceId: string; inputs: Record<string, AnyInputState> }>(configuration: V1Configuration, definitions: Definitions, widgets: readonly W[]) {
  const instances = bindingsOf(configuration)
  const capabilities = capabilitiesOf(configuration, definitions)
  const members: V1GroupMembers = {}
  const text = new Map<string, string>()
  const hoisted = widgets.map(widget => {
    const bindings = instances.get(widget.instanceId)?.bindings ?? {}
    const inputs = Object.fromEntries(Object.entries(widget.inputs).map(([key, state]): [string, AnyInputState] => {
      const bound = bindings[key]
      // A multi-resource input combines its reports; groups only come one per input.
      const resourceId = typeof bound === 'string' ? bound : null
      const capability = capabilities.get(widget.instanceId)?.[key]
      // No value yet: unavailable, or (format 3) still loading.
      if (!state.value || !resourceId || !capability || !v1GroupMemberCapabilities.has(capability)) return [key, state]
      const value = state.value.members
      if (value === undefined || value === null) return [key, state]
      const serialized = JSON.stringify(value)
      const known = text.get(resourceId)
      if (known === undefined) {
        text.set(resourceId, serialized)
        members[resourceId] = value as V1GroupMembers[string]
      } else if (known !== serialized) {
        return [key, state]
      }
      const { members: _, ...rest } = state.value
      return [key, { ...state, value: rest }]
    }))
    return { ...widget, inputs } as W
  })
  return { widgets: hoisted, members }
}

/** Puts each group's members back into the inputs bound to it, and drops the shared entries. */
/** Format 2 and format 3 snapshots alike: a format 3 input may also be loading, with no value yet. */
type MembersSnapshot = Pick<V1RuntimeSnapshot, 'configuration' | 'members'> & {
  definitions: Definitions
  widgets: readonly { instanceId: string; inputs: Record<string, AnyInputState> }[]
}
export function withGroupMembers<T extends MembersSnapshot>(snapshot: T): T {
  const { members, ...rest } = snapshot
  if (!members) return Object.hasOwn(snapshot, 'members') ? rest as T : snapshot
  const instances = bindingsOf(snapshot.configuration)
  const capabilities = capabilitiesOf(snapshot.configuration, snapshot.definitions)
  const widgets = snapshot.widgets.map(widget => {
    const bindings = instances.get(widget.instanceId)?.bindings ?? {}
    const inputs = Object.fromEntries(Object.entries(widget.inputs).map(([key, state]): [string, AnyInputState] => {
      const bound = bindings[key]
      // A multi-resource input combines its reports; groups only come one per input.
      const resourceId = typeof bound === 'string' ? bound : null
      const capability = capabilities.get(widget.instanceId)?.[key]
      if (!state.value || !resourceId || !capability || !v1GroupMemberCapabilities.has(capability)) return [key, state]
      if (!Object.hasOwn(members, resourceId) || Object.hasOwn(state.value, 'members')) return [key, state]
      return [key, { ...state, value: { ...state.value, members: members[resourceId]! } }]
    }))
    return { ...widget, inputs }
  })
  return { ...rest, widgets } as unknown as T
}
