import { createHash } from 'node:crypto'
import { hoistGroupMembers, v1ConfigurationSchema, v1FollowsHousehold, v1SnapshotMaxBytes, v2StandardCapabilities } from '@haku/contracts'
import type { V1DisplayEvent, V1IconDrawings, V1RuntimeInputState, V1RuntimeSnapshot, V1RuntimeWidgetState } from '@haku/contracts'
import type { Pool, PoolClient } from 'pg'
import { alignListUnits, isListInput, listAvailability, listReport, type V3InputDeclaration, type V3ListSource } from '@haku/contracts/v3'
import { inV1Transaction } from '../../database.ts'
import { V1Problem } from '../../problem.ts'
import { lockDisplaySession } from '../displays/pairings.ts'
import { readCapabilityRegistry } from '../extensions/capabilities.ts'
import { unavailableObservation } from '../integrations/observations.ts'
import type { ObservationCache } from '../integrations/observations.ts'
import type { DisplayEvents } from '../display-events/engine.ts'
import type { WidgetVersion } from '../widgets/catalog.ts'
import { displayReport, ownerArtworkRoute, type ArtworkRoute } from './artwork.ts'
import { combineInputs } from './combine.ts'
import { coverGrants, presentedResources, presentingInput } from './covers.ts'
import { convertReport, readHouseholdUnits } from './units.ts'
import { iconDrawings, snapshotIconLimit, usedIconNames } from './icons.ts'
import { commandIntervalMs } from './command-interval.ts'
// Format 3 only. Typed as a v1 input state until format 2 is deleted (HAK-329); format 3 clients parse it with the v3 schema.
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
  /** Home Assistant and extension code fetch media artwork for displays; other adapters can't (HAK-132, HAK-210). */
  servesArtwork: boolean
  /** The integration's kind, for its command interval (HAK-349). */
  integrationKind: string
}

async function readAuthorizedBindings(db: PoolClient, displayId: string, revisionId: string) {
  const { rows } = await db.query<Binding>(`
    SELECT binding.instance_id AS "instanceId", binding.input_key AS "inputKey", binding.position, resource.id AS "resourceId",
      resource.label,
      integration.id AS "integrationId", resource.capabilities,
      (integration.enabled AND resource.enablement_id IS NOT NULL) AS enabled,
      integration.status = 'ready' AS connected, integration.connection_generation AS generation,
      binding.capability, binding.actions, integration.write_policy_id IS NOT NULL AS "allowsControl",
      (integration.kind = 'home-assistant' OR integration.endpoint LIKE 'haku-runtime://%') AS "servesArtwork", integration.kind AS "integrationKind"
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
      (integration.kind = 'home-assistant' OR integration.endpoint LIKE 'haku-runtime://%') AS "servesArtwork", integration.kind AS "integrationKind"
    FROM haku_v1.resources AS resource
    JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id AND integration.retired_at IS NULL
    WHERE resource.id = $1 AND resource.retired_at IS NULL
  `, [resourceId, instanceId, inputKey, capability, actions])
  return row
}

