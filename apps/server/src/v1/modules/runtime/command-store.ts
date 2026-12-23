import { v1ConfigurationSchema } from '@haku/contracts'
import type { V1Command, V1CommandRequest, V1DisplayEvent } from '@haku/contracts'
import type { Pool, PoolClient } from 'pg'
import { inV1Transaction } from '../../database.ts'
import { V1Problem } from '../../problem.ts'
import { commandIntervalMs, commandSpacingMs } from './command-interval.ts'
import { argumentsValidator } from '../displays/control-contract.ts'
import { readCapabilityRegistry } from '../extensions/capabilities.ts'
import { lockDisplaySession, readDisplaySession } from '../displays/pairings.ts'
import { lockSpace } from '../spaces/store.ts'
import type { CommandNotice } from './changes.ts'
import { coverGrants, presentedResources, presentingInput } from './covers.ts'

type Command = Omit<V1Command, 'expiresAt'> & {
  id: string
  pairingId: string
  displayId: string
  instanceId: string
  inputKey: string
  resourceId: string
  /** The binding's place in its input's list: 0 for a one-resource input, the entry's for a list input, null for a cover. */
  position: number | null
  enablementId: string | null
  writePolicyId: string | null
  generation: string
  capability: string
  action: string
  args: Record<string, unknown>
  /** The key of the list row whose button sent it (HAK-616). */
  row: string | null
  expiresAt: Date
}
type Target = {
  resourceId: string; resourceKey: string; integrationId: string; enablementId: string; writePolicyId: string; generation: string | null; online: boolean
  capability: string
  /** The published binding's place in its input's list (HAK-482). */
  position?: number
  /** Reached through a showing cover, not a published binding: the command names no binding position (migration 0106). */
  cover?: boolean
}
const columns = `id, pairing_id AS "pairingId", command_id AS "commandId", display_id AS "displayId", revision_id AS "revisionId",
  instance_id AS "instanceId", input_key AS "inputKey", resource_id AS "resourceId", position, enablement_id AS "enablementId", write_policy_id AS "writePolicyId",
  generation, capability, action, args, row_key AS "row", status, expires_at AS "expiresAt"`
const noticeColumns = 'pairing_id AS "pairingId", command_id AS "commandId", revision_id AS "revisionId", status AS outcome'
/** The part of its device a stored command is for, as `submit` names it. */
const partSql = `CASE WHEN row_key IS NOT NULL THEN 'row:' || row_key WHEN jsonb_typeof(args -> 'member') = 'string' THEN 'member:' || (args ->> 'member') END`
const intakeLock = 68426713
const maximumQueued = 32
const maximumRetained = 10000
/** Commands one display may send a minute, over all its devices: room for a long continuous drag (4 a second). */
const maximumPerMinute = 600

/** JSON with sorted keys, to compare argument objects. */
function canonical(value: Record<string, unknown>) {
  return JSON.stringify(Object.keys(value).sort().map(key => [key, value[key]]))
}

function present(command: Command): V1Command {
  const { commandId, revisionId, status, expiresAt } = command
  return { commandId, revisionId, status, expiresAt: expiresAt.toISOString() }
}

async function readCommand(db: PoolClient, pairingId: string, commandId: string) {
  const { rows: [row] } = await db.query<Command>(`
    SELECT ${columns} FROM haku_v1.runtime_commands
    WHERE pairing_id = $1 AND command_id = $2 AND created_at >= statement_timestamp() - interval '24 hours'
  `, [pairingId, commandId])
  return row
}

/** The events a display shows as covers now (HAK-326), whose presenting inputs it may control while they show. */
export type CoverSource = (displayId: string, revisionId: string) => V1DisplayEvent[]

