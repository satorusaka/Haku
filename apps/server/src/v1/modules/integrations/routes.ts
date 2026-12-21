import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { createPaging, validate } from '../../http.ts'
import { V1Problem } from '../../problem.ts'
import { requireOwner } from '../identity/http.ts'
import { auditedChange, humanAudit } from '../operations/audit.ts'
import type { RuntimeChanges } from '../runtime/changes.ts'
import { listIntegrationWriteImpact, setIntegrationWritePolicy } from './write-policy.ts'
import { adapterSettingsInputSchema, addressSuitsProvider, integrationConfigurationFields, integrationCredentialSchema, integrationUpdateSchema } from './catalog.ts'
import { readSettingsDeclaration } from './adapter-context.ts'
import type { createIntegrationLifecycle } from './lifecycle.ts'
import { listIntegrations, readIntegration, readIntegrationConfiguration, readIntegrationImpact } from './lifecycle-store.ts'

const params = z.strictObject({ integrationId: z.uuid().toLowerCase() })
const writePolicyInput = z.strictObject({ allowDeviceControl: z.boolean() })
const enabledInput = z.strictObject({ enabled: z.boolean() })
const runtimeLocationInput = z.strictObject({ approximate: z.boolean() })
// The integration's Settings tab (doc 12): settings to save, and a search for a list setting with the unsaved plain values.
const settingsInput = z.strictObject({ settings: adapterSettingsInputSchema })
const settingParams = params.extend({ key: z.string().regex(/^[a-z][A-Za-z0-9]{0,31}$/) })
const settingSearchInput = z.strictObject({ query: z.string().max(100), settings: adapterSettingsInputSchema.default({}) })
// An origin is https://host:port exactly, as Studio shows it for a refused certificate.
const runtimeCertificateInput = z.strictObject({
  origin: z.string().max(300).refine(value => {
    const url = URL.parse(value)
    return url?.protocol === 'https:' && `${url.protocol}//${url.host}` === value
  }),
  fingerprint: z.string().regex(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/).nullable(),
})
// Providers add their own parameters to the callback, such as Google's scope and authuser, so unknown ones are ignored.
const oauthCallbackQuery = z.object({
  state: z.string().min(1).max(200),
  code: z.string().min(1).max(4096).optional(),
  error: z.string().max(200).optional(),
})
const addressTestInput = z.union([
  z.strictObject({
    extensionId: z.uuid().toLowerCase(),
    key: z.string().regex(/^[a-z][A-Za-z0-9]{0,31}$/),
    value: z.string().min(1).max(512),
  }),
  z.strictObject({ kind: z.enum(['home-assistant', 'adapter']), endpoint: z.string().min(1).max(2048) }),
])
// Sign in with Home Assistant: a new connection at this address, or a connection to sign in again (at a new address too).
const homeAssistantSignInInput = z.strictObject({
  endpoint: z.string().min(1).max(2048),
  name: integrationConfigurationFields.shape.name.optional(),
  integrationId: z.uuid().toLowerCase().optional(),
  allowDeviceControl: z.boolean().default(true),
})
const credentialInput = z.strictObject({ credential: integrationCredentialSchema })
// An extension or adapter connection provides the capabilities of one installed extension, fixed for its life (ADR-031).
const testFields = integrationConfigurationFields.extend({
  extensionId: z.uuid().toLowerCase().nullable().optional(), settings: adapterSettingsInputSchema.optional(),
})
const addressCheck = { path: ['endpoint'], message: 'This address does not suit the integration kind.' }
const testInput = testFields.refine(addressSuitsProvider, addressCheck)
// A connection added without a name is named after its provider (see defaultConnectionName).
const createInput = testFields.extend({ name: testFields.shape.name.optional(), allowDeviceControl: z.boolean().default(true) })
  .refine(addressSuitsProvider, addressCheck)
// Extension code runs on this server, so its connection has no token to enter. The stored placeholder is never sent anywhere.
const runtimeCredential = 'haku-runtime'
function withRuntimeCredential(body: unknown) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return body
  const { kind, credential } = body as { kind?: unknown; credential?: unknown }
  return kind === 'extension' && credential === undefined ? { ...body, credential: runtimeCredential } : body
}

