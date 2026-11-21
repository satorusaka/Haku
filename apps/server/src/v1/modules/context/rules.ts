import type { V1Rule, V1RuleDraft, V1RuleRun } from '@haku/contracts'
import type { PoolClient } from 'pg'
import { V1Problem } from '../../problem.ts'
import { readDisplay } from '../displays/store.ts'
import type { Display } from '../displays/store.ts'

const rules = `
  SELECT rule.id, rule.display_id AS "displayId", definition.version,
    (active.id IS NOT NULL) AS enabled, jsonb_build_object(
      'name', definition.name, 'resourceId', definition.resource_id, 'capability', definition.capability,
      'eventName', definition.event_name, 'predicate', definition.predicate, 'targetPageId', definition.target_page_id,
      'priority', definition.priority, 'holdSeconds', definition.hold_seconds
    ) AS definition
  FROM haku_v1.context_rules AS rule
  JOIN haku_v1.context_rule_versions AS definition ON definition.rule_id = rule.id AND definition.version = rule.current_version
  LEFT JOIN haku_v1.context_rule_activations AS active ON active.rule_id = rule.id
`
const notFound = () => new V1Problem(404, 'NOT_FOUND', 'Not Found')
const invalidTarget = () => new V1Problem(422, 'INVALID_CONTEXT_TARGET', 'Unprocessable Content')

async function readRule(db: PoolClient, ruleId: string) {
  const { rows: [rule] } = await db.query<V1Rule>(rules + 'WHERE rule.id = $1 AND NOT rule.retired', [ruleId])
  if (!rule) throw notFound()
  return rule
}

async function lockRule(db: PoolClient, ownerId: string, ruleId: string) {
  const { rows: [location] } = await db.query<{ display_id: string }>(
    'SELECT display_id FROM haku_v1.context_rules WHERE id = $1 AND NOT retired', [ruleId],
  )
  if (!location) throw notFound()
  const display = await readDisplay(db, ownerId, location.display_id)
  return { display, rule: await readRule(db, ruleId) }
}

async function requireTarget(db: PoolClient, display: Display, definition: V1RuleDraft) {
  const { resourceId, capability, targetPageId } = definition
  if (!display.activeRevisionId) throw invalidTarget()
  await db.query(`
    SELECT integration.id FROM haku_v1.resources AS resource
    JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id
    WHERE resource.id = $1 FOR SHARE OF integration
  `, [resourceId])
  const { rows: [target] } = await db.query<{ shareId: string }>(`
    SELECT share.id AS "shareId" FROM haku_v1.resource_shares AS share
    JOIN haku_v1.resources AS resource ON resource.id = share.resource_id AND resource.retired_at IS NULL
    JOIN haku_v1.integrations AS integration ON integration.id = resource.integration_id AND integration.retired_at IS NULL
    WHERE share.resource_id = $1 AND share.space_id = $2 AND $3 = ANY(resource.capabilities)
      AND EXISTS (
        SELECT 1 FROM haku_v1.display_revisions AS revision,
          jsonb_array_elements(revision.document -> 'pages') AS page
        WHERE revision.id = $4 AND revision.display_id = $5 AND page ->> 'id' = $6
      )
  `, [resourceId, display.spaceId, capability, display.activeRevisionId, display.id, targetPageId])
  if (!target) throw invalidTarget()
  return target
}

async function writeVersion(db: PoolClient, ruleId: string, version: number, definition: V1RuleDraft) {
  const { name, resourceId, capability, eventName, predicate, targetPageId, priority, holdSeconds } = definition
  await db.query(`
    INSERT INTO haku_v1.context_rule_versions (
      rule_id, version, name, resource_id, capability, event_name, predicate, target_page_id, priority, hold_seconds
    ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
  `, [ruleId, version, name, resourceId, capability, eventName, predicate, targetPageId, priority, holdSeconds])
}

async function deactivate(db: PoolClient, ruleId: string) {
  await db.query('DELETE FROM haku_v1.context_rule_activations WHERE rule_id = $1', [ruleId])
}

async function nextVersion(db: PoolClient, rule: V1Rule, definition: V1RuleDraft) {
  if (rule.version === 2147483647) throw new V1Problem(409, 'RULE_VERSION_LIMIT', 'Conflict')
  const version = rule.version + 1
  await deactivate(db, rule.id)
  await writeVersion(db, rule.id, version, definition)
  await db.query('UPDATE haku_v1.context_rules SET current_version = $2 WHERE id = $1', [rule.id, version])
  return version
}

