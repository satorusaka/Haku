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
  approved: boolean
}

async function readAuthorizedBindings(db: PoolClient, displayId: string, revisionId: string, spaceId: string) {
  const { rows } = await db.query<Binding>(`
    SELECT binding.instance_id AS "instanceId", binding.input_key AS "inputKey", resource.id AS "resourceId",
      integration.id AS "integrationId", resource.capabilities, integration.enabled,
      integration.status = 'ready' AS connected, integration.connection_generation AS generation,
      EXISTS (
        SELECT 1 FROM haku_v1.control_grants AS approval
        WHERE approval.display_id = binding.display_id AND approval.instance_id = binding.instance_id
          AND approval.input_key = binding.input_key AND approval.resource_id = binding.resource_id
          AND approval.share_id = share.id AND approval.capability = $4 AND approval.action = $5 AND approval.action_contract = $6
      ) AS approved
    FROM haku_v1.display_revision_bindings AS binding
    JOIN haku_v1.resource_shares AS share ON share.space_id = $3 AND share.resource_id = binding.resource_id
    JOIN haku_v1.resources AS resource ON resource.id = binding.resource_id AND resource.retired_at IS NULL
    JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id AND integration.retired_at IS NULL
    WHERE binding.display_id = $1 AND binding.revision_id = $2
  `, [displayId, revisionId, spaceId, powerControl.capability, powerControl.action, powerControl.contract])
  return new Map(rows.map(row => [row.instanceId + ':' + row.inputKey, row]))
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
          const grantedActions: V1RuntimeWidgetState['grantedActions'] = []
          for (const [inputKey, capability] of Object.entries(manifest.inputs)) {
            const binding = bindings.get(instance.id + ':' + inputKey)
            const shared = binding && binding.capabilities.includes(capability)
            instance.bindings[inputKey] = shared ? binding.resourceId : null
            const state = shared && binding.enabled
              ? observations?.read(binding.integrationId, binding.generation, binding.resourceId, capability, binding.connected)
              : undefined
            inputs.push([inputKey, state ?? unavailableObservation])
            if (state?.availability === 'ready' && binding?.approved && capability === powerControl.capability) {
              grantedActions.push({ inputKey, action: powerControl.action })
            }
          }
          widgets.push({ instanceId: instance.id, inputs: Object.fromEntries(inputs), grantedActions })
        }
      }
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