/** A cover's presenting input: the event's resource, while the cover shows and its page layout sends the action. */
async function lockCoverTarget(db: PoolClient, displayId: string, scope: Pick<Command, 'revisionId' | 'instanceId' | 'inputKey' | 'action'>, covers: CoverSource) {
  const events = covers(displayId, scope.revisionId)
  if (!events.length) return undefined
  const { rows: [revision] } = await db.query<{ document: unknown }>('SELECT document FROM haku_v1.display_revisions WHERE display_id = $1 AND id = $2', [displayId, scope.revisionId])
  const configuration = revision && v1ConfigurationSchema.safeParse(revision.document)
  if (!configuration?.success) return undefined
  const presented = presentedResources(configuration.data, events).get(scope.instanceId)
  if (!presented) return undefined
  const { rows: [widget] } = await db.query<{ manifest: unknown }>(`
    SELECT version.artifact AS manifest FROM haku_v1.display_revision_widgets AS widget
    JOIN haku_v1.widget_versions AS version ON version.definition_id = widget.definition_id AND version.id = widget.version_id
    WHERE widget.display_id = $1 AND widget.revision_id = $2 AND widget.instance_id = $3
  `, [displayId, scope.revisionId, scope.instanceId])
  if (!widget || presentingInput(widget.manifest, presented.kind) !== scope.inputKey) return undefined
  if (!(await coverGrants(db, widget.manifest, scope.inputKey)).includes(scope.action)) return undefined
  const capability = (widget.manifest as { inputs: Record<string, { capability: string }> }).inputs[scope.inputKey]?.capability
  await db.query(`
    SELECT integration.id FROM haku_v1.resources AS resource JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id
    WHERE resource.id = $1 FOR SHARE OF integration
  `, [presented.resourceId])
  const { rows: [target] } = await db.query<Target>(`
    SELECT resource.id AS "resourceId", resource.external_key AS "resourceKey", integration.id AS "integrationId",
      integration.connection_generation AS generation, (integration.enabled AND integration.status = 'ready') AS online,
      resource.enablement_id AS "enablementId", integration.write_policy_id AS "writePolicyId", $2::text AS capability, true AS cover
    FROM haku_v1.resources AS resource
    JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id AND integration.retired_at IS NULL
    WHERE resource.id = $1 AND resource.retired_at IS NULL AND integration.write_policy_id IS NOT NULL
      AND resource.enablement_id IS NOT NULL AND $2 = ANY(resource.capabilities)
  `, [presented.resourceId, capability])
  return target
}

/**
 * The device a command acts on: the input's binding at `entry`, a list input's entry by its resource (HAK-482) or a
 * binding by its place, else a showing cover's resource.
 */
async function lockTarget(db: PoolClient, displayId: string, scope: Pick<Command, 'revisionId' | 'instanceId' | 'inputKey' | 'action'>,
  entry: { resourceId: string } | { position: number }, covers?: CoverSource) {
  const ids = [displayId, scope.revisionId, scope.instanceId, scope.inputKey, 'position' in entry ? entry.position : null, 'resourceId' in entry ? entry.resourceId : null]
  // Provider changes and catalog reconciliation lock this row before writing integration or resource state.
  await db.query(`
    SELECT integration.id FROM haku_v1.display_revision_bindings AS binding
    JOIN haku_v1.resources AS resource ON resource.id = binding.resource_id
    JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id
    WHERE binding.display_id = $1 AND binding.revision_id = $2 AND binding.instance_id = $3 AND binding.input_key = $4
      AND binding.position = coalesce($5::int, binding.position) AND binding.resource_id = coalesce($6::uuid, binding.resource_id)
    FOR SHARE OF integration
  `, ids)
  const { rows: [target] } = await db.query<Target>(`
    SELECT resource.id AS "resourceId", resource.external_key AS "resourceKey", integration.id AS "integrationId",
      integration.connection_generation AS generation, (integration.enabled AND integration.status = 'ready') AS online,
      resource.enablement_id AS "enablementId", integration.write_policy_id AS "writePolicyId", binding.capability, binding.position
    FROM haku_v1.display_revision_bindings AS binding
    JOIN haku_v1.resources AS resource ON resource.id = binding.resource_id AND resource.retired_at IS NULL
    JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id AND integration.retired_at IS NULL
    JOIN haku_v1.displays AS display ON display.id = binding.display_id
    JOIN haku_v1.spaces AS space ON space.id = display.space_id AND NOT space.archived
    WHERE binding.display_id = $1 AND binding.revision_id = $2 AND binding.instance_id = $3 AND binding.input_key = $4
      AND binding.position = coalesce($5::int, binding.position) AND binding.resource_id = coalesce($6::uuid, binding.resource_id)
      AND $7 = ANY(binding.actions) AND integration.write_policy_id IS NOT NULL AND resource.enablement_id IS NOT NULL
      AND binding.capability = ANY(resource.capabilities)
  `, [...ids, scope.action])
  return target ?? (covers ? lockCoverTarget(db, displayId, scope, covers) : undefined)
}

