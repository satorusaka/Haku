import { createHash } from 'node:crypto'
import { v1ConfigurationSchema, v1SnapshotMaxBytes } from '@haku/contracts'
import type { V1RuntimeInputState, V1RuntimeSnapshot, V1RuntimeWidgetState } from '@haku/contracts'
import type { Pool, PoolClient } from 'pg'
import { inV1Transaction } from '../../database.ts'
import { V1Problem } from '../../problem.ts'
import { readContextNavigation } from '../context/navigation.ts'
import { powerControl } from '../displays/control-contract.ts'
import { lockDisplaySession } from '../displays/pairings.ts'
import { unavailableObservation } from '../integrations/observations.ts'
import type { ObservationCache } from '../integrations/observations.ts'
import type { WidgetVersion } from '../widgets/catalog.ts'
type Projection = {
  session: Awaited<ReturnType<typeof lockDisplaySession>>
  snapshot: V1RuntimeSnapshot | null
  integrationIds: string[]
  configurationDigest: string
}

type Binding = {
  instanceId: string
  inputKey: string
  resourceId: string
  integrationId: string
  capabilities: string[]
  enabled: boolean
  connected: boolean
  generation: string | null
  allowsPower: boolean
}

async function readAuthorizedBindings(db: PoolClient, displayId: string, revisionId: string, spaceId: string) {
  const { rows } = await db.query<Binding>(`
    SELECT binding.instance_id AS "instanceId", binding.input_key AS "inputKey", resource.id AS "resourceId",
      integration.id AS "integrationId", resource.capabilities, integration.enabled,
      integration.status = 'ready' AS connected, integration.connection_generation AS generation,
      (binding.power_control AND integration.write_policy_id IS NOT NULL) AS "allowsPower"
    FROM haku_v1.display_revision_bindings AS binding
    JOIN haku_v1.resource_shares AS share ON share.space_id = $3 AND share.resource_id = binding.resource_id
    JOIN haku_v1.resources AS resource ON resource.id = binding.resource_id AND resource.retired_at IS NULL
    JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id AND integration.retired_at IS NULL
    WHERE binding.display_id = $1 AND binding.revision_id = $2
  `, [displayId, revisionId, spaceId])
  return new Map(rows.map(row => [row.instanceId + ':' + row.inputKey, row]))
}


/** The published configuration, widget packages and live widget states of one display revision, as its Space may see them. */
async function projectRevision(db: PoolClient, displayId: string, revisionId: string, spaceId: string, observations?: ObservationCache) {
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
  const bindings = await readAuthorizedBindings(db, displayId, revisionId, spaceId)
  const widgets: V1RuntimeWidgetState[] = []
  for (const page of configuration.pages) {
    for (const instance of page.widgets) {
      const manifest = byDefinition.get(instance.definitionId)
      if (!manifest) throw new Error('Published widget is missing its definition.')
      const inputs: Array<[string, V1RuntimeInputState]> = []
      const availableActions: V1RuntimeWidgetState['availableActions'] = []
      for (const [inputKey, { capability }] of Object.entries(manifest.inputs)) {
        const binding = bindings.get(instance.id + ':' + inputKey)
        const shared = binding && binding.capabilities.includes(capability)
        instance.bindings[inputKey] = shared ? binding.resourceId : null
        const state = shared && binding.enabled
          ? observations?.read(binding.integrationId, binding.generation, binding.resourceId, capability, binding.connected)
          : undefined
        inputs.push([inputKey, state ?? unavailableObservation])
        if (state?.availability === 'ready' && binding?.allowsPower && capability === powerControl.capability) {
          availableActions.push({ inputKey, action: powerControl.action })
        }
      }
      widgets.push({ instanceId: instance.id, inputs: Object.fromEntries(inputs), availableActions })
    }
  }
  return { configuration, packageVersions, bindings, widgets }
}

export function createRuntimeProjection(pool: Pool, observations?: ObservationCache) {
  const versionsByDisplay = new Map<string, { digest: string; version: number }>()

  async function read(token: string | undefined, expectedRevisionId?: string): Promise<Projection> {
    return inV1Transaction(pool, async db => {
      const session = await lockDisplaySession(db, token)
      const { displayId, activeRevisionId: revisionId, spaceId } = session
      if (expectedRevisionId !== undefined && revisionId !== expectedRevisionId) {
        throw new V1Problem(409, 'REVISION_CHANGED', 'Conflict', undefined, { currentRevisionId: revisionId })
      }
      if (!revisionId) return { session, snapshot: null, integrationIds: [], configurationDigest: '' }
      const { configuration, packageVersions, bindings, widgets } = await projectRevision(db, displayId, revisionId, spaceId, observations)
      const context = await readContextNavigation(db, displayId, session.pairingId, revisionId, configuration)
      const view = {
        revisionId, configuration, widgets, navigation: context?.navigation ?? null,
        definitions: packageVersions.map(version => ({ ...version, createdAt: version.createdAt.toISOString() })),
      }
      const digest = createHash('sha256').update(JSON.stringify(view)).digest('hex')
      const previous = versionsByDisplay.get(displayId)
      const projectionVersion = previous?.digest === digest ? previous.version : (previous?.version ?? 0) + 1
      const snapshot = { ...view, projectionVersion }
      if (Buffer.byteLength(JSON.stringify(snapshot)) > v1SnapshotMaxBytes) {
        throw new V1Problem(503, 'SNAPSHOT_TOO_LARGE', 'Service Unavailable')
      }
      versionsByDisplay.set(displayId, { digest, version: projectionVersion })
      const integrationIds = new Set([...bindings.values()].map(binding => binding.integrationId))
      if (context) integrationIds.add(context.integrationId)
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
 * It has no Context navigation and doesn't advance the display's own projection version.
 */
export async function readOwnerDisplaySnapshot(pool: Pool, displayId: string, observations?: ObservationCache): Promise<V1RuntimeSnapshot | null> {
  return inV1Transaction(pool, async db => {
    const { rows: [display] } = await db.query<{ revisionId: string | null; spaceId: string }>(
      'SELECT active_revision_id AS "revisionId", space_id AS "spaceId" FROM haku_v1.displays WHERE id = $1 AND NOT archived', [displayId],
    )
    if (!display) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
    if (!display.revisionId) return null
    const { configuration, packageVersions, widgets } = await projectRevision(db, displayId, display.revisionId, display.spaceId, observations)
    return {
      // The Overview only looks: it offers no controls.
      revisionId: display.revisionId, projectionVersion: 0, configuration, navigation: null,
      widgets: widgets.map(widget => ({ ...widget, availableActions: [] })),
      definitions: packageVersions.map(version => ({ ...version, createdAt: version.createdAt.toISOString() })),
    }
  })
}