export function registerIntegrationRoutes(
  app: FastifyInstance, pool: Pool, cursorKey: Buffer, lifecycle: ReturnType<typeof createIntegrationLifecycle>, changes: RuntimeChanges, origin: string,
) {
  const { readPage, pageOf } = createPaging(cursorKey)

  app.post('/api/v1/integrations/test', { bodyLimit: 32768 }, async request => {
    await requireOwner(pool, request)
    return lifecycle.test(validate(testInput, withRuntimeCredential(request.body)))
  })

  app.post('/api/v1/integrations/address-test', { bodyLimit: 4096 }, async request => {
    await requireOwner(pool, request)
    const input = validate(addressTestInput, request.body)
    return 'kind' in input ? lifecycle.testEndpoint(input.kind, input.endpoint) : lifecycle.testAddress(input.extensionId, input.key, input.value)
  })

  app.get('/api/v1/integrations', async request => {
    const owner = await requireOwner(pool, request)
    const page = readPage(`integrations:${owner.id}`, request)
    const items = await listIntegrations(pool, page.after, page.count)
    return pageOf(page, items.map(item => ({ ...item, rejectedReports: lifecycle.rejectedReports(item.id) })))
  })

  app.post('/api/v1/integrations', { bodyLimit: 32768 }, async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { allowDeviceControl, ...configuration } = validate(createInput, withRuntimeCredential(request.body))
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
    return lifecycle.update(integrationId, validate(integrationUpdateSchema, request.body), humanAudit(owner, request.id))
  })

  // The endpoint stays out of integration summaries and diagnostics; the Owner reads it here to edit the connection.
  app.get('/api/v1/integrations/:integrationId/connection', async request => {
    await requireOwner(pool, request)
    const { integrationId } = validate(params, request.params)
    const current = await readIntegrationConfiguration(pool, integrationId)
    // The linked extension's adapter settings: plain values to edit, and only whether each secret one is set.
    const declared = (await readSettingsDeclaration(pool, current.kind, current.extensionId))?.settings ?? []
    const stored: Record<string, string> = current.settingsEnvelope ? lifecycle.openSettings(integrationId, current.settingsEnvelope) : {}
    const settings = declared.length ? Object.fromEntries(declared.map(setting =>
      [setting.key, setting.secret ? { set: Boolean(stored[setting.key]) } : { value: stored[setting.key] ?? null }])) : undefined
    // A Home Assistant connection says whether it signed in or uses a long-lived token, never the credential itself.
    const signIn = current.kind === 'home-assistant' ? { signedIn: lifecycle.homeAssistantSignedIn(integrationId, current.secretEnvelope) } : {}
    return { id: integrationId, name: current.name, kind: current.kind, endpoint: current.endpoint, ...signIn, ...(settings ? { settings } : {}) }
  })

  // Diagnostics for a connection that runs an extension's code on this server (HAK-207). Owner-only: logs are the module's own.
  app.get('/api/v1/integrations/:integrationId/runtime', async request => {
    await requireOwner(pool, request)
    const { integrationId } = validate(params, request.params)
    const current = await readIntegrationConfiguration(pool, integrationId)
    if (current.kind !== 'extension') throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
    const [status, location] = await Promise.all([lifecycle.runtimeStatus(integrationId), lifecycle.runtimeLocation(integrationId)])
    if (!location) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
    const trusted = Object.entries(await lifecycle.runtimeCertificates(integrationId)).map(([at, fingerprint]) => ({ origin: at, fingerprint }))
    const declared = await lifecycle.runtimeOAuth(integrationId, origin)
    // The running module knows whether the provider ended the sign-in; the database knows when it isn't running.
    const oauth = declared ? { ...declared, signedIn: status?.oauth?.signedIn ?? declared.signedIn, problem: status?.oauth?.problem ?? null } : null
    return status
      ? { running: true, ...status, location, trustedCertificates: trusted, oauth }
      : { running: false, location, trustedCertificates: trusted, oauth }
  })

  // OAuth sign-in for extension code (HAK-212). Studio asks for the provider's URL and sends the Owner there; the
  // provider sends them back to the callback, which saves the tokens and returns them to the connection's page.
  app.post('/api/v1/integrations/:integrationId/runtime/oauth', async request => {
    const owner = await requireOwner(pool, request)
    const { integrationId } = validate(params, request.params)
    return lifecycle.startRuntimeOAuth(integrationId, owner.id, origin)
  })
  app.delete('/api/v1/integrations/:integrationId/runtime/oauth', async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { integrationId } = validate(params, request.params)
    await lifecycle.signOutRuntimeOAuth(integrationId, humanAudit(owner, request.id))
    return reply.code(204).send()
  })
  app.get('/api/v1/integrations/runtime/oauth/callback', async (request, reply) => {
    const query = validate(oauthCallbackQuery, request.query)
    let owner
    try { owner = await requireOwner(pool, request) }
    catch { return reply.redirect('/studio/?oauth=signed-out', 303) }
    try {
      const id = await lifecycle.finishRuntimeOAuth(query.state, query.code ?? null, query.error ?? null, owner.id, humanAudit(owner, request.id))
      return reply.redirect(`/studio/integrations/${id}?oauth=signed-in`, 303)
    } catch (error) {
      if (!(error instanceof V1Problem)) throw error
      const { integrationId: id, providerError } = error as { integrationId?: string; providerError?: string }
      const query = new URLSearchParams({ oauth: error.code, ...(providerError ? { providerError } : {}) })
      return reply.redirect(id ? `/studio/integrations/${id}?${query}` : `/studio/integrations?${query}`, 303)
    }
  })

  // Sign in with Home Assistant. Studio asks for the login page on the Owner's Home Assistant and sends them there; Home
  // Assistant sends them back to the callback, which keeps the sign-in and returns them to the connection's page.
  app.post('/api/v1/integrations/home-assistant/sign-in', { bodyLimit: 8192 }, async request => {
    const owner = await requireOwner(pool, request)
    const input = validate(homeAssistantSignInInput, request.body)
    return lifecycle.startHomeAssistantSignIn({ ...input, endpoint: input.endpoint.trim() }, owner.id, origin)
  })
  app.get('/api/v1/integrations/home-assistant/oauth/callback', async (request, reply) => {
    const query = validate(oauthCallbackQuery, request.query)
    let owner
    try { owner = await requireOwner(pool, request) }
    catch { return reply.redirect('/studio/?oauth=signed-out', 303) }
    try {
      const id = await lifecycle.finishHomeAssistantSignIn(query.state, query.code ?? null, query.error ?? null, owner.id, origin, humanAudit(owner, request.id))
      return reply.redirect(`/studio/integrations/${id}?homeAssistant=signed-in`, 303)
    } catch (error) {
      if (!(error instanceof V1Problem)) throw error
      const { integrationId: id, providerError } = error as { integrationId?: string; providerError?: string }
      const testResult = error.details?.testResult
      const outcome = new URLSearchParams({ homeAssistant: error.code, ...providerError ? { providerError } : {}, ...testResult ? { testResult } : {} })
      return reply.redirect(id ? `/studio/integrations/${id}?${outcome}` : `/studio/integrations/new?${outcome}`, 303)
    }
  })

  // Trust, or forget, a local device's self-signed certificate for a connection that runs extension code (HAK-207).
  app.put('/api/v1/integrations/:integrationId/runtime/certificates', { bodyLimit: 4096 }, async request => {
    const owner = await requireOwner(pool, request)
    const { integrationId } = validate(params, request.params)
    const { origin, fingerprint } = validate(runtimeCertificateInput, request.body)
    if (!await lifecycle.runtimeLocation(integrationId)) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
    await lifecycle.setRuntimeCertificate(integrationId, origin, fingerprint, humanAudit(owner, request.id))
    return { items: Object.entries(await lifecycle.runtimeCertificates(integrationId)).map(([key, value]) => ({ origin: key, fingerprint: value })) }
  })

  // The Owner may give a module that asks for a precise location only an approximate one (about 1 km) (ADR-041, HAK-207).
  app.put('/api/v1/integrations/:integrationId/runtime/location', { bodyLimit: 4096 }, async request => {
    const owner = await requireOwner(pool, request)
    const { integrationId } = validate(params, request.params)
    const { approximate } = validate(runtimeLocationInput, request.body)
    if (!await lifecycle.runtimeLocation(integrationId)) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
    await lifecycle.setRuntimeLocation(integrationId, approximate, humanAudit(owner, request.id))
    return lifecycle.runtimeLocation(integrationId)
  })

  app.put('/api/v1/integrations/:integrationId/settings', { bodyLimit: 131072 }, async request => {
    const owner = await requireOwner(pool, request)
    const { integrationId } = validate(params, request.params)
    const { settings } = validate(settingsInput, request.body)
    return lifecycle.updateSettings(integrationId, settings, humanAudit(owner, request.id))
  })

  app.post('/api/v1/integrations/:integrationId/settings/:key/options', { bodyLimit: 131072 }, async request => {
    await requireOwner(pool, request)
    const { integrationId, key } = validate(settingParams, request.params)
    const { query, settings } = validate(settingSearchInput, request.body)
    return lifecycle.searchSettingOptions(integrationId, key, query.trim(), settings)
  })

  app.put('/api/v1/integrations/:integrationId/credential', { bodyLimit: 32768 }, async request => {
    const owner = await requireOwner(pool, request)
    const { integrationId } = validate(params, request.params)
    const { credential } = validate(credentialInput, request.body)
    return lifecycle.rotate(integrationId, credential, humanAudit(owner, request.id))
  })

  app.put('/api/v1/integrations/:integrationId/enabled', { bodyLimit: 4096 }, async request => {
    const owner = await requireOwner(pool, request)
    const { integrationId } = validate(params, request.params)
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
    await lifecycle.retire(integrationId, humanAudit(owner, request.id))
    return reply.code(204).send()
  })

}