type LiveTarget = Target & { generation: string }
type IsReady = (target: LiveTarget) => boolean
type TerminalStatus = Exclude<V1Command['status'], 'accepted' | 'dispatching'>
const unavailable = () => new V1Problem(409, 'RESOURCE_UNAVAILABLE', 'Conflict')
const busy = () => new V1Problem(429, 'TRY_LATER', 'Too Many Requests', 1)

export function createCommandStore(pool: Pool, isReady: IsReady, covers?: CoverSource) {
  return {
    submit(token: string | undefined, request: V1CommandRequest) {
      return inV1Transaction(pool, async db => {
        const { pairingId, displayId, activeRevisionId } = await lockDisplaySession(db, token)
        const { commandId, revisionId, instanceId, inputKey, action, args, resourceId, row = null } = request
        // Which part of the device a command is for, a list's row or a group's member: null for all of it.
        const part = row !== null ? 'row:' + row : typeof args.member === 'string' ? 'member:' + args.member : null
        const prior = await readCommand(db, pairingId, commandId)
        if (prior) {
          if (prior.revisionId !== revisionId || prior.instanceId !== instanceId || prior.inputKey !== inputKey || prior.action !== action
            || canonical(prior.args) !== canonical(args) || prior.row !== row || (resourceId !== undefined && prior.resourceId !== resourceId)) {
            throw new V1Problem(409, 'COMMAND_ID_REUSED', 'Conflict')
          }
          return { command: present(prior), superseded: [] as CommandNotice[], resourceId: undefined as string | undefined }
        }
        if (activeRevisionId !== revisionId) {
          throw new V1Problem(409, 'REVISION_CHANGED', 'Conflict', undefined, { currentRevisionId: activeRevisionId })
        }
        const target = await lockTarget(db, displayId, request, resourceId ? { resourceId } : { position: 0 }, covers)
        if (!target) throw new V1Problem(403, 'CONTROL_NOT_ALLOWED', 'Forbidden')
        if (!argumentsValidator(target.capability, action, await readCapabilityRegistry(db))?.safeParse(args).success) {
          throw new V1Problem(422, 'INVALID_ARGUMENTS', 'Unprocessable Content')
        }
        // A display keeps each control to its device's command interval (HAK-349): the same action on the same device
        // (and row or member) sent sooner than half the interval is turned away. Other controls on the device are not held up.
        const { rows: [early] } = await db.query<{ early: boolean }>(`
          SELECT EXISTS (SELECT 1 FROM haku_v1.runtime_commands WHERE pairing_id = $1 AND resource_id = $2
            AND action = $3 AND ${partSql} IS NOT DISTINCT FROM $4::text
            AND created_at > statement_timestamp() - make_interval(secs => $5::double precision / 1000)) AS early
        `, [pairingId, target.resourceId, action, part,
          commandSpacingMs(commandIntervalMs(target.capability))])
        if (early.early) throw busy()
        await db.query('SELECT pg_advisory_xact_lock($1::bigint)', [intakeLock])
        const generation = target.generation
        if (!generation || !target.online || !isReady({ ...target, generation })) throw unavailable()
        const { rows: [capacity] } = await db.query<{ full: boolean }>(`
          SELECT count(*) >= $1 OR count(*) FILTER (WHERE status IN ('accepted', 'dispatching')) >= $2
            OR count(*) FILTER (WHERE pairing_id = $3 AND created_at >= statement_timestamp() - interval '1 minute') >= $4 AS full
          FROM haku_v1.runtime_commands
        `, [maximumRetained, maximumQueued, pairingId, maximumPerMinute])
        if (capacity.full) throw busy()
        // The latest ask wins: a command still waiting for the same action on this device (the same row, or the
        // same member for a group's setMemberPower) is replaced. The device keeps running one command at a time.
        const { rows: superseded } = await db.query<CommandNotice>(`
          UPDATE haku_v1.runtime_commands SET status = 'canceled'
          WHERE status = 'accepted' AND resource_id = $1 AND action = $2 AND ${partSql} IS NOT DISTINCT FROM $3::text
          RETURNING ${noticeColumns}
        `, [target.resourceId, action, part])
        const { rows: [command] } = await db.query<Command>(`
          INSERT INTO haku_v1.runtime_commands (pairing_id, command_id, display_id, revision_id, instance_id, input_key,
            enablement_id, write_policy_id, generation, resource_id, capability, action, args, position, row_key)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
          ON CONFLICT DO NOTHING RETURNING ${columns}
        `, [pairingId, commandId, displayId, revisionId, instanceId, inputKey, target.enablementId, target.writePolicyId, generation,
          target.resourceId, target.capability, action, JSON.stringify(args), target.cover ? null : target.position ?? 0, row])
        if (!command) throw busy()
        return { command: present(command), superseded, resourceId: target.resourceId as string | undefined }
      })
    },
    async get(token: string | undefined, commandId: string) {
      return inV1Transaction(pool, async db => {
        const { pairingId } = await readDisplaySession(db, token)
        const command = await readCommand(db, pairingId, commandId)
        if (!command) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
        return present(command)
      })
    },
    async queued() {
      const { rows } = await pool.query<Command>(`
        SELECT ${columns} FROM haku_v1.runtime_commands WHERE status = 'accepted'
        ORDER BY created_at, id LIMIT $1
      `, [maximumQueued])
      return rows
    },
    async claim(command: Command) {
      return inV1Transaction(pool, async db => {
        const { rows: [position] } = await db.query<{ id: string }>(
          'SELECT space_id AS id FROM haku_v1.displays WHERE id = $1', [command.displayId],
        )
        await lockSpace(db, position.id)
        const { rows: [authority] } = await db.query<{ active: boolean }>(`
          SELECT pairing.revoked_at IS NULL AND NOT display.archived AND display.active_revision_id = $3 AS active
          FROM haku_v1.display_pairings AS pairing
          JOIN haku_v1.displays AS display ON display.id = pairing.display_id
          WHERE pairing.id = $1 AND display.id = $2 FOR SHARE OF pairing
        `, [command.pairingId, command.displayId, command.revisionId])
        const target = authority?.active ? await lockTarget(db, command.displayId, command, { position: command.position ?? 0 }, covers) : undefined
        const current = target && target.enablementId === command.enablementId && target.writePolicyId === command.writePolicyId
          && target.capability === command.capability && target.generation === command.generation && target.online && isReady({ ...target, generation: command.generation })
          ? { ...target, generation: command.generation } : undefined
        const { rows: [updated] } = await db.query<{ status: V1Command['status'] }>(`
          UPDATE haku_v1.runtime_commands
          SET status = CASE WHEN $2::boolean AND expires_at > clock_timestamp() THEN 'dispatching' ELSE 'canceled' END
          WHERE id = $1 AND status = 'accepted' RETURNING status
        `, [command.id, Boolean(current)])
        if (updated?.status === 'canceled') {
          const { pairingId, commandId, revisionId } = command
          return { notice: { pairingId, commandId, revisionId, outcome: 'canceled' } satisfies CommandNotice }
        }
        return updated?.status === 'dispatching' && current ? { target: current } : undefined
      })
    },
    async finish(id: string, status: TerminalStatus) {
      const { rows: [notice] } = await pool.query<CommandNotice>(`
        UPDATE haku_v1.runtime_commands SET status = $2 WHERE id = $1 AND status = 'dispatching'
        RETURNING ${noticeColumns}
      `, [id, status])
      return notice
    },
    async expire(restarting = false) {
      const { rows } = await pool.query<CommandNotice>(`
        UPDATE haku_v1.runtime_commands SET status = CASE WHEN status = 'accepted' THEN 'canceled' ELSE 'unknown' END
        WHERE status IN ('accepted', 'dispatching') AND (
          $1::boolean OR expires_at <= clock_timestamp() - CASE WHEN status = 'dispatching' THEN interval '2 seconds' ELSE interval '0 seconds' END
        )
        RETURNING ${noticeColumns}
      `, [restarting])
      return rows
    },
    async prune() {
      await pool.query(`
        DELETE FROM haku_v1.runtime_commands WHERE id IN (
          SELECT id FROM haku_v1.runtime_commands WHERE created_at < statement_timestamp() - interval '24 hours'
          ORDER BY created_at, id LIMIT 500
        )
      `)
    },
  }
}
