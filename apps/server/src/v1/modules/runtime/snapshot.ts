import { readExtensionImages, viewImages } from './extension-images.ts'
import { createHash } from 'node:crypto'
import { hoistGroupMembers, v1ConfigurationSchema, v1SnapshotMaxBytes, v2StandardCapabilities } from '@haku/contracts'
import type { V1DisplayEvent, V1IconDrawings, V1RuntimeInputState, V1RuntimeSnapshot, V1RuntimeWidgetState } from '@haku/contracts'
import type { Pool, PoolClient } from 'pg'
import { alignListUnits, combineList, isListInput, listAvailability, listReport, type WidgetInputDeclaration, type WidgetListSource } from '@haku/contracts/widgets'
import { inV1Transaction } from '../../database.ts'
import { V1Problem } from '../../problem.ts'
import { lockDisplaySession } from '../displays/pairings.ts'
import { readCapabilityRegistry } from '../extensions/capabilities.ts'
import { unavailableObservation } from '../integrations/observations.ts'
import type { ObservationCache } from '../integrations/observations.ts'
import type { DisplayEvents } from '../display-events/engine.ts'
import { displayReport, ownerPictureRoute, type PictureRoute } from './pictures.ts'
import { servesPicturesSql } from '../integrations/providers.ts'
import { combineInputs } from './combine.ts'
import { coverGrants, presentedResources, presentingInput } from './covers.ts'
import { readRevisionPackages } from './packages.ts'
import type { RevisionPackage } from './packages.ts'
import { convertReport, readHouseholdUnits } from './units.ts'
import { iconDrawings, readExtensionIcons, snapshotIconLimit, usedIconNames, withoutMissingIcons } from './icons.ts'
import type { ExtensionIcons } from './icons.ts'
import { commandIntervalMs } from './command-interval.ts'
// Typed as a v1 input state; clients parse it with the widget schema.
const loadingObservation = { availability: 'loading', value: null, receivedAt: null } as unknown as V1RuntimeInputState
type Projection = {
  session: Awaited<ReturnType<typeof lockDisplaySession>>
  snapshot: V1RuntimeSnapshot | null
  integrationIds: string[]
  configurationDigest: string
}

type Binding = {
  instanceId: string
  inputKey: string
  position: number
  resourceId: string
  label: string
  integrationId: string
  capabilities: string[]
  enabled: boolean
  connected: boolean
  generation: string | null
  capability: string | null
  actions: string[]
  allowsControl: boolean
  /** Home Assistant and extension code fetch the pictures reports name for displays (HAK-132, HAK-210). */
  servesPictures: boolean
}

async function readAuthorizedBindings(db: PoolClient, displayId: string, revisionId: string) {
  const { rows } = await db.query<Binding>(`
    SELECT binding.instance_id AS "instanceId", binding.input_key AS "inputKey", binding.position, resource.id AS "resourceId",
      resource.label,
      integration.id AS "integrationId", resource.capabilities,
      (integration.enabled AND resource.enablement_id IS NOT NULL) AS enabled,
      integration.status = 'ready' AS connected, integration.connection_generation AS generation,
      binding.capability, binding.actions, integration.write_policy_id IS NOT NULL AS "allowsControl",
      ${servesPicturesSql} AS "servesPictures"
    FROM haku_v1.display_revision_bindings AS binding
    JOIN haku_v1.resources AS resource ON resource.id = binding.resource_id AND resource.retired_at IS NULL
    JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id AND integration.retired_at IS NULL
    WHERE binding.display_id = $1 AND binding.revision_id = $2
    ORDER BY binding.position
  `, [displayId, revisionId])
  // Each input's bindings in order: one for most inputs, the list of a multi-resource input.
  const byInput = new Map<string, Binding[]>()
  for (const row of rows) {
    const key = row.instanceId + ':' + row.inputKey
    byInput.set(key, [...byInput.get(key) ?? [], row])
  }
  return byInput
}

/** A cover's presenting input bound to the event's resource for as long as the cover shows (HAK-326). */
async function readPresentedBinding(db: PoolClient, instanceId: string, inputKey: string, resourceId: string, capability: string, actions: string[]) {
  const { rows: [row] } = await db.query<Binding>(`
    SELECT $2::uuid AS "instanceId", $3::text AS "inputKey", 0 AS position, resource.id AS "resourceId", resource.label,
      integration.id AS "integrationId", resource.capabilities,
      (integration.enabled AND resource.enablement_id IS NOT NULL) AS enabled,
      integration.status = 'ready' AS connected, integration.connection_generation AS generation,
      $4::text AS capability, $5::text[] AS actions, integration.write_policy_id IS NOT NULL AS "allowsControl",
      ${servesPicturesSql} AS "servesPictures"
    FROM haku_v1.resources AS resource
    JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id AND integration.retired_at IS NULL
    WHERE resource.id = $1 AND resource.retired_at IS NULL
  `, [resourceId, instanceId, inputKey, capability, actions])
  return row
}

