import { builtinLight, v1PublicationIssues } from '@haku/contracts'
import type { DraftConfig, V1RuntimeSnapshot, WidgetDefinitionV1, WidgetState } from '@haku/contracts'

export type V1DisplayView = {
  config: {
    displayId: string
    revisionId: string
    config: DraftConfig & { homePageId: string }
    definitions: WidgetDefinitionV1[]
  }
  widgets: WidgetState[]
}

export function v1DisplayView(displayId: string, snapshot: V1RuntimeSnapshot): V1DisplayView {
  const { homePageId, profiles, defaultOrientation, pageOrder, pages } = snapshot.configuration
  if (!homePageId || v1PublicationIssues(snapshot.configuration).length) throw new Error('Invalid published display.')
  const versions = new Map(snapshot.definitions.map(version => [version.definitionId, version]))
  const powerWidgets = new Set<string>()
  const definitions: WidgetDefinitionV1[] = snapshot.definitions.map(version => ({
    ...builtinLight, id: version.definitionId, definitionRevisionId: version.id, footprints: version.package.layouts.flatMap(({ footprint }) => {
      const [cols, rows] = footprint.split('x').map(Number)
      return footprint === 'full' || !cols || !rows ? [] : [{ cols, rows }]
    }),
    root: version.package.key === 'haku.light' ? builtinLight.root : { type: 'text', setting: 'label' },
  }))
  const renderedPages = pages.map(page => ({
    id: page.id, title: page.name, background: page.background, layouts: page.layouts,
    widgets: page.widgets.map(widget => {
      const manifest = versions.get(widget.definitionId)?.package
      if (!manifest) throw new Error('Missing published widget definition.')
      const light = manifest.key === 'haku.light' ? widget.bindings.light ?? null : null
      if (light) powerWidgets.add(widget.id)
      const label = widget.settings.label ?? manifest.settingDefaults.label
      return {
        id: widget.id, definitionId: widget.definitionId,
        settings: { label: typeof label === 'string' && label.trim() ? label.slice(0, 120) : manifest.title },
        bindings: { light },
      }
    }),
  }))
  const widgets: WidgetState[] = []
  for (const state of snapshot.widgets) {
    if (!powerWidgets.has(state.instanceId)) continue
    const input = state.inputs.light
    if (!input || input.availability === 'unavailable' || !('isOn' in input.value)) {
      widgets.push({ instanceId: state.instanceId, powerAllowed: false, light: { availability: 'unavailable', report: null } })
      continue
    }
    widgets.push({
      instanceId: state.instanceId,
      powerAllowed: input.availability === 'ready' && state.availableActions.some(grant => grant.inputKey === 'light' && grant.action === 'setPower'),
      light: { availability: input.availability, report: { isOn: input.value.isOn, receivedAt: input.receivedAt } },
    })
  }
  return {
    config: { displayId, revisionId: snapshot.revisionId, definitions, config: { homePageId, profiles, defaultOrientation, pageOrder, pages: renderedPages } },
    widgets,
  }
}

/** Marks every widget stale (or unavailable without a report) and withdraws control while the display is disconnected. */
export function staleWidgets(widgets: WidgetState[]): WidgetState[] {
  return widgets.map(({ instanceId, light }) => ({
    instanceId, powerAllowed: false,
    light: light.report ? { availability: 'stale', report: light.report } : { availability: 'unavailable', report: null },
  }))
}
