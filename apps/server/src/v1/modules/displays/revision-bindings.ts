import { v1BoundResourceIds, v1GroupMemberCapabilities, v1SnapshotMaxBytes, v2GroupMembersSchema, v2SettingValueIssue, v2StandardCapabilities, v2WorstCaseValue } from '@haku/contracts'
import type { FieldIssue, V1Configuration, V1RuntimeInputState, V1RuntimeWidgetState } from '@haku/contracts'
import type { PoolClient } from 'pg'
import { V1Problem } from '../../problem.ts'
import type { WidgetVersion } from '../widgets/catalog.ts'
import { readCapabilityRegistry } from '../extensions/capabilities.ts'
import { declaredActions } from './control-contract.ts'

type WidgetReference = { instance_id: string; definition_id: string; version_id: string }
type ResourceBinding = { instance_id: string; input_key: string; position: number; resource_id: string; capability: string; actions: string[] }
type RevisionBindings = { widgets: WidgetReference[]; resources: ResourceBinding[] }
const sampleId = '00000000-0000-4000-8000-000000000000'
const sampleTime = '2026-01-01T00:00:00.000Z'

export async function prepareRevisionBindings(
  db: PoolClient, displayId: string, configuration: V1Configuration, versions: WidgetVersion[],
): Promise<RevisionBindings> {
  const resourceIds = new Set<string>()
  for (const page of configuration.pages) {
    for (const widget of page.widgets) {
      for (const binding of Object.values(widget.bindings)) for (const id of v1BoundResourceIds(binding)) resourceIds.add(id)
    }
  }
  const resources = new Map<string, { capabilities: string[]; extensionId: string | null }>()
  if (resourceIds.size) {
    const selectedResources = [...resourceIds]
    // Hold the provider rows that serialize catalog writes and resource enablement, then read the committed catalog.
    await db.query(`
      SELECT integration.id FROM haku_v1.integrations AS integration
      WHERE EXISTS (
        SELECT 1 FROM haku_v1.resources AS resource
        WHERE resource.id = ANY($1::uuid[]) AND resource.integration_id = integration.id
      ) ORDER BY integration.id FOR SHARE OF integration
    `, [selectedResources])
    // A disabled resource cannot be newly bound. One the display's active revision already binds may stay,
    // and shows as unavailable until it is enabled again.
    const { rows } = await db.query<{ id: string; capabilities: string[]; extensionId: string | null }>(`
      SELECT resource.id, resource.capabilities, integration.extension_id AS "extensionId" FROM haku_v1.resources AS resource
      JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id AND integration.retired_at IS NULL
      WHERE resource.id = ANY($2::uuid[]) AND resource.retired_at IS NULL AND (
        resource.enablement_id IS NOT NULL OR EXISTS (
          SELECT 1 FROM haku_v1.displays AS display
          JOIN haku_v1.display_revision_bindings AS binding
            ON binding.display_id = display.id AND binding.revision_id = display.active_revision_id
          WHERE display.id = $1 AND binding.resource_id = resource.id
        )
      )
    `, [displayId, selectedResources])
    for (const { id, ...resource } of rows) resources.set(id, resource)
  }

  const capabilities = await readCapabilityRegistry(db)
  // Only a connection linked to the extension that defines a capability can supply resources for it.
  const owners = new Map((await db.query<{ name: string; extensionId: string }>(
    'SELECT name, extension_id AS "extensionId" FROM haku_v1.extension_capabilities',
  )).rows.map(row => [row.name, row.extensionId]))
  const definitions = new Map(versions.map(version => [version.definitionId, version]))
  const widgets: WidgetReference[] = []
  const bindings: ResourceBinding[] = []
  const projectedStates: V1RuntimeWidgetState[] = []
  // Snapshots carry a group's members once per resource (v1-group-members.ts), so they are sized once per resource too.
  const groups = new Set<string>()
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
      const availableActions: V1RuntimeWidgetState['availableActions'] = []
      for (const placement of positions.get(widget.id) ?? []) {
        if (!manifest.layouts.some(layout => layout.footprint === `${placement.cols}x${placement.rows}`)) {
          issue(placement.path, 'UNSUPPORTED_FOOTPRINT', 'Choose a footprint supported by this widget.')
        }
      }
      for (const [key, value] of Object.entries(widget.settings)) {
        const declaration = Object.hasOwn(manifest.settings, key) ? manifest.settings[key] : undefined
        if (!declaration || v2SettingValueIssue(declaration, value) !== null) {
          issue(path + '/settings/' + key, 'INVALID_WIDGET_SETTING', 'Use a declared setting with a compatible value.')
        }
      }
      for (const key of Object.keys(widget.bindings)) {
        if (!Object.hasOwn(manifest.inputs, key)) issue(path + '/bindings/' + key, 'UNKNOWN_WIDGET_INPUT', 'Choose an input declared by this widget.')
      }
      for (const [key, { capability, multiple }] of Object.entries(manifest.inputs)) {
        // Size the snapshot with the largest report the capability's schema allows. A multi-resource input is combined
        // into one report of the same capability, so it is sized once however many resources it has.
        const contract = Object.hasOwn(capabilities, capability) ? capabilities[capability] : undefined
        if (!contract) issue(path + '/definitionId', 'UNKNOWN_CAPABILITY', `Install the extension that defines ${capability}.`.slice(0, 512))
        const bound = widget.bindings[key]
        const ids = v1BoundResourceIds(bound)
        const single = typeof bound === 'string' ? bound : null
        const grouped = v1GroupMemberCapabilities.has(capability)
        if (grouped && single) groups.add(single)
        let worst = contract ? v2WorstCaseValue(contract.report) as Record<string, unknown> : null
        if (worst && grouped && single) {
          worst = { ...worst }
          delete worst.members
        }
        inputs.push([key, worst
          ? { availability: 'stale', receivedAt: sampleTime, value: worst as Extract<V1RuntimeInputState, { availability: 'stale' }>['value'] }
          : { availability: 'unavailable', receivedAt: sampleTime, value: null }])
        const bindingPath = path + '/bindings/' + key
        if (Array.isArray(bound) && !multiple) {
          issue(bindingPath, 'TOO_MANY_RESOURCES', 'This input takes one resource.')
          continue
        }
        if (multiple && ids.length > multiple.max) {
          issue(bindingPath, 'TOO_MANY_RESOURCES', `This input takes up to ${multiple.max} resources.`)
          continue
        }
        if (!ids.length) issue(bindingPath, 'RESOURCE_UNAVAILABLE', 'Choose an active, enabled resource.')
        for (const [position, id] of ids.entries()) {
          const available = resources.get(id)
          const at = Array.isArray(bound) ? `${bindingPath}/${position}` : bindingPath
          if (!available) {
            issue(at, 'RESOURCE_UNAVAILABLE', 'Choose an active, enabled resource.')
          } else if (!available.capabilities.includes(capability)) {
            issue(at, 'INCOMPATIBLE_RESOURCE', 'Choose a resource with the capability required by this input.')
          } else if (!Object.hasOwn(v2StandardCapabilities, capability) && owners.get(capability) !== available.extensionId) {
            issue(at, 'INCOMPATIBLE_RESOURCE', 'Choose a resource from a connection linked to the extension that defines this capability.')
          } else {
            // Controls act on one resource, so a combined input has none (the package validator refuses them).
            const actions = multiple ? [] : declaredActions(manifest, key, capabilities)
            bindings.push({ instance_id: widget.id, input_key: key, position, resource_id: id, capability, actions })
            for (const action of actions) availableActions.push({ inputKey: key, action })
          }
        }
      }
      if (availableActions.length > 16) issue(path, 'TOO_MANY_CONTROLS', 'A widget can expose up to 16 controls.')
      projectedStates.push({ instanceId: widget.id, inputs: Object.fromEntries(inputs), availableActions })
    }
  }
  if (issues.length) throw new V1Problem(422, 'INVALID_PUBLICATION', 'Unprocessable Content', undefined, { issues })
  const snapshot = {
    revisionId: sampleId, projectionVersion: Number.MAX_SAFE_INTEGER, configuration,
    definitions: versions, widgets: projectedStates,
    members: Object.fromEntries([...groups].map(id => [id, v2WorstCaseValue(v2GroupMembersSchema)])),
    capabilities: [...new Set(versions.flatMap(version => Object.values(version.package.inputs).map(input => input.capability)))]
      .filter(name => !Object.hasOwn(v2StandardCapabilities, name) && Object.hasOwn(capabilities, name))
      .map(name => ({ name, ...capabilities[name] })),
    navigation: {
      revisionId: sampleId, navigationId: sampleId, pageId: '\u0800'.repeat(128),
      returnPageId: '\u0800'.repeat(128), expiresAt: sampleTime,
    },
  }
  if (Buffer.byteLength(JSON.stringify(snapshot)) > v1SnapshotMaxBytes) {
    throw new V1Problem(422, 'PUBLICATION_TOO_LARGE', 'Unprocessable Content')
  }
  return { widgets, resources: bindings }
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
      INSERT INTO haku_v1.display_revision_bindings (display_id, revision_id, instance_id, input_key, position, resource_id, capability, actions)
      SELECT $1, $2, item.instance_id, item.input_key, item.position, item.resource_id, item.capability, item.actions
      FROM jsonb_to_recordset($3::jsonb) AS item(instance_id uuid, input_key text, position smallint, resource_id uuid, capability text, actions text[])
    `, [displayId, revisionId, JSON.stringify(bindings.resources)])
  }
}
