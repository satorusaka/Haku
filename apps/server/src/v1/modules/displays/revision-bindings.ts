import type { V2WidgetPackage } from '@haku/contracts'
import { firstWeekday, v1BoundResourceIds, v1GroupMemberCapabilities, v1SnapshotMaxBytes, v2GroupMembersSchema, v2SettingValueIssue, v2StandardCapabilities, v2WorstCaseValue } from '@haku/contracts'
import type { FieldIssue, Orientation, V1Configuration, V1RuntimeInputState, V1RuntimeWidgetState } from '@haku/contracts'
import { isWidget, placedGrants, v3EventKinds, standardRegistry, validateSettings, type V3ComplicationManifest, type V3Manifest } from '@haku/contracts/v3'
import type { PoolClient } from 'pg'
import { V1Problem } from '../../problem.ts'
import { isV3Version } from '../widgets/catalog.ts'
import type { WidgetPackage, WidgetVersion } from '../widgets/catalog.ts'
import { readCapabilityRegistry } from '../extensions/capabilities.ts'
import { readV3Registry, v2Publishing } from '../widgets/format.ts'
import type { WidgetPublishing } from '../widgets/format.ts'
import type { V3MeasureRequest, V3Profile } from '../widgets/v3-measurement.ts'
import { declaredActions } from './control-contract.ts'
import { readHousehold, readSettingsRow } from './settings.ts'
import { convertReport, readHouseholdUnits } from '../runtime/units.ts'
import { presentingInput } from '../runtime/covers.ts'

type WidgetReference = { instance_id: string; definition_id: string; version_id: string; evidence?: Record<string, unknown> }
type ResourceBinding = { instance_id: string; input_key: string; position: number; resource_id: string; capability: string; actions: string[] }
type RevisionBindings = { widgets: WidgetReference[]; resources: ResourceBinding[] }
const sampleId = '00000000-0000-4000-8000-000000000000'
const sampleTime = '2026-01-01T00:00:00.000Z'

