import type { FastifyInstance } from 'fastify'
import type { Pool } from 'pg'
import { z } from 'zod'
import { providerMaxResources, shownAddressAccounts, shownAddresses } from '@haku/contracts'
import { originOf } from '../../address.ts'
import { inV1Transaction } from '../../database.ts'
import { createPaging, validate } from '../../http.ts'
import { V1Problem } from '../../problem.ts'
import { requireOwner } from '../identity/http.ts'
import { auditedChange, humanAudit } from '../operations/audit.ts'
import type { RuntimeChanges } from '../runtime/changes.ts'
import { createReplacements } from '../displays/replacement.ts'
import { listProviders } from './provider-list.ts'
import { runtimeCredential } from './providers.ts'
import { listIntegrationWriteImpact, setIntegrationWritePolicy } from './write-policy.ts'
import { connectionSettingsInputSchema, integrationConfigurationFields, integrationCredentialSchema, integrationUpdateSchema } from './catalog.ts'
import { readSettingsDeclaration } from './connection-context.ts'
import { setupFinished } from '../identity/bootstrap.ts'
import type { createIntegrationLifecycle } from './lifecycle.ts'
import { listIntegrations, readIntegration, readIntegrationConfiguration, readIntegrationImpact } from './lifecycle-store.ts'

const params = z.strictObject({ integrationId: z.uuid().toLowerCase() })
const writePolicyInput = z.strictObject({ allowDeviceControl: z.boolean() })
const enabledInput = z.strictObject({ enabled: z.boolean() })
const runtimeLocationInput = z.strictObject({ approximate: z.boolean() })
// The integration's Settings tab (doc 12): settings to save, and a search for a list setting with the unsaved plain values.
const settingsInput = z.strictObject({ settings: connectionSettingsInputSchema })
const settingParams = params.extend({ key: z.string().regex(/^[a-z][A-Za-z0-9]{0,31}$/) })
const settingSearchInput = z.strictObject({ query: z.string().trim().max(100).optional(), form: settingParams.shape.key.optional(), field: settingParams.shape.key.optional(), fields: connectionSettingsInputSchema.optional(), settings: connectionSettingsInputSchema.default({}) })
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
const addressCheckInput = z.strictObject({ extensionId: z.uuid().toLowerCase(), key: z.string().regex(/^[a-z][A-Za-z0-9]{0,31}$/), url: z.string().min(1).max(2000) })
const settingKey = z.string().regex(/^[a-z][A-Za-z0-9]{0,31}$/)
// Signing in to a calendar server (HAK-557): a new one, or a saved account by its id, with a new password to try.
const addressAccountInput = z.union([
  z.strictObject({ extensionId: z.uuid().toLowerCase(), key: settingKey, url: z.string().min(1).max(2000), username: z.string().min(1).max(254), password: z.string().min(1).max(256) }),
  z.strictObject({ integrationId: z.uuid().toLowerCase(), key: settingKey, account: z.string().regex(/^[a-z0-9]{1,16}$/), password: z.string().min(1).max(256).optional() }),
])
const addressTestInput = z.union([
  z.strictObject({
    extensionId: z.uuid().toLowerCase(),
    key: z.string().regex(/^[a-z][A-Za-z0-9]{0,31}$/),
    value: z.string().min(1).max(512),
  }),
  // An extension that signs in at the address.
  z.strictObject({ extensionId: z.uuid().toLowerCase(), endpoint: z.string().min(1).max(2048) }),
])
// Signing in at an address as a new connection there. Other providers sign in once their connection exists.
const newSignInInput = z.strictObject({
  extensionId: z.uuid().toLowerCase(),
  endpoint: z.string().min(1).max(2048),
  name: integrationConfigurationFields.shape.name.optional(),
  allowDeviceControl: z.boolean().default(true),
})
// Signing a connection in again; one that signs in at the Owner's address may move to a new one while doing so.
const signInAgainInput = z.strictObject({
  endpoint: z.string().min(1).max(2048).optional(),
  name: integrationConfigurationFields.shape.name.optional(),
})
// Set once the Owner saw what leaves their displays with the connection.
const retireQuery = z.strictObject({ allowRemoval: z.literal('true').optional() })
// Replacing a connection (HAK-518): which resource of the new connection takes the place of which old one.
const replacementQuery = z.strictObject({ with: z.uuid().toLowerCase().optional() })
const replacementInput = z.strictObject({
  with: z.uuid().toLowerCase(),
  resources: z.array(z.strictObject({ from: z.uuid().toLowerCase(), to: z.uuid().toLowerCase() })).min(1).max(providerMaxResources)
    .refine(items => new Set(items.map(item => item.from)).size === items.length, 'Replace each resource once.'),
})
const undoParams = z.strictObject({ replacementId: z.uuid().toLowerCase() })
const credentialInput = z.strictObject({ credential: integrationCredentialSchema })
// An extension connection provides the capabilities of one installed extension, fixed for its life (ADR-031).
const testInput = integrationConfigurationFields.extend({
  extensionId: z.uuid().toLowerCase().nullable().optional(), settings: connectionSettingsInputSchema.optional(),
})
// A connection added without a name is named after its provider (see defaultConnectionName).
const createInput = testInput.extend({ name: testInput.shape.name.optional(), allowDeviceControl: z.boolean().default(true) })
// Extension code runs on this server, so its connection has no token to enter. The stored placeholder is never sent anywhere.
function withRuntimeCredential(body: unknown) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return body
  return (body as { credential?: unknown }).credential === undefined ? { ...body, credential: runtimeCredential } : body
}

