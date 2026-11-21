import { v1RuleDraftSchema, v1RuleVersionSchema } from '@haku/contracts'
import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { inV1Transaction } from '../../database.ts'
import { createPaging, validate } from '../../http.ts'
import { requireOwner } from '../identity/http.ts'
import { auditedChange, humanAudit, recordAudit } from '../operations/audit.ts'
import type { RuntimeChanges } from '../runtime/changes.ts'
import { createContextRule, enableContextRule, listContextRules, listContextRuns, retireContextRule, updateContextRule } from './rules.ts'

const displayParams = z.strictObject({ displayId: z.uuid().toLowerCase() })
const ruleParams = z.strictObject({ ruleId: z.uuid().toLowerCase() })
const ruleWrite = z.strictObject({ expectedVersion: v1RuleVersionSchema, definition: v1RuleDraftSchema })
const ruleEnable = z.strictObject({ expectedVersion: v1RuleVersionSchema, enabled: z.boolean() })

export function registerContextRoutes(app: FastifyInstance, pool: Pool, cursorKey: Buffer, changes: RuntimeChanges) {
  const { readPage, pageOf } = createPaging(cursorKey)

  app.get('/api/v1/displays/:displayId/context-rules', async request => {
    const owner = await requireOwner(pool, request)
    const { displayId } = validate(displayParams, request.params)
    const page = readPage(`context-rules:${owner.id}:${displayId}`, request)
    const rows = await inV1Transaction(pool, db => listContextRules(db, owner.id, displayId, page.after, page.count))
    return pageOf(page, rows)
  })

  app.post('/api/v1/displays/:displayId/context-rules', { bodyLimit: 4096 }, async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { displayId } = validate(displayParams, request.params)
    const definition = validate(v1RuleDraftSchema, request.body)
    const created = await inV1Transaction(pool, async db => {
      const rule = await createContextRule(db, owner.id, displayId, definition)
      await recordAudit(db, humanAudit(owner, request.id), 'rule.create', [rule.id, displayId])
      return rule
    })
    return reply.code(201).send(created)
  })

  app.put('/api/v1/context-rules/:ruleId', { bodyLimit: 4096 }, async request => {
    const owner = await requireOwner(pool, request)
    const { ruleId } = validate(ruleParams, request.params)
    const { expectedVersion, definition } = validate(ruleWrite, request.body)
    const rule = await auditedChange(pool, humanAudit(owner, request.id), 'rule.revise', [ruleId],
      db => updateContextRule(db, owner.id, ruleId, expectedVersion, definition))
    changes.emit('display', rule.displayId)
    return rule
  })

  app.put('/api/v1/context-rules/:ruleId/enabled', { bodyLimit: 4096 }, async request => {
    const owner = await requireOwner(pool, request)
    const { ruleId } = validate(ruleParams, request.params)
    const { expectedVersion, enabled } = validate(ruleEnable, request.body)
    const rule = await auditedChange(pool, humanAudit(owner, request.id), enabled ? 'rule.enable' : 'rule.disable', [ruleId],
      db => enableContextRule(db, owner.id, ruleId, expectedVersion, enabled))
    changes.emit('display', rule.displayId)
    return rule
  })

  app.delete('/api/v1/context-rules/:ruleId', async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { ruleId } = validate(ruleParams, request.params)
    const displayId = await auditedChange(pool, humanAudit(owner, request.id), 'rule.retire', [ruleId],
      db => retireContextRule(db, owner.id, ruleId))
    changes.emit('display', displayId)
    return reply.code(204).send()
  })

  app.get('/api/v1/context-rules/:ruleId/runs', async request => {
    const owner = await requireOwner(pool, request)
    const { ruleId } = validate(ruleParams, request.params)
    const page = readPage(`context-runs:${owner.id}:${ruleId}`, request)
    const rows = await inV1Transaction(pool, db => listContextRuns(db, owner.id, ruleId, page.after, page.count))
    return pageOf(page, rows)
  })
}