/** The published configuration, widget packages and live widget states of one display revision, with disabled resources reported as unavailable. */
async function projectRevision(db: PoolClient, displayId: string, revisionId: string, observations?: ObservationCache, artworkRoute?: ArtworkRoute, events: readonly V1DisplayEvent[] = []) {
  const { rows: [revision] } = await db.query<{ document: unknown }>(
    'SELECT document FROM haku_v1.display_revisions WHERE display_id = $1 AND id = $2', [displayId, revisionId],
  )
  const configuration = v1ConfigurationSchema.parse(revision.document)
  const { rows: packageVersions } = await db.query<WidgetVersion>(`
    SELECT DISTINCT version.id, version.definition_id AS "definitionId", version.digest,
      version.artifact AS "package", version.created_at AS "createdAt"
    FROM haku_v1.display_revision_widgets AS widget
    JOIN haku_v1.widget_versions AS version ON version.definition_id = widget.definition_id AND version.id = widget.version_id
    WHERE widget.display_id = $1 AND widget.revision_id = $2
    ORDER BY "definitionId"
  `, [displayId, revisionId])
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
    for (const instance of page.widgets) {
      const manifest = byDefinition.get(instance.definitionId)
      if (!manifest) throw new Error('Published widget is missing its definition.')
      const v3 = (manifest as { formatVersion?: number }).formatVersion === 3
      const inputs: Array<[string, V1RuntimeInputState]> = []
      const availableActions: V1RuntimeWidgetState['availableActions'] = []
      const commandIntervals: Record<string, number> = {}
      const entries: NonNullable<V1RuntimeWidgetState['entries']> = {}
      for (const [inputKey, input] of Object.entries(manifest.inputs) as [string, V3InputDeclaration][]) {
        const { capability, multiple } = input
        const bound = bindings.get(instance.id + ':' + inputKey) ?? []
        if (v3 && isListInput(input)) {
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
              ? inUnits(capability, { ...read, value: displayReport(capability, read.value, binding.resourceId, binding.servesArtwork, artworkRoute) } as V1RuntimeInputState)
              : read
            const waiting = binding.enabled && binding.connected && !state?.receivedAt && state?.availability !== 'ready'
            return { binding, state: state ?? unavailableObservation, waiting }
          })
          const sources = states.map(({ binding, state }): V3ListSource => ({ key: binding.resourceId, name: binding.label,
            report: state.value as Record<string, unknown> | null, availability: state.availability }))
          const report = alignListUnits(listReport(sources, overrides))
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
            if (binding.actions.length) commandIntervals[inputKey] = Math.max(commandIntervals[inputKey] ?? 0, commandIntervalMs(binding.integrationKind, capability))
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
        // Displays load media artwork from the server, never from the provider (HAK-132). The Overview loads it with the Owner's session.
        const state = read?.value
          ? inUnits(capability, { ...read, value: displayReport(capability, read.value, binding!.resourceId, binding!.servesArtwork, artworkRoute) } as V1RuntimeInputState)
          : read
        // Format 3 (doc 30): bound to a usable resource of a connected integration but no report yet is loading, so the
        // display draws a skeleton rather than an unavailable tile.
        const loading = v3 && usable && binding.enabled && binding.connected && !state?.receivedAt && state?.availability !== 'ready'
        inputs.push([inputKey, loading ? loadingObservation : state ?? unavailableObservation])
        // Controls work only on a fresh report from a resource whose integration allows device control (ADR-025).
        if (state?.availability === 'ready' && binding?.allowsControl && binding.capability === capability) {
          for (const action of binding.actions) availableActions.push({ inputKey, action })
          if (binding.actions.length) commandIntervals[inputKey] = commandIntervalMs(binding.integrationKind, capability)
        }
      }
      widgets.push({ instanceId: instance.id, inputs: Object.fromEntries(inputs), availableActions,
        ...(Object.keys(commandIntervals).length ? { commandIntervals } : {}), ...(Object.keys(entries).length ? { entries } : {}) })
    }
  }
  // A complication's bindings reach the display as the resources its revision bound: an input that follows the
  // household (P-HAK-17) names the household's resource there, never the marker.
  for (const page of configuration.pages) {
    for (const instance of page.widgets) {
      for (const item of Object.values(instance.complications ?? {})) {
        for (const key of Object.keys(item.bindings)) {
          if (!v1FollowsHousehold(item.bindings[key])) continue
          item.bindings[key] = bindings.get(item.id + ':' + key)?.[0]?.resourceId ?? null
        }
      }
    }
  }
  const used = new Set(packageVersions.flatMap(version => Object.values(version.package.inputs).map(input => input.capability)))
  const extensionNames = [...used].filter(name => !Object.hasOwn(v2StandardCapabilities, name)).sort()
  const registry = extensionNames.length ? await readCapabilityRegistry(db) : {}
  const capabilities = extensionNames.filter(name => Object.hasOwn(registry, name)).map(name => ({ name, ...registry[name] }))
  return { configuration, packageVersions, bindings, widgets, capabilities }
}

/** The drawings for every icon a snapshot's configuration, widgets and reports name (HAK-300). */
function viewIcons(view: Pick<V1RuntimeSnapshot, 'configuration' | 'definitions' | 'widgets' | 'members'>): V1IconDrawings {
  const names = usedIconNames(view.configuration)
  usedIconNames(view.definitions.map(version => version.package), names)
  usedIconNames(view.widgets, names)
  usedIconNames(view.members, names)
  return iconDrawings(names, snapshotIconLimit)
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
      const { configuration, packageVersions, bindings, widgets, capabilities } = await projectRevision(db, displayId, revisionId, observations, undefined, events)
      // Each group's members go once, not in every input bound to the group.
      const shared = hoistGroupMembers(configuration, packageVersions, widgets)
      const view = {
        revisionId, configuration, widgets: shared.widgets,
        ...(Object.keys(shared.members).length ? { members: shared.members } : {}),
        navigation: displayEvents?.navigation(displayId, revisionId, configuration) ?? null,
        ...(events.length ? { events } : {}),
        definitions: packageVersions.map(version => ({ ...version, createdAt: version.createdAt.toISOString() })),
        ...(capabilities.length ? { capabilities } : {}),
      }
      const digest = createHash('sha256').update(JSON.stringify(view)).digest('hex')
      const previous = versionsByDisplay.get(displayId)
      const projectionVersion = previous?.digest === digest ? previous.version : (previous?.version ?? 0) + 1
      // The drawings follow from the view, so they are found again only when it changes (HAK-300).
      const icons = previous?.digest === digest ? previous.icons : viewIcons(view)
      const snapshot = { ...view, ...(Object.keys(icons).length ? { icons } : {}), projectionVersion }
      if (Buffer.byteLength(JSON.stringify(snapshot)) > v1SnapshotMaxBytes) {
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
    const { configuration, packageVersions, widgets, capabilities } = await projectRevision(db, displayId, display.revisionId, observations, ownerArtworkRoute)
    const view = {
      // The Overview only looks: it offers no controls.
      revisionId: display.revisionId, projectionVersion: 0, configuration, navigation: null,
      widgets: widgets.map(({ commandIntervals: _, ...widget }) => ({ ...widget, availableActions: [] })),
      definitions: packageVersions.map(version => ({ ...version, createdAt: version.createdAt.toISOString() })),
      ...(capabilities.length ? { capabilities } : {}),
    }
    const icons = viewIcons(view)
    return { ...view, ...(Object.keys(icons).length ? { icons } : {}) }
  })
}