/** The published configuration, widget packages and live widget states of one display revision, with disabled resources reported as unavailable. */
async function projectRevision(db: PoolClient, displayId: string, revisionId: string, observations?: ObservationCache, pictureRoute?: PictureRoute, events: readonly V1DisplayEvent[] = []) {
  const { rows: [revision] } = await db.query<{ document: unknown }>(
    'SELECT document FROM haku_v1.display_revisions WHERE display_id = $1 AND id = $2', [displayId, revisionId],
  )
  // A setting that names an icon no installed extension draws falls back to the widget's own default (doc 34).
  const [extensionIcons, extensionImages] = [await readExtensionIcons(db), await readExtensionImages(db)]
  const configuration = withoutMissingIcons(v1ConfigurationSchema.parse(revision.document), extensionIcons)
  const packages = await readRevisionPackages(db, displayId, revisionId)
  const packageVersions = packages.map(({ version }) => version)
  const used = new Set(packageVersions.flatMap(version => Object.values(version.package.inputs).map(input => input.capability)))
  const extensionNames = [...used].filter(name => !Object.hasOwn(v2StandardCapabilities, name)).sort()
  const contracts = extensionNames.length ? await readCapabilityRegistry(db) : v2StandardCapabilities
  const byDefinition = new Map(packageVersions.map(version => [version.definitionId, version.package]))
  const bindings = await readAuthorizedBindings(db, displayId, revisionId)
  // Covers showing now fill their widget's presenting input with the event's resource.
  for (const [instanceId, { kind, resourceId }] of presentedResources(configuration, events)) {
    const manifest = byDefinition.get(configuration.pages.flatMap(page => page.widgets).find(widget => widget.id === instanceId)?.definitionId ?? '')
    const input = manifest && presentingInput(manifest, kind)
    if (!manifest || !input || bindings.has(instanceId + ':' + input) || !Object.hasOwn(manifest.inputs, input)) continue
    const capability = manifest.inputs[input]!.capability
    const found = await readPresentedBinding(db, instanceId, input, resourceId, capability, await coverGrants(db, manifest, input))
    if (found) bindings.set(instanceId + ':' + input, [found])
  }
  // Reports reach the display in the household's Units (ADR-040).
  const units = await readHouseholdUnits(db)
  const inUnits = (capability: string, state: V1RuntimeInputState) => state.value === null ? state
    : { ...state, value: convertReport(capability, state.value, units) } as V1RuntimeInputState
  const widgets: V1RuntimeWidgetState[] = []
  for (const page of configuration.pages) {
    // A complication has inputs of its own (doc 29), so it gets a state beside its Full Page widget's (HAK-787).
    const placed: Pick<(typeof page.widgets)[number], 'id' | 'definitionId' | 'bindings' | 'inputEntries'>[] =
      page.widgets.flatMap(widget => [widget, ...Object.values(widget.complications ?? {})])
    for (const instance of placed) {
      const manifest = byDefinition.get(instance.definitionId)
      if (!manifest) throw new Error('Published widget is missing its definition.')
      const inputs: Array<[string, V1RuntimeInputState]> = []
      const availableActions: V1RuntimeWidgetState['availableActions'] = []
      const commandIntervals: Record<string, number> = {}
      const entries: NonNullable<V1RuntimeWidgetState['entries']> = {}
      for (const [inputKey, input] of Object.entries(manifest.inputs) as [string, WidgetInputDeclaration][]) {
        const { capability, multiple } = input
        const bound = bindings.get(instance.id + ':' + inputKey) ?? []
        if (isListInput(input)) {
          // HAK-481: one entry per bound resource, in the Owner's order, named and coloured with the Owner's overrides.
          const usable = bound.filter(binding => binding.capabilities.includes(capability))
          instance.bindings[inputKey] = usable.length ? usable.map(binding => binding.resourceId) : null
          const overrides = instance.inputEntries?.[inputKey] ?? {}
          if (input.history) {
            // History is read on request, per entry (doc 16): the display fills each entry named here with its own report.
            if (usable.length) entries[inputKey] = listReport(usable.map(binding => ({ key: binding.resourceId, name: binding.label, report: null, availability: 'unavailable' })), overrides)
              .entries.map(({ entry: { key, name, icon, color, index } }) => ({ key, name, ...(icon ? { icon } : {}), color, index }))
            inputs.push([inputKey, unavailableObservation])
            continue
          }
          const states = usable.map(binding => {
            const read = binding.enabled && observations
              ? observations.read(binding.integrationId, binding.generation, binding.resourceId, capability, binding.connected) : undefined
            const state = read?.value
              ? inUnits(capability, { ...read, value: displayReport(contracts[capability]?.report, read.value, binding.resourceId, binding.servesPictures, pictureRoute) } as V1RuntimeInputState)
              : read
            const waiting = binding.enabled && binding.connected && !state?.receivedAt && state?.availability !== 'ready'
            return { binding, state: state ?? unavailableObservation, waiting }
          })
          const sources = states.map(({ binding, state }): WidgetListSource => ({ key: binding.resourceId, name: binding.label,
            report: state.value as Record<string, unknown> | null, availability: state.availability }))
          const report = combineList(alignListUnits(listReport(sources, overrides)), input, contracts[capability]?.report)
          const received = states.flatMap(({ state }) => state.value !== null && state.receivedAt ? [state.receivedAt] : []).sort()
          const availability = listAvailability(report)
          // Waiting for every entry's first report is loading (doc 30); once any has reported, the others show unavailable.
          inputs.push([inputKey, !received.length || availability === 'unavailable'
            ? (states.length && states.every(item => item.waiting) ? loadingObservation : unavailableObservation)
            : { availability, value: report, receivedAt: received[0]! } as V1RuntimeInputState])
          // HAK-482: each entry's controls are its own binding's grants, while its report is fresh.
          for (const { binding, state } of states) {
            if (state.availability !== 'ready' || !binding.allowsControl || binding.capability !== capability) continue
            for (const action of binding.actions) availableActions.push({ inputKey, action, resourceId: binding.resourceId })
            if (binding.actions.length) commandIntervals[inputKey] = Math.max(commandIntervals[inputKey] ?? 0, commandIntervalMs(capability))
          }
          continue
        }
        if (multiple) {
          // Several resources, combined into one report by the capability's rule (runtime/combine.ts). No controls.
          const usable = bound.filter(binding => binding.capabilities.includes(capability))
          instance.bindings[inputKey] = usable.length ? usable.map(binding => binding.resourceId) : null
          const sources = usable.map(binding => ({
            label: binding.label, position: binding.position,
            state: binding.enabled && observations
              ? observations.read(binding.integrationId, binding.generation, binding.resourceId, capability, binding.connected)
              : unavailableObservation,
          }))
          inputs.push([inputKey, sources.length ? inUnits(capability, combineInputs(capability, sources)) : unavailableObservation])
          continue
        }
        const binding = bound[0]
        const usable = binding && binding.capabilities.includes(capability)
        instance.bindings[inputKey] = usable ? binding.resourceId : null
        const read = usable && binding.enabled
          ? observations?.read(binding.integrationId, binding.generation, binding.resourceId, capability, binding.connected)
          : undefined
        // Displays load pictures from the server, never from the provider (HAK-132). The Overview loads it with the Owner's session.
        const state = read?.value
          ? inUnits(capability, { ...read, value: displayReport(contracts[capability]?.report, read.value, binding!.resourceId, binding!.servesPictures, pictureRoute) } as V1RuntimeInputState)
          : read
        // Doc 30: bound to a usable resource of a connected integration but no report yet is loading, so the
        // display draws a skeleton rather than an unavailable tile.
        const loading = usable && binding.enabled && binding.connected && !state?.receivedAt && state?.availability !== 'ready'
        inputs.push([inputKey, loading ? loadingObservation : state ?? unavailableObservation])
        // Controls work only on a fresh report from a resource whose integration allows device control (ADR-025).
        if (state?.availability === 'ready' && binding?.allowsControl && binding.capability === capability) {
          for (const action of binding.actions) availableActions.push({ inputKey, action })
          if (binding.actions.length) commandIntervals[inputKey] = commandIntervalMs(capability)
        }
      }
      widgets.push({ instanceId: instance.id, inputs: Object.fromEntries(inputs), availableActions,
        ...(Object.keys(commandIntervals).length ? { commandIntervals } : {}), ...(Object.keys(entries).length ? { entries } : {}) })
    }
  }
  const capabilities = extensionNames.filter(name => Object.hasOwn(contracts, name)).map(name => ({ name, ...contracts[name]! }))
  const images = viewImages(packages.map(({ definition }) => definition), extensionImages)
  return { configuration, packages, packageVersions, bindings, widgets, capabilities, extensionIcons, images }
}