export function registerIntegrationRoutes(
  app: FastifyInstance, pool: Pool, cursorKey: Buffer, lifecycle: ReturnType<typeof createIntegrationLifecycle>, changes: RuntimeChanges,
) {
  const { readPage, pageOf } = createPaging(cursorKey)
  const replacements = createReplacements(pool, displayIds => { for (const id of displayIds) changes.emit('display', id) })

  app.post('/api/v1/integrations/test', { bodyLimit: 32768 }, async request => {
    await requireOwner(pool, request)
    return lifecycle.test(validate(testInput, withRuntimeCredential(request.body)))
  })

  app.post('/api/v1/integrations/address-test', { bodyLimit: 4096 }, async request => {
    await requireOwner(pool, request)
    const input = validate(addressTestInput, request.body)
    return 'endpoint' in input ? lifecycle.testSignInAddress(input.extensionId, input.endpoint) : lifecycle.testAddress(input.extensionId, input.key, input.value)
  })

  // Everything the Owner can connect, for Add integration and the connection's pages (HAK-517).
  app.get('/api/v1/integration-providers', async request => {
    await requireOwner(pool, request)
    return { items: await listProviders(pool) }
  })

  app.get('/api/v1/integrations', async request => {
    const owner = await requireOwner(pool, request)
    const page = readPage(`integrations:${owner.id}`, request)
    const items = await listIntegrations(pool, page.after, page.count)
    return pageOf(page, items.map(item => ({ ...item, rejectedReports: lifecycle.rejectedReports(item.id), problem: lifecycle.problem(item) })))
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
    const integration = await readIntegration(pool, integrationId)
    return {
      ...integration,
      problem: lifecycle.problem(integration),
      rejectedReports: lifecycle.rejectedReports(integrationId),
      resourcesOmitted: lifecycle.resourcesOmitted(integrationId),
    }
  })

  app.put('/api/v1/integrations/:integrationId', { bodyLimit: 32768 }, async request => {
    const owner = await requireOwner(pool, request)
    const { integrationId } = validate(params, request.params)
    return lifecycle.update(integrationId, validate(integrationUpdateSchema, request.body), humanAudit(owner, request.id))
  })

  // What a link the Owner pasted for an extension's list of addresses is, before saving it (HAK-554).
  app.post('/api/v1/integrations/address-check', { bodyLimit: 8192 }, async request => {
    await requireOwner(pool, request)
    const { extensionId, key, url } = validate(addressCheckInput, request.body)
    return lifecycle.checkAddress(extensionId, key, url)
  })

  // Signs in to a calendar server and lists its calendars, saving nothing (HAK-557).
  app.post('/api/v1/integrations/address-account', { bodyLimit: 8192 }, async request => {
    await requireOwner(pool, request)
    const input = validate(addressAccountInput, request.body)
    return 'account' in input ? lifecycle.checkSavedAccount(input.integrationId, input.key, input.account, input.password)
      : lifecycle.checkAccount(input.extensionId, input.key, input)
  })

  // The endpoint stays out of integration summaries and diagnostics; the Owner reads it here to edit the connection.
  app.get('/api/v1/integrations/:integrationId/connection', async request => {
    await requireOwner(pool, request)
    const { integrationId } = validate(params, request.params)
    const current = await readIntegrationConfiguration(pool, integrationId)
    // The linked extension's settings: plain values to edit, only whether each secret one is set, and links without their address.
    const address = await lifecycle.address(integrationId, current)
    const all = (await readSettingsDeclaration(pool, current.kind, current.extensionId))?.settings ?? []
    const stored: Record<string, string> = current.settingsEnvelope ? lifecycle.openSettings(integrationId, current.settingsEnvelope) : {}
    const shownList = (key: string) => {
      const refused = lifecycle.refusedAccounts(integrationId, key)
      return { value: JSON.stringify(shownAddresses(stored[key] ?? '[]')), accounts: shownAddressAccounts(stored[key] ?? '[]').map(account => ({ ...account, refused: refused.has(account.id) })) }
    }
    const declared = all.filter(setting => !address?.settings.includes(setting.key))
    const settings = declared.length ? Object.fromEntries(declared.map(setting =>
      [setting.key, setting.secret ? { set: Boolean(stored[setting.key]) }
        : setting.type === 'addresses' ? shownList(setting.key) : { value: stored[setting.key] ?? null }])) : undefined
    // A connection that signs in at an address says whether it did or uses a token, never the credential itself.
    const signIn = address ? { signedIn: address.signedIn } : {}
    return { id: integrationId, name: current.name, kind: current.kind, endpoint: address?.endpoint ?? current.endpoint, ...signIn, ...(settings ? { settings } : {}) }
  })

  // Diagnostics for a connection that runs an extension's code on this server (HAK-207). Owner-only: logs are the module's own.
  app.get('/api/v1/integrations/:integrationId/runtime', async request => {
    await requireOwner(pool, request)
    const { integrationId } = validate(params, request.params)
    const [status, location] = await Promise.all([lifecycle.runtimeStatus(integrationId), lifecycle.runtimeLocation(integrationId)])
    if (!location) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
    const trusted = Object.entries(await lifecycle.runtimeCertificates(integrationId)).map(([at, fingerprint]) => ({ origin: at, fingerprint }))
    const restarts = lifecycle.restarts(integrationId)
    return status ? { running: true, ...status, restarts, location, trustedCertificates: trusted } : { running: false, restarts, location, trustedCertificates: trusted }
  })

  // What the Owner approved for a connection (HAK-511).
  app.get('/api/v1/integrations/:integrationId/access', async request => {
    await requireOwner(pool, request)
    const { integrationId } = validate(params, request.params)
    return lifecycle.access(integrationId)
  })

  // The one sign-in for every provider (HAK-510). Studio reads how a connection signs in, starts a sign-in (the
  // provider's page, or a code to enter on the provider's site), and revokes it. Providers send the Owner back to
  // the one callback, which keeps the result and returns them to the connection's page.
  app.post('/api/v1/integrations/sign-in', { bodyLimit: 8192 }, async request => {
    const owner = await requireOwner(pool, request)
    const input = validate(newSignInInput, request.body)
    return lifecycle.startAddressSignIn({ ...input, endpoint: input.endpoint.trim() }, owner.id, originOf(request))
  })
  app.get('/api/v1/integrations/:integrationId/sign-in', async request => {
    await requireOwner(pool, request)
    const { integrationId } = validate(params, request.params)
    return { signIn: await lifecycle.signIn(integrationId, originOf(request)) }
  })
  app.post('/api/v1/integrations/:integrationId/sign-in', { bodyLimit: 8192 }, async request => {
    const owner = await requireOwner(pool, request)
    const { integrationId } = validate(params, request.params)
    const input = validate(signInAgainInput, request.body ?? {})
    return lifecycle.startSignIn(integrationId, { ...input, endpoint: input.endpoint?.trim() }, owner.id, originOf(request), humanAudit(owner, request.id))
  })
  app.delete('/api/v1/integrations/:integrationId/sign-in', async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { integrationId } = validate(params, request.params)
    await lifecycle.revokeSignIn(integrationId, humanAudit(owner, request.id))
    return reply.code(204).send()
  })
  app.get('/api/v1/integrations/sign-in/callback', async (request, reply) => {
    const query = validate(oauthCallbackQuery, request.query)
    let owner
    try { owner = await requireOwner(pool, request) }
    catch { return reply.redirect('/studio/?signIn=signed-out', 303) }
    try {
      const { id } = await lifecycle.finishSignIn(query.state, query.code ?? null, query.error ?? null, owner.id, originOf(request), humanAudit(owner, request.id))
      return reply.redirect(`/studio/${await setupFinished(pool) ? `integrations/${id}` : 'setup'}?signIn=signed-in`, 303)
    } catch (error) {
      if (!(error instanceof V1Problem)) throw error
      const { integrationId: id, providerError, strategy } = error as { integrationId?: string; providerError?: string; strategy?: string }
      const testResult = error.details?.testResult
      const outcome = new URLSearchParams({ signIn: error.code, ...providerError ? { providerError } : {}, ...testResult ? { testResult } : {} })
      // A new connection that didn't sign in goes back to adding one, with the address kept in Studio.
      // During first-time setup, the Owner goes back to its integrations step.
      const to = !await setupFinished(pool) ? '/studio/setup' : id ? `/studio/integrations/${id}` : strategy && strategy !== 'oauth' ? '/studio/integrations/new' : '/studio/integrations'
      return reply.redirect(`${to}?${outcome}`, 303)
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
    const { settings, ...asked } = validate(settingSearchInput, request.body)
    return lifecycle.searchSettingOptions(integrationId, key, asked, settings)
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
    return inV1Transaction(pool, db => readIntegrationImpact(db, integrationId))
  })

  app.get('/api/v1/integrations/:integrationId/replacement', async request => {
    await requireOwner(pool, request)
    const { integrationId } = validate(params, request.params)
    return replacements.plan(integrationId, validate(replacementQuery, request.query).with ?? null)
  })

  app.post('/api/v1/integrations/:integrationId/replacement', { bodyLimit: 262144 }, async request => {
    const owner = await requireOwner(pool, request)
    const { integrationId } = validate(params, request.params)
    const input = validate(replacementInput, request.body)
    return replacements.replace(integrationId, input.with, input.resources, owner.id, humanAudit(owner, request.id))
  })

  app.post('/api/v1/integration-replacements/:replacementId/undo', { bodyLimit: 1024 }, async request => {
    const owner = await requireOwner(pool, request)
    const { replacementId } = validate(undoParams, request.params)
    return replacements.undo(replacementId, owner.id, humanAudit(owner, request.id))
  })

  app.delete('/api/v1/integrations/:integrationId', async (request, reply) => {
    const owner = await requireOwner(pool, request)
    const { integrationId } = validate(params, request.params)
    const { allowRemoval } = validate(retireQuery, request.query)
    const displayIds = await lifecycle.retire(integrationId, humanAudit(owner, request.id), allowRemoval === 'true')
    replacements.forget(integrationId)
    for (const id of displayIds) changes.emit('display', id)
    return reply.code(204).send()
  })

}
