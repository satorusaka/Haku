import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { createPaging, validate } from '../../http.ts'
import { V1Problem } from '../../problem.ts'
import { requireOwner } from '../identity/http.ts'
import { auditedChange, humanAudit } from '../operations/audit.ts'
import type { RuntimeChanges } from '../runtime/changes.ts'
import { calendarSetInput } from './calendar-sets.ts'
import { listIntegrationWriteImpact, setIntegrationWritePolicy } from './write-policy.ts'
import { integrationConfigurationSchema, integrationCredentialSchema } from './catalog.ts'
import type { createIntegrationLifecycle } from './lifecycle.ts'
import { listIntegrations, readIntegration, readIntegrationImpact } from './lifecycle-store.ts'

const params = z.strictObject({ integrationId: z.uuid().toLowerCase() })
const setParams = z.strictObject({ setId: z.uuid().toLowerCase() })
const writePolicyInput = z.strictObject({ allowDeviceControl: z.boolean() })
const enabledInput = z.strictObject({ enabled: z.boolean() })
const credentialInput = z.strictObject({ credential: integrationCredentialSchema })
// An external adapter may provide the capabilities of one installed extension, fixed for the connection's life (ADR-031).
const testInput = integrationConfigurationSchema.extend({ extensionId: z.uuid().toLowerCase().nullable().optional() })
const createInput = testInput.extend({ allowDeviceControl: z.boolean().default(true) })

export function registerIntegrationRoutes(app: FastifyInstance, pool: Pool, cursorKey: Buffer, lifecycle: ReturnType<typeof createIntegrationLifecycle>, changes: RuntimeChanges) {
  const { readPage, pageOf } = createPaging(cursorKey)

  /** The calendar-sets connection is Haku's own: the Owner changes it only through its sets. */
  async function refuseBuiltIn(integrationId: string) {
    if ((await readIntegration(pool, integrationId)).kind === 'calendar-sets') {
      throw new V1Problem(409, 'INTEGRATION_BUILT_IN', 'Conflict')
    }
  }

  app.post('/api/v1/integrations/test', { bodyLimit: 32768 }, async request => {
    await requireOwner(pool, request)
    return lifecycle.test(validate(testInput, request.body))
  })

  app.get('/api/v1/integrations', async request => {
    const owner = await requireOwner(pool, request)
    const page = readPage(`integrations:${owner.id}`, request)
    const items = await listIntegrations(pool, page.after, page.count)
    return pageOf(page, items.map(item => ({ ...item, rejectedReports: lifecycle.rejectedReports(item.id) })))
  })

  app.post('/api/v1/integrations', { bodyLimit: 32768 }, async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { allowDeviceControl, ...configuration } = validate(createInput, request.body)
    const created = await lifecycle.create(configuration, humanAudit(owner, request.id), allowDeviceControl)
    return reply.code(201).send(created)
  })

  app.get('/api/v1/integrations/:integrationId', async request => {
    await requireOwner(pool, request)
    const { integrationId } = validate(params, request.params)
    return {
      ...await readIntegration(pool, integrationId),
      rejectedReports: lifecycle.rejectedReports(integrationId),
      sensorsOmitted: lifecycle.sensorsOmitted(integrationId),
    }
  })

  app.put('/api/v1/integrations/:integrationId', { bodyLimit: 32768 }, async request => {
    const owner = await requireOwner(pool, request)
    const { integrationId } = validate(params, request.params)
    await refuseBuiltIn(integrationId)
    return lifecycle.update(integrationId, validate(integrationConfigurationSchema, request.body), humanAudit(owner, request.id))
  })

  app.put('/api/v1/integrations/:integrationId/credential', { bodyLimit: 32768 }, async request => {
    const owner = await requireOwner(pool, request)
    const { integrationId } = validate(params, request.params)
    await refuseBuiltIn(integrationId)
    const { credential } = validate(credentialInput, request.body)
    return lifecycle.rotate(integrationId, credential, humanAudit(owner, request.id))
  })

  app.put('/api/v1/integrations/:integrationId/enabled', { bodyLimit: 4096 }, async request => {
    const owner = await requireOwner(pool, request)
    const { integrationId } = validate(params, request.params)
    await refuseBuiltIn(integrationId)
    const { enabled } = validate(enabledInput, request.body)
    return lifecycle.setEnabled(integrationId, enabled, humanAudit(owner, request.id))
  })

  app.post('/api/v1/integrations/:integrationId/reconnect', { bodyLimit: 4096 }, async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { integrationId } = validate(params, request.params)
    await lifecycle.reconnect(integrationId, humanAudit(owner, request.id))
    return reply.code(202).send()
  })

  app.get('/api/v1/integrations/:integrationId/write-impact', async request => {
    const owner = await requireOwner(pool, request)
    const { integrationId } = validate(params, request.params)
    const page = readPage(`write-impact:${owner.id}:${integrationId}`, request)
    page.count = Math.min(page.count, 11)
    return pageOf(page, await listIntegrationWriteImpact(pool, integrationId, page.after, page.count))
  })

  app.put('/api/v1/integrations/:integrationId/write-policy', { bodyLimit: 4096 }, async request => {
    const owner = await requireOwner(pool, request)
    const { integrationId } = validate(params, request.params)
    await refuseBuiltIn(integrationId)
    const { allowDeviceControl } = validate(writePolicyInput, request.body)
    const integration = await auditedChange(pool, humanAudit(owner, request.id),
      allowDeviceControl ? 'integration.write.enable' : 'integration.write.disable', [integrationId],
      db => setIntegrationWritePolicy(db, integrationId, allowDeviceControl))
    changes.emit('integration', integrationId)
    return integration
  })

  app.get('/api/v1/integrations/:integrationId/impact', async request => {
    await requireOwner(pool, request)
    const { integrationId } = validate(params, request.params)
    return readIntegrationImpact(pool, integrationId)
  })

  app.delete('/api/v1/integrations/:integrationId', async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { integrationId } = validate(params, request.params)
    await refuseBuiltIn(integrationId)
    await lifecycle.retire(integrationId, humanAudit(owner, request.id))
    return reply.code(204).send()
  })

  app.get('/api/v1/calendar-sets', async request => {
    await requireOwner(pool, request)
    return { items: await lifecycle.calendarSets.list() }
  })

  app.get('/api/v1/calendar-sets/sources', async request => {
    await requireOwner(pool, request)
    return { items: await lifecycle.calendarSets.sources() }
  })

  app.post('/api/v1/calendar-sets', { bodyLimit: 8192 }, async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const id = await lifecycle.calendarSets.save(validate(calendarSetInput, request.body), humanAudit(owner, request.id))
    return reply.code(201).send({ id })
  })

  app.put('/api/v1/calendar-sets/:setId', { bodyLimit: 8192 }, async request => {
    const owner = await requireOwner(pool, request)
    const { setId } = validate(setParams, request.params)
    return { id: await lifecycle.calendarSets.save(validate(calendarSetInput, request.body), humanAudit(owner, request.id), setId) }
  })

  app.delete('/api/v1/calendar-sets/:setId', async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { setId } = validate(setParams, request.params)
    await lifecycle.calendarSets.remove(setId, humanAudit(owner, request.id))
    return reply.code(204).send()
  })
}