export async function prepareRevisionBindings(
  db: PoolClient, displayId: string, configuration: V1Configuration, versions: WidgetVersion<WidgetPackage>[],
  publishing: WidgetPublishing = v2Publishing,
): Promise<RevisionBindings> {
  const v3 = publishing.format === 3
  const resourceIds = new Set<string>()
  for (const page of configuration.pages) {
    for (const widget of page.widgets) {
      for (const binding of Object.values(widget.bindings)) for (const id of v1BoundResourceIds(binding)) resourceIds.add(id)
      for (const item of Object.values(widget.complications ?? {})) for (const binding of Object.values(item.bindings)) for (const id of v1BoundResourceIds(binding)) resourceIds.add(id)
    }
  }
  const resources = new Map<string, { label: string; capabilities: string[]; extensionId: string | null }>()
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
    const { rows } = await db.query<{ id: string; label: string; capabilities: string[]; extensionId: string | null }>(`
      SELECT resource.id, resource.label, resource.capabilities, integration.extension_id AS "extensionId" FROM haku_v1.resources AS resource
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

  // A format 3 server binds against the v3 standard capabilities (history, calendar ranges) and extension capabilities.
  const capabilities = v3 ? await readV3Registry(db) : await readCapabilityRegistry(db)
  const standard: Record<string, unknown> = v3 ? standardRegistry : v2StandardCapabilities
  const measurements: V3MeasureRequest[] = []
  // Reports reach the display in the household's Units (ADR-040), so they are measured that way too.
  const units = v3 ? await readHouseholdUnits(db) : undefined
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
  // A cover's countdown names the page it returns to: measure it with the longest.
  const returnName = configuration.pages.filter(page => !page.cover).map(page => page.name).sort((a, b) => b.length - a.length)[0] ?? 'Home'
  for (const [pageIndex, page] of configuration.pages.entries()) {
    const positions = new Map<string, Array<{ path: string; cols: number; rows: number; orientation: Orientation }>>()
    for (const [direction, layout] of Object.entries(page.layouts)) {
      for (const [index, placement] of layout.placements.entries()) {
        const found = positions.get(placement.instanceId) ?? []
        const path = `/configuration/pages/${pageIndex}/layouts/${direction}/placements/${index}`
        found.push({ path, cols: placement.cols, rows: placement.rows, orientation: direction as Orientation })
        positions.set(placement.instanceId, found)
      }
    }
    // A Full Page page's widget fills the screen in each orientation the display has (doc 29), with its page layout.
    if (page.fullPage) {
      for (const direction of ['landscape', 'portrait'] as const) {
        if (!configuration.profiles[direction]) continue
        const found = positions.get(page.fullPage.instanceId) ?? []
        found.push({ path: `/configuration/pages/${pageIndex}/fullPage`, cols: 0, rows: 0, orientation: direction })
        positions.set(page.fullPage.instanceId, found)
      }
    }
    for (const [index, widget] of page.widgets.entries()) {
      const path = `/configuration/pages/${pageIndex}/widgets/${index}`
      const version = definitions.get(widget.definitionId)
      if (!version) {
        issue(path + '/definitionId', 'WIDGET_UNAVAILABLE', 'Choose an active widget definition.')
        continue
      }
      // A server publishes its own widget format only; the other format's clients can't render it.
      if (isV3Version(version) !== v3) {
        issue(path + '/definitionId', 'WIDGET_FORMAT_UNSUPPORTED', `Choose a widget built for widget format ${publishing.format}.`)
        continue
      }
      const manifest = version.package
      if (manifest.formatVersion === 3 && !isWidget(manifest)) {
        issue(path + '/definitionId', 'NOT_A_WIDGET', 'Place a widget. Complications are chosen for a Full Page widget’s slots.')
        continue
      }
      // A cover page's widget presents the page's event kind; the event's resource fills that input on the display.
      const cover = page.cover && page.fullPage?.instanceId === widget.id ? page.cover : undefined
      const presenting = cover ? presentingInput(manifest, cover) : undefined
      if (cover && !presenting) {
        issue(path + '/definitionId', 'NOT_A_COVER', `Choose a cover widget that presents ${v3EventKinds[cover].title}.`)
        continue
      }
      widgets.push({ instance_id: widget.id, definition_id: widget.definitionId, version_id: version.id })
      const inputs: Array<[string, V1RuntimeInputState]> = []
      const availableActions: V1RuntimeWidgetState['availableActions'] = []
      const placed = positions.get(widget.id) ?? []
      const footprintOf = (placement: { cols: number; rows: number }) => placement.cols ? `${placement.cols}x${placement.rows}` : 'page'
      for (const placement of placed) {
        if (!manifest.layouts.some(layout => layout.footprint === footprintOf(placement))) {
          issue(placement.path, 'UNSUPPORTED_FOOTPRINT', placement.cols ? 'Choose a footprint supported by this widget.' : 'Choose a Full Page widget for this page.')
        }
      }
      if (manifest.formatVersion === 3) {
        for (const diagnostic of validateSettings(manifest, widget.settings)) {
          issue(path + '/settings' + diagnostic.path.replace(/^\/settings/, ''), 'INVALID_WIDGET_SETTING', 'Use a declared setting with a compatible value.')
        }
      } else {
        for (const [key, value] of Object.entries(widget.settings)) {
          const declaration = Object.hasOwn(manifest.settings, key) ? manifest.settings[key] : undefined
          if (!declaration || v2SettingValueIssue(declaration, value) !== null) {
            issue(path + '/settings/' + key, 'INVALID_WIDGET_SETTING', 'Use a declared setting with a compatible value.')
          }
        }
      }
      for (const key of Object.keys(widget.bindings)) {
        if (!Object.hasOwn(manifest.inputs, key)) issue(path + '/bindings/' + key, 'UNKNOWN_WIDGET_INPUT', 'Choose an input declared by this widget.')
      }
      // v3 grants are the actions the placed footprints send (ADR-042, V5); a footprint that isn't placed grants nothing.
      const grants = manifest.formatVersion === 3
        ? placedGrants(manifest, placed.map(footprintOf), capabilities) : undefined
      const measured: V3MeasureRequest['resources'] = {}
      for (const [key, input] of Object.entries(manifest.inputs)) {
        const { capability } = input
        const multiple = 'multiple' in input ? input.multiple : undefined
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
        if (key === presenting) {
          if (ids.length) issue(bindingPath, 'PRESENTED_INPUT', 'The event fills this input. Leave it unbound.')
          // Measured with the largest report, as the event's resource could send it, and the page's controls.
          else if (worst) measured[key] = {
            id: sampleId, label: 'X'.repeat(120), capability, actions: grants?.[key] ?? [], complete: true, availability: 'ready',
            report: units ? convertReport(capability, worst, units) as Record<string, unknown> : worst,
          }
          continue
        }
        if (Array.isArray(bound) && !multiple) {
          issue(bindingPath, 'TOO_MANY_RESOURCES', 'This input takes one resource.')
          continue
        }
        if (multiple && ids.length > multiple.max) {
          issue(bindingPath, 'TOO_MANY_RESOURCES', `This input takes up to ${multiple.max} resources.`)
          continue
        }
        // A v3 input the author marked optional may stay unbound.
        if (!ids.length && !('optional' in input && input.optional)) issue(bindingPath, 'RESOURCE_UNAVAILABLE', 'Choose an active, enabled resource.')
        for (const [position, id] of ids.entries()) {
          const available = resources.get(id)
          const at = Array.isArray(bound) ? `${bindingPath}/${position}` : bindingPath
          if (!available) {
            issue(at, 'RESOURCE_UNAVAILABLE', 'Choose an active, enabled resource.')
          } else if (!available.capabilities.includes(capability)) {
            issue(at, 'INCOMPATIBLE_RESOURCE', 'Choose a resource with the capability required by this input.')
          } else if (!Object.hasOwn(standard, capability) && owners.get(capability) !== available.extensionId) {
            issue(at, 'INCOMPATIBLE_RESOURCE', 'Choose a resource from a connection linked to the extension that defines this capability.')
          } else {
            // Controls act on one resource, so a combined input has none (the package validator refuses them).
            const actions = multiple ? [] : grants ? grants[key] ?? [] : declaredActions(manifest as V2WidgetPackage, key, capabilities)
            bindings.push({ instance_id: widget.id, input_key: key, position, resource_id: id, capability, actions })
            for (const action of actions) availableActions.push({ inputKey: key, action })
            const state = publishing.format === 3 ? publishing.read?.(id, capability) : undefined
            measured[key] = {
              id, label: available.label, capability, actions, complete: true,
              availability: state?.availability ?? 'unavailable',
              report: state?.value && units ? convertReport(capability, state.value, units) as Record<string, unknown> : null,
            }
          }
        }
      }
      if (availableActions.length > 16) issue(path, 'TOO_MANY_CONTROLS', 'A widget can expose up to 16 controls.')
      projectedStates.push({ instanceId: widget.id, inputs: Object.fromEntries(inputs), availableActions })
      // Doc 29: each slot's complication binds and is granted on its own; the face is measured with its worst-case text.
      const slotted: Record<string, V3ComplicationManifest> = {}
      if (manifest.formatVersion === 3) {
        const slots = manifest.slots ?? {}
        const chosen = widget.complications ?? {}
        for (const [slot, item] of Object.entries(chosen)) {
          const at = `${path}/complications/${slot}`
          const declared = Object.hasOwn(slots, slot) ? slots[slot] : undefined
          const found = definitions.get(item.definitionId)
          const stored = found?.package as { formatVersion?: number; kind?: string } | undefined
          const complication = stored?.formatVersion === 3 && stored.kind === 'complication' ? stored as unknown as V3ComplicationManifest : undefined
          if (!declared) { issue(at, 'SLOT_UNKNOWN', 'Choose complications only for declared slots.'); continue }
          if (!found || !complication) { issue(at + '/definitionId', 'NOT_A_COMPLICATION', 'Choose an active complication for this slot.'); continue }
          if (!(declared.accepts as readonly string[]).includes(complication.shape)) { issue(at + '/definitionId', 'SLOT_SHAPE', `This slot takes ${declared.accepts.join(' or ')} complications.`); continue }
          for (const diagnostic of validateSettings(complication as unknown as V3Manifest, item.settings)) {
            issue(at + '/settings' + diagnostic.path.replace(/^\/settings/, ''), 'INVALID_WIDGET_SETTING', 'Use a declared setting with a compatible value.')
          }
          widgets.push({ instance_id: item.id, definition_id: item.definitionId, version_id: found.id })
          const tap = complication.tap?.action
          const slotInputs: Array<[string, V1RuntimeInputState]> = []
          const slotActions: V1RuntimeWidgetState['availableActions'] = []
          for (const key of Object.keys(item.bindings)) {
            if (!Object.hasOwn(complication.inputs, key)) issue(at + '/bindings/' + key, 'UNKNOWN_WIDGET_INPUT', 'Choose an input declared by this complication.')
          }
          for (const [key, input] of Object.entries(complication.inputs)) {
            const bound = item.bindings[key]
            const id = typeof bound === 'string' ? bound : null
            const contract = Object.hasOwn(capabilities, input.capability) ? capabilities[input.capability] : undefined
            const worst = contract ? v2WorstCaseValue(contract.report) as Extract<V1RuntimeInputState, { availability: 'stale' }>['value'] : null
            slotInputs.push([key, worst ? { availability: 'stale', receivedAt: sampleTime, value: worst } : { availability: 'unavailable', receivedAt: sampleTime, value: null }])
            const available = id ? resources.get(id) : undefined
            if (Array.isArray(bound)) issue(at + '/bindings/' + key, 'TOO_MANY_RESOURCES', 'This input takes one resource.')
            else if (!id) { if (!input.optional) issue(at + '/bindings/' + key, 'RESOURCE_UNAVAILABLE', 'Choose an active, enabled resource.') }
            else if (!available) issue(at + '/bindings/' + key, 'RESOURCE_UNAVAILABLE', 'Choose an active, enabled resource.')
            else if (!available.capabilities.includes(input.capability)) issue(at + '/bindings/' + key, 'INCOMPATIBLE_RESOURCE', 'Choose a resource with the capability required by this input.')
            else {
              // A complication's only command is its tap, granted when the capability declares it.
              const actions = tap?.input === key && contract && Object.hasOwn(contract.actions, tap.name) ? [tap.name] : []
              bindings.push({ instance_id: item.id, input_key: key, position: 0, resource_id: id, capability: input.capability, actions })
              for (const action of actions) slotActions.push({ inputKey: key, action })
            }
          }
          projectedStates.push({ instanceId: item.id, inputs: Object.fromEntries(slotInputs), availableActions: slotActions })
          slotted[slot] = complication
        }
        if (placed.some(placement => !placement.cols)) {
          for (const [slot, declared] of Object.entries(slots)) {
            if (declared.required && !chosen[slot]) issue(`${path}/complications/${slot}`, 'SLOT_REQUIRED', 'Choose a complication for this required slot.')
          }
        }
      }
      if (manifest.formatVersion === 3) {
        const settings = Object.fromEntries(Object.entries(widget.settings).filter(([, value]) => value !== null))
        measurements.push({
          instanceId: widget.id, path, manifest, digest: version.digest, settings, resources: measured, complications: slotted, ...(cover ? { cover: { kind: cover, returnTo: returnName } } : {}),
          placements: placed.flatMap(({ orientation, cols, rows }) => {
            const profile = configuration.profiles[orientation]
            return profile ? [{ orientation, footprint: footprintOf({ cols, rows }), screen: profile }] : []
          }),
        })
      }
    }
  }
  if (issues.length) throw new V1Problem(422, 'INVALID_PUBLICATION', 'Unprocessable Content', undefined, { issues })
  const snapshot = {
    revisionId: sampleId, projectionVersion: Number.MAX_SAFE_INTEGER, configuration,
    definitions: versions, widgets: projectedStates,
    members: Object.fromEntries([...groups].map(id => [id, v2WorstCaseValue(v2GroupMembersSchema)])),
    capabilities: [...new Set(versions.flatMap(version => Object.values(version.package.inputs).map(input => input.capability)))]
      .filter(name => !Object.hasOwn(standard, name) && Object.hasOwn(capabilities, name))
      .map(name => ({ name, ...capabilities[name] })),
    navigation: {
      revisionId: sampleId, navigationId: sampleId, pageId: '\u0800'.repeat(128),
      returnPageId: '\u0800'.repeat(128), expiresAt: sampleTime,
    },
  }
  if (Buffer.byteLength(JSON.stringify(snapshot)) > v1SnapshotMaxBytes) {
    throw new V1Problem(422, 'PUBLICATION_TOO_LARGE', 'Unprocessable Content')
  }
  if (publishing.format === 3 && measurements.length) {
    // Measured inside the publication's transaction, so what was measured is what gets published.
    const profile = await measurementProfile(db, displayId)
    let results
    try {
      results = await publishing.measure(measurements, profile, capabilities)
    } catch {
      throw new V1Problem(503, 'MEASUREMENT_UNAVAILABLE', 'Service Unavailable')
    }
    const evidence = new Map(results.map(result => [result.instanceId, result.evidence]))
    const overflow = results.flatMap(result => result.issues).slice(0, 100)
    if (overflow.length) throw new V1Problem(422, 'INVALID_PUBLICATION', 'Unprocessable Content', undefined, { issues: overflow })
    for (const widget of widgets) {
      const found = evidence.get(widget.instance_id)
      if (found) widget.evidence = found
    }
    if (measurements.some(item => !evidence.has(item.instanceId))) {
      throw new V1Problem(503, 'MEASUREMENT_UNAVAILABLE', 'Service Unavailable')
    }
  }
  return { widgets, resources: bindings }
}

/**
 * The display as it will look when the revision goes live: its appearance settings and the household's formats.
 * Automatic appearance is measured dark (light and dark lay out the same). A household that leaves the language to
 * each display is measured in British English, and an automatic hour cycle and week start follow that language.
 */
async function measurementProfile(db: PoolClient, displayId: string): Promise<V3Profile> {
  const { settings } = await readSettingsRow(db, displayId)
  const { timeZone, formats } = await readHousehold(db)
  const locale = formats.locale ?? 'en-GB'
  const resolved = new Intl.DateTimeFormat(locale, { hour: 'numeric' }).resolvedOptions().hourCycle
  const hourCycle = formats.hourCycle === 'auto' ? (resolved === 'h11' || resolved === 'h12' ? 'h12' : 'h23') : formats.hourCycle
  return {
    locale, hourCycle, firstWeekday: firstWeekday(formats.weekStart, locale), timeZone, now: Date.now(),
    theme: settings.appearance.mode === 'light' ? 'light' : 'dark', tinted: settings.rendering === 'tinted',
    keyColor: settings.keyColor, surface: settings.surface, cornerScale: settings.cornerScale,
    font: 'sans', lowPower: settings.lowPower, reducedMotion: false,
  }
}

export async function writeRevisionBindings(db: PoolClient, displayId: string, revisionId: string, bindings: RevisionBindings) {
  // Only v3 widgets carry measurement evidence; v2 revisions leave the column out (tests publish on older schemas too).
  if (bindings.widgets.some(widget => widget.evidence)) {
    await db.query(`
      INSERT INTO haku_v1.display_revision_widgets (display_id, revision_id, instance_id, definition_id, version_id, evidence)
      SELECT $1, $2, item.instance_id, item.definition_id, item.version_id, item.evidence
      FROM jsonb_to_recordset($3::jsonb) AS item(instance_id uuid, definition_id uuid, version_id uuid, evidence jsonb)
    `, [displayId, revisionId, JSON.stringify(bindings.widgets)])
  } else if (bindings.widgets.length) {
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
