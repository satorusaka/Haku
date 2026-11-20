import { v1SnapshotMaxBytes } from '@haku/contracts'
import type { FieldIssue, V1Configuration, V1RuntimeInputState, V1RuntimeWidgetState } from '@haku/contracts'
import type { PoolClient } from 'pg'
import { V1Problem } from '../../problem.ts'
import type { WidgetVersion } from '../widgets/catalog.ts'
import { declaresPowerControl, powerControl } from './control-contract.ts'
import type { ControlReference } from './control-contract.ts'

type WidgetReference = { instance_id: string; definition_id: string; version_id: string }
type ResourceBinding = { instance_id: string; input_key: string; resource_id: string }
type RevisionBindings = { widgets: WidgetReference[]; resources: ResourceBinding[]; controls: ControlReference[] }
const sampleId = '00000000-0000-4000-8000-000000000000'
const sampleTime = '2026-01-01T00:00:00.000Z'
const maximumUnit = '\u0800'.repeat(32)

export async function prepareRevisionBindings(
  db: PoolClient, spaceId: string, configuration: V1Configuration, versions: WidgetVersion[],
): Promise<RevisionBindings> {
  const resourceIds = new Set<string>()
  for (const page of configuration.pages) {
    for (const widget of page.widgets) {
      for (const id of Object.values(widget.bindings)) if (id) resourceIds.add(id)
    }
  }
  const resources = new Map<string, string[]>()
  if (resourceIds.size) {
    const selectedResources = [...resourceIds]
    // Hold the provider rows that serialize catalog writes, then read the committed catalog.
    await db.query(`
      SELECT integration.id FROM haku_v1.integrations AS integration
      WHERE EXISTS (
        SELECT 1 FROM haku_v1.resource_shares AS share JOIN haku_v1.resources AS resource ON resource.id = share.resource_id
        WHERE share.space_id = $1 AND resource.id = ANY($2::uuid[]) AND resource.integration_id = integration.id
      ) ORDER BY integration.id FOR SHARE OF integration
    `, [spaceId, selectedResources])
    const { rows } = await db.query<{ id: string; capabilities: string[] }>(`
      SELECT resource.id, resource.capabilities FROM haku_v1.resource_shares AS share
      JOIN haku_v1.resources AS resource ON resource.id = share.resource_id
      WHERE share.space_id = $1 AND resource.id = ANY($2::uuid[]) AND resource.retired_at IS NULL
    `, [spaceId, selectedResources])
    for (const resource of rows) resources.set(resource.id, resource.capabilities)
  }

  const definitions = new Map(versions.map(version => [version.definitionId, version]))
  const widgets: WidgetReference[] = []
  const bindings: ResourceBinding[] = []
  const controls: ControlReference[] = []
  const projectedStates: V1RuntimeWidgetState[] = []
  const issues: FieldIssue[] = []
  function issue(path: string, code: string, message: string) {
    if (issues.length < 100) issues.push({ path, code, message })
  }
  for (const [pageIndex, page] of configuration.pages.entries()) {
    const positions = new Map<string, Array<{ path: string; cols: number; rows: number }>>()
    for (const [direction, layout] of Object.entries(page.layouts)) {
      for (const [index, placement] of layout.placements.entries()) {
        const found = positions.get(placement.instanceId) ?? []
        const path = `/configuration/pages/${pageIndex}/layouts/${direction}/placements/${index}`
        found.push({ path, cols: placement.cols, rows: placement.rows })
        positions.set(placement.instanceId, found)
      }
    }
    for (const [index, widget] of page.widgets.entries()) {
      const path = `/configuration/pages/${pageIndex}/widgets/${index}`
      const version = definitions.get(widget.definitionId)
      if (!version) {
        issue(path + '/definitionId', 'WIDGET_UNAVAILABLE', 'Choose an active widget definition.')
        continue
      }
      const manifest = version.package
      widgets.push({ instance_id: widget.id, definition_id: widget.definitionId, version_id: version.id })
      const inputs: Array<[string, V1RuntimeInputState]> = []
      const grantedActions: V1RuntimeWidgetState['grantedActions'] = []
      for (const placement of positions.get(widget.id) ?? []) {
        if (!manifest.footprints.some(size => size.cols === placement.cols && size.rows === placement.rows)) {
          issue(placement.path, 'UNSUPPORTED_FOOTPRINT', 'Choose a footprint supported by this widget.')
        }
      }
      for (const [key, value] of Object.entries(widget.settings)) {
        const defaultValue = manifest.settingDefaults[key]
        if (!Object.hasOwn(manifest.settingDefaults, key) || (defaultValue !== null && typeof defaultValue !== typeof value)) {
          issue(path + '/settings/' + key, 'INVALID_WIDGET_SETTING', 'Use a declared setting with a compatible value.')
        }
      }
      for (const key of Object.keys(widget.bindings)) {
        if (!Object.hasOwn(manifest.inputs, key)) issue(path + '/bindings/' + key, 'UNKNOWN_WIDGET_INPUT', 'Choose an input declared by this widget.')
      }
      for (const [key, capability] of Object.entries(manifest.inputs)) {
        inputs.push([key, {
          availability: 'stale', receivedAt: sampleTime,
          value: capability === powerControl.capability ? { isOn: false } : { value: -Number.MAX_VALUE, unit: maximumUnit },
        }])
        const id = widget.bindings[key]
        const available = id ? resources.get(id) : undefined
        const bindingPath = path + '/bindings/' + key
        if (!id || !available) {
          issue(bindingPath, 'RESOURCE_NOT_SHARED', 'Choose an active resource shared to this Space.')
        } else if (!available.includes(capability)) {
          issue(bindingPath, 'INCOMPATIBLE_RESOURCE', 'Choose a resource with the capability required by this input.')
        } else {
          const binding = { instance_id: widget.id, input_key: key, resource_id: id }
          bindings.push(binding)
          if (declaresPowerControl(manifest, key)) {
            controls.push({ ...binding, capability, action: powerControl.action, action_contract: powerControl.contract })
            grantedActions.push({ inputKey: key, action: powerControl.action })
          }
        }
      }
      if (grantedActions.length > 16) issue(path, 'TOO_MANY_CONTROLS', 'A widget can expose up to 16 controls.')
      projectedStates.push({ instanceId: widget.id, inputs: Object.fromEntries(inputs), grantedActions })
    }
  }
  if (issues.length) throw new V1Problem(422, 'INVALID_PUBLICATION', 'Unprocessable Content', undefined, { issues })
  const snapshot = {
    revisionId: sampleId, projectionVersion: Number.MAX_SAFE_INTEGER, configuration,
    definitions: versions, widgets: projectedStates,
    navigation: {
      revisionId: sampleId, navigationId: sampleId, pageId: '\u0800'.repeat(128),
      returnPageId: '\u0800'.repeat(128), expiresAt: sampleTime,
    },
  }
  if (Buffer.byteLength(JSON.stringify(snapshot)) > v1SnapshotMaxBytes) {
    throw new V1Problem(422, 'PUBLICATION_TOO_LARGE', 'Unprocessable Content')
  }
  return { widgets, resources: bindings, controls }
}

export async function writeRevisionBindings(db: PoolClient, displayId: string, revisionId: string, bindings: RevisionBindings) {
  if (bindings.widgets.length) {
    await db.query(`
      INSERT INTO haku_v1.display_revision_widgets (display_id, revision_id, instance_id, definition_id, version_id)
      SELECT $1, $2, item.instance_id, item.definition_id, item.version_id
      FROM jsonb_to_recordset($3::jsonb) AS item(instance_id uuid, definition_id uuid, version_id uuid)
    `, [displayId, revisionId, JSON.stringify(bindings.widgets)])
  }
  if (bindings.resources.length) {
    await db.query(`
      INSERT INTO haku_v1.display_revision_bindings (display_id, revision_id, instance_id, input_key, resource_id)
      SELECT $1, $2, item.instance_id, item.input_key, item.resource_id
      FROM jsonb_to_recordset($3::jsonb) AS item(instance_id uuid, input_key text, resource_id uuid)
    `, [displayId, revisionId, JSON.stringify(bindings.resources)])
  }
}