function checkVersion(rule: V1Rule, expectedVersion: number) {
  if (rule.version !== expectedVersion) throw new V1Problem(409, 'RULE_CHANGED', 'Conflict')
}

export async function listContextRules(db: PoolClient, ownerId: string, displayId: string, after: string | null, count: number) {
  await readDisplay(db, ownerId, displayId)
  const { rows } = await db.query<V1Rule>(rules + `
    WHERE rule.display_id = $1 AND NOT rule.retired AND ($2::uuid IS NULL OR rule.id > $2)
    ORDER BY rule.id LIMIT $3
  `, [displayId, after, count])
  return rows
}

export async function createContextRule(db: PoolClient, ownerId: string, displayId: string, definition: V1RuleDraft) {
  const display = await readDisplay(db, ownerId, displayId)
  await requireTarget(db, display, definition)
  await db.query('SELECT pg_advisory_xact_lock(68426714::bigint)')
  const { rows: [capacity] } = await db.query<{ full: boolean }>(`
    SELECT count(*) >= 256 OR count(*) FILTER (WHERE display_id = $1) >= 32 AS full
    FROM haku_v1.context_rules WHERE NOT retired
  `, [displayId])
  if (capacity.full) throw new V1Problem(429, 'CONTEXT_RULE_LIMIT', 'Too Many Requests')
  const { rows: [row] } = await db.query<{ id: string; version: number }>(`
    INSERT INTO haku_v1.context_rules (display_id, space_id) VALUES ($1, $2)
    RETURNING id, current_version AS version
  `, [displayId, display.spaceId])
  await writeVersion(db, row.id, row.version, definition)
  return { ...row, displayId, enabled: false, definition }
}

export async function updateContextRule(db: PoolClient, ownerId: string, ruleId: string, expectedVersion: number, definition: V1RuleDraft) {
  const { display, rule } = await lockRule(db, ownerId, ruleId)
  checkVersion(rule, expectedVersion)
  await requireTarget(db, display, definition)
  return { ...rule, version: await nextVersion(db, rule, definition), enabled: false, definition }
}

export async function enableContextRule(db: PoolClient, ownerId: string, ruleId: string, expectedVersion: number, enabled: boolean) {
  const { display, rule } = await lockRule(db, ownerId, ruleId)
  checkVersion(rule, expectedVersion)
  const scope = enabled ? await requireTarget(db, display, rule.definition) : undefined
  if (rule.enabled === enabled) return rule
  const version = await nextVersion(db, rule, rule.definition)
  if (scope) {
    await db.query(`
      INSERT INTO haku_v1.context_rule_activations (rule_id, version, display_id, space_id, resource_id, share_id)
      VALUES ($1, $2, $3, $4, $5, $6)
    `, [rule.id, version, display.id, display.spaceId, rule.definition.resourceId, scope.shareId])
  }
  return { ...rule, version, enabled }
}

export async function retireContextRule(db: PoolClient, ownerId: string, ruleId: string) {
  const { display } = await lockRule(db, ownerId, ruleId)
  await deactivate(db, ruleId)
  await db.query('UPDATE haku_v1.context_rules SET retired = true WHERE id = $1', [ruleId])
  return display.id
}

export async function listContextRuns(db: PoolClient, ownerId: string, ruleId: string, after: string | null, count: number) {
  const { rows: [location] } = await db.query<{ display_id: string }>(
    'SELECT display_id FROM haku_v1.context_rules WHERE id = $1', [ruleId],
  )
  if (!location) throw notFound()
  await readDisplay(db, ownerId, location.display_id)
  const { rows } = await db.query<Omit<V1RuleRun, 'at'> & { at: Date }>(`
    SELECT id, rule_id AS "ruleId", at, outcome, reason FROM haku_v1.context_rule_runs
    WHERE rule_id = $1 AND at >= statement_timestamp() - interval '7 days' AND (
      $2::uuid IS NULL OR (at, id) < (SELECT at, id FROM haku_v1.context_rule_runs WHERE id = $2 AND rule_id = $1)
    )
    ORDER BY at DESC, id DESC LIMIT $3
  `, [ruleId, after, count])
  return rows.map(run => ({ ...run, at: run.at.toISOString() }))
}