/** The drawings for every icon a snapshot's configuration, widgets and reports name (HAK-300). */
function viewIcons(view: Pick<V1RuntimeSnapshot, 'configuration' | 'widgets' | 'members'>, packages: readonly RevisionPackage[], extensionIcons: ExtensionIcons): V1IconDrawings {
  const names = usedIconNames(view.configuration)
  for (const { icons } of packages) for (const name of icons) names.add(name)
  usedIconNames(view.widgets, names)
  usedIconNames(view.members, names)
  return iconDrawings(names, snapshotIconLimit, extensionIcons)
}

export function createRuntimeProjection(pool: Pool, observations?: ObservationCache, displayEvents?: DisplayEvents) {
  const versionsByDisplay = new Map<string, { digest: string; version: number; icons: V1IconDrawings }>()

  async function read(token: string | undefined, expectedRevisionId?: string): Promise<Projection> {
    return inV1Transaction(pool, async db => {
      const session = await lockDisplaySession(db, token)
      const { displayId, activeRevisionId: revisionId } = session
      if (expectedRevisionId !== undefined && revisionId !== expectedRevisionId) {
        throw new V1Problem(409, 'REVISION_CHANGED', 'Conflict', undefined, { currentRevisionId: revisionId })
      }
      if (!revisionId) return { session, snapshot: null, integrationIds: [], configurationDigest: '' }
      const events = displayEvents?.covers(displayId, revisionId) ?? []
      const { configuration, packages, packageVersions, bindings, widgets, capabilities, extensionIcons, images } = await projectRevision(db, displayId, revisionId, observations, undefined, events)
      // Each group's members go once, not in every input bound to the group.
      const shared = hoistGroupMembers(configuration, packageVersions, widgets)
      const view = {
        revisionId, configuration, widgets: shared.widgets,
        ...(Object.keys(shared.members).length ? { members: shared.members } : {}),
        navigation: displayEvents?.navigation(displayId, revisionId, configuration) ?? null,
        ...(events.length ? { events } : {}),
        definitions: packages.map(({ definition }) => definition),
        ...(capabilities.length ? { capabilities } : {}),
        ...(Object.keys(images).length ? { images } : {}),
      }
      // A package is known by its version and digest, so a report doesn't write every package out again.
      const digest = createHash('sha256').update(JSON.stringify({ ...view, definitions: packageVersions.map(version => [version.id, version.digest]) })).digest('hex')
      const previous = versionsByDisplay.get(displayId)
      const projectionVersion = previous?.digest === digest ? previous.version : (previous?.version ?? 0) + 1
      // The drawings follow from the view, so they are found again only when it changes (HAK-300).
      const icons = previous?.digest === digest ? previous.icons : viewIcons(view, packages, extensionIcons)
      const snapshot = { ...view, ...(Object.keys(icons).length ? { icons } : {}), projectionVersion }
      const bytes = Buffer.byteLength(JSON.stringify({ ...snapshot, definitions: [] }))
        + packages.reduce((sum, item) => sum + item.bytes, Math.max(0, packages.length - 1))
      if (bytes > v1SnapshotMaxBytes) {
        throw new V1Problem(503, 'SNAPSHOT_TOO_LARGE', 'Service Unavailable')
      }
      versionsByDisplay.set(displayId, { digest, version: projectionVersion, icons })
      const integrationIds = new Set([...bindings.values()].flat().map(binding => binding.integrationId))
      return {
        session, snapshot, integrationIds: [...integrationIds],
        configurationDigest: createHash('sha256').update(JSON.stringify(configuration)).digest('hex'),
      }
    })
  }

  return {
    read,
    async snapshot(token: string | undefined, revisionId: string): Promise<V1RuntimeSnapshot> {
      const { snapshot } = await read(token, revisionId)
      if (!snapshot) throw new Error('A matched revision has no snapshot.')
      return snapshot
    },
  }
}

/**
 * What a display shows right now, for the Owner's Overview display wall: its active revision with live widget states.
 * It has no Smart rotate navigation and doesn't advance the display's own projection version.
 */
export async function readOwnerDisplaySnapshot(pool: Pool, displayId: string, observations?: ObservationCache): Promise<V1RuntimeSnapshot | null> {
  return inV1Transaction(pool, async db => {
    const { rows: [display] } = await db.query<{ revisionId: string | null }>(
      'SELECT active_revision_id AS "revisionId" FROM haku_v1.displays WHERE id = $1 AND NOT archived', [displayId],
    )
    if (!display) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
    if (!display.revisionId) return null
    const { configuration, packages, widgets, capabilities, extensionIcons, images } = await projectRevision(db, displayId, display.revisionId, observations, ownerPictureRoute)
    const view = {
      // The Overview only looks: it offers no controls.
      revisionId: display.revisionId, projectionVersion: 0, configuration, navigation: null,
      widgets: widgets.map(({ commandIntervals: _, ...widget }) => ({ ...widget, availableActions: [] })),
      definitions: packages.map(({ definition }) => definition),
      ...(capabilities.length ? { capabilities } : {}),
      ...(Object.keys(images).length ? { images } : {}),
    }
    const icons = viewIcons(view, packages, extensionIcons)
    return { ...view, ...(Object.keys(icons).length ? { icons } : {}) }
  })
}
