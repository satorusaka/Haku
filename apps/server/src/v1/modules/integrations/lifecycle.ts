import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { v2StandardCapabilities } from '@haku/contracts'
import type { AdapterV1Invocation, V2CapabilityRegistry } from '@haku/contracts'
import type { Pool } from 'pg'
import { inV1Transaction } from '../../database.ts'
import { V1Problem } from '../../problem.ts'
import { auditedChange, recordAudit } from '../operations/audit.ts'
import type { AuditActor } from '../operations/audit.ts'
import { connectionCapabilities } from '../extensions/capabilities.ts'
import { getExtension, getExtensionRelease, lockExtensions } from '../extensions/store.ts'
import { adapterContext, readActiveManifest, readAdapterDeclaration, readHouseholdForAdapters, readRuntimeModule, resolveAdapterSettings } from './adapter-context.ts'
import type { AdapterContext } from './external-session.ts'
import { AdapterProtocolError } from './adapter-ingress.ts'
import { AdapterEndpointError, resolveAdapterEndpoint } from './adapter-socket.ts'
import { activeCatalogIdentities, applyResourceChanges, beginCatalogConnection, replaceResourceCatalog } from './catalog.ts'
import type { ExternalEnrollment, IntegrationConfiguration, IntegrationUpdate } from './catalog.ts'
import { integrationCredentialCipher } from './credentials.ts'
import { connectExternalAdapter } from './external-session.ts'
import type { RuntimeModuleDefinition } from './runtime/registry.ts'
import type { AdapterSessionUpdate } from './external-session.ts'
import { connectHomeAssistant } from './home-assistant-session.ts'
import {
  HomeAssistantSignInRejected, homeAssistantAuthorizeUrl, homeAssistantClientId, homeAssistantOAuthCredential, homeAssistantRedirectUri,
  readHomeAssistantCredential, requestHomeAssistantTokens, revokeHomeAssistantSignIn,
} from './home-assistant-oauth.ts'
import { isRuntimeEndpoint } from './runtime/registry.ts'
import { connectRuntimeModule } from './runtime/session.ts'
import type { RuntimeOptions, RuntimeStatus } from './runtime/session.ts'
import { createRuntimeStore } from './runtime/store.ts'
import { createBroker } from './runtime/broker.ts'
import { testDeviceAddress } from './runtime/address-test.ts'
import { testEndpoint } from './endpoint-test.ts'
import { defaultRunnerLimits } from './runtime/protocol.ts'
import {
  createIntegration, readIntegration, readIntegrationConfiguration, recordIntegrationStatus, renameIntegration, replaceIntegrationConfiguration,
  requestIntegrationReconnect, resetIntegrations, retireIntegration, setIntegrationEnabled,
} from './lifecycle-store.ts'
import type { Status } from './lifecycle-store.ts'
import { createJsonConnectorTransport } from './json-connector.ts'
import type { JsonConnectionInput } from './json-connector.ts'
import { createObservationCache } from './observations.ts'
import { setIntegrationWritePolicy } from './write-policy.ts'
import type { CatalogResourceIdentity } from './observations.ts'

type SocketOptions = Parameters<typeof connectExternalAdapter>[2] & RuntimeOptions
/** A connection's session. Home Assistant also fetches media artwork (HAK-132). */
type Session = Awaited<ReturnType<typeof connectExternalAdapter>> & {
  fetchArtwork?: (key: string, reference: string, signal: AbortSignal) => Promise<Buffer | undefined>
  /** Live diagnostics for an extension runtime module (HAK-207). */
  status?: () => Promise<RuntimeStatus>
}
type InvocationOutcome = Extract<AdapterSessionUpdate, { type: 'result' }>['outcome'] | 'unavailable'
type Connected = {
  generation: string
  session: Session
  pending: Map<string, (outcome: InvocationOutcome) => void>
}
type Worker = { interrupted: boolean; wake?: AbortController; done?: Promise<void> }
type Probe = { capabilities: string[] } & (
  { result: 'ready'; providerInstanceId: string; providerName?: string }
  | { result: 'unreachable' | 'invalidCredentials' | 'incompatible' }
)
const maximumProbes = 2
/** A Sign in with Home Assistant waiting for the Owner to come back: a new connection, or one to sign in again. */
export type HomeAssistantSignIn = { endpoint: string; name?: string; integrationId?: string; allowDeviceControl: boolean }
/** A token the Owner typed can't pass for a stored sign-in. */
function typedCredential(kind: string, credential: string) {
  if (kind === 'home-assistant' && readHomeAssistantCredential(credential).type !== 'token') {
    throw new V1Problem(400, 'INVALID_INPUT', 'Bad Request')
  }
  return credential
}
const probeDeadlineMs = 8000

function failure(error: unknown): 'offline' | 'incompatible' | 'invalidCredentials' {
  // A Home Assistant sign-in that was revoked or expired needs the Owner to sign in again.
  if (error instanceof HomeAssistantSignInRejected) return 'invalidCredentials'
  return error instanceof AdapterEndpointError && error.reason !== 'unreachable' ? 'incompatible' : 'offline'
}

/** An external connection whose endpoint names a registered runtime module runs it in the sandbox instead (ADR-041). */
function connectExternal(
  connection: Parameters<typeof connectExternalAdapter>[0], onUpdate: Parameters<typeof connectExternalAdapter>[1], options?: SocketOptions,
) {
  return isRuntimeEndpoint(connection.endpoint)
    ? connectRuntimeModule(connection, onUpdate, options)
    : connectExternalAdapter(connection, onUpdate, options)
}

function adapterFor(kind: IntegrationConfiguration['kind']) {
  return kind === 'external' ? connectExternal : connectHomeAssistant
}

export function createIntegrationLifecycle(
  pool: Pool, key: Buffer, socketOptions?: SocketOptions, reportFailure = () => {},
) {
  const cipher = integrationCredentialCipher(key)
  const runtimeStore = createRuntimeStore(pool, key)
  const observations = createObservationCache()
  const json = createJsonConnectorTransport(socketOptions)
  const listeners = new Set<(integrationId: string) => void>()
  const workers = new Map<string, Worker>()
  const connected = new Map<string, Connected>()
  const probes = new Set<Promise<Probe>>()
  let addressTests = 0
  const closing = new AbortController()
  // Reports and events dropped for not matching their capability's schema, per connection, since the server started.
  const rejected = new Map<string, number>()
  const omittedSensors = new Map<string, number>()
  // The household location adapters last heard about, to reconnect them only when it changes.
  let lastHousehold: string | undefined
  // OAuth sign-ins started in Studio and not yet finished, by state (HAK-212). In memory: a restart just means signing in again.
  const signIns = new Map<string, { integrationId: string; ownerId: string; verifier: string; redirectUri: string; expiresAt: number }>()
  const signInMs = 10 * 60_000
  // Sign in with Home Assistant, started in Studio and not yet back: the address and what to do with the sign-in.
  const homeAssistantSignIns = new Map<string, HomeAssistantSignIn & { ownerId: string; verifier: string; expiresAt: number }>()

  /** A runtime connection's module definition and the Owner's settings for it, or undefined for any other connection. */
  async function runtimeConnection(id: string) {
    const { rows: [row] } = await pool.query<{ endpoint: string; extensionId: string | null; settingsEnvelope: string | null; certificates: Record<string, string> | null }>(`
      SELECT endpoint, extension_id AS "extensionId", settings_envelope AS "settingsEnvelope", to_jsonb(integrations) -> 'runtime_certificates' AS certificates
      FROM haku_v1.integrations WHERE id = $1 AND kind = 'external' AND retired_at IS NULL
    `, [id])
    if (!row || !isRuntimeEndpoint(row.endpoint)) return undefined
    const name = URL.parse(row.endpoint)?.hostname ?? ''
    const definition = await readRuntimeModule(pool, row.endpoint, row.extensionId) ?? socketOptions?.runtimeModules?.get(name)
    if (!definition) return undefined
    const values = row.settingsEnvelope ? JSON.parse(cipher.open(id, row.settingsEnvelope, 'settings')) as Record<string, string> : {}
    return { definition, values, certificates: row.certificates ?? {} }
  }

  const oauthRedirectUri = (origin: string) => new URL('/api/v1/integrations/runtime/oauth/callback', origin).href

  /** Restarts a connection so its module runs again with what just changed. */
  async function restart(id: string) {
    await pool.query(`
      UPDATE haku_v1.integrations SET status = CASE WHEN enabled THEN 'connecting' ELSE status END, connection_generation = NULL, catalog_sequence = 0
      WHERE id = $1
    `, [id])
    changed(id)
    wake(id)
  }

  /** Ends a replaced or retired Home Assistant sign-in at the address it was made for. Best effort, in the background. */
  function revokeReplaced(kind: string, id: string, endpoint: string, envelope: string | null) {
    if (kind !== 'home-assistant' || !envelope) return
    let credential
    try { credential = cipher.open(id, envelope) } catch { return }
    void revokeHomeAssistantSignIn(endpoint, credential, socketOptions)
  }

  function changed(id: string) {
    for (const listener of listeners) listener(id)
  }

  async function attempt(id: string, signal: AbortSignal) {
    const stored = await inV1Transaction(pool, db => beginCatalogConnection(db, cipher, id))
    if (!stored || signal.aborted) return null
    const { generation, providerInstanceId } = stored
    changed(id)
    if (!providerInstanceId) {
      await recordIntegrationStatus(pool, id, generation, 'incompatible')
      return { status: 'incompatible', reachedBaseline: false } as const
    }
    observations.begin(id, generation)
    const capabilities = stored.kind === 'external' ? await connectionCapabilities(pool, stored.extensionId) : v2StandardCapabilities
    const context = stored.kind === 'external'
      ? await adapterContext(pool, await readAdapterDeclaration(pool, stored.extensionId), stored.settings) : undefined
    const runtimeModule = stored.kind === 'external' ? await readRuntimeModule(pool, stored.endpoint, stored.extensionId) : undefined
    const onRejected = (count: number) => { rejected.set(id, Math.min((rejected.get(id) ?? 0) + count, Number.MAX_SAFE_INTEGER)) }
    let reachedBaseline = false
    let status: Status
    const pending: Connected['pending'] = new Map()
    try {
      const onUpdate = async (update: AdapterSessionUpdate, sessionSignal: AbortSignal) => {
        if (signal.aborted || sessionSignal.aborted) throw new Error('Integration was interrupted.')
        let current = true
        let identities: CatalogResourceIdentity[] | null | undefined
        if (update.type === 'ready') {
          // The ingress keeps only the capabilities this connection may serve.
          if (update.providerInstanceId !== providerInstanceId || !update.capabilities.length) {
            throw new AdapterProtocolError('Adapter identity or capabilities do not match this integration.')
          }
        } else if (update.type === 'catalog.complete') {
          identities = await inV1Transaction(pool, async db =>
            (await replaceResourceCatalog(db, id, generation, update.seq, update.resources)) ? activeCatalogIdentities(db, id) : null)
        } else if (update.type === 'resources.changed') {
          const { upserts, retiredKeys } = update
          identities = await inV1Transaction(pool, async db =>
            (await applyResourceChanges(db, id, generation, update.seq, { upserts, retiredKeys })) ? activeCatalogIdentities(db, id) : null)
        } else if (update.type === 'observations') {
          if (observations.record(id, generation, update.observations)) changed(id)
        } else if (update.type === 'result') {
          pending.get(update.invocationId)?.(update.outcome)
        } else if (update.type === 'baseline.end') {
          current = await recordIntegrationStatus(pool, id, generation, 'ready')
          reachedBaseline = current
          if (current && !signal.aborted && !sessionSignal.aborted) observations.setConnected(id, generation, true)
          if (current) changed(id)
        }
        if (!current || identities === null) throw new Error('Integration generation was replaced.')
        if (identities && !signal.aborted && !sessionSignal.aborted) {
          if ((update.type === 'catalog.complete' || update.type === 'resources.changed') && update.sensorsOmitted !== undefined) {
            if (update.sensorsOmitted) omittedSensors.set(id, update.sensorsOmitted)
            else omittedSensors.delete(id)
          }
          observations.setCatalog(id, generation, identities)
          changed(id)
        }
      }
      let session: Session
      if (stored.kind === 'http-json') {
        if (!stored.connector) throw new AdapterProtocolError('The installed connector is unavailable.')
        const token: string | null = JSON.parse(stored.credential)
        session = json.connect({ endpoint: stored.endpoint, allowPrivateEndpoint: stored.allowPrivateEndpoint, token: token ?? undefined },
          stored.connector, providerInstanceId, generation, onUpdate)
      } else {
        const connection = { integrationId: id, ...stored, capabilities, onRejected, context, runtimeModule, persistent: true }
        session = await adapterFor(stored.kind)(connection, onUpdate, { ...socketOptions, runtimeStore })
      }
      connected.set(id, { generation, session, pending })
      if (signal.aborted) session.close()
      else signal.addEventListener('abort', session.close, { once: true })
      const outcome = await session.closed
      signal.removeEventListener('abort', session.close)
      status = outcome === 'invalidCredentials' || outcome === 'incompatible' ? outcome : 'offline'
    } catch (error) {
      status = failure(error)
    } finally {
      if (connected.get(id)?.generation === generation) connected.delete(id)
      for (const finish of pending.values()) finish('unknown')
      observations.setConnected(id, generation, false)
      changed(id)
    }
    if (!signal.aborted) await recordIntegrationStatus(pool, id, generation, status)
    return { status, reachedBaseline }
  }

  async function run(id: string, worker: Worker) {
    let retryMs = 1000
    while (!closing.signal.aborted) {
      worker.interrupted = false
      worker.wake = new AbortController()
      const signal = worker.wake.signal
      let result
      try { result = await attempt(id, signal) }
      catch {
        reportFailure()
        result = { status: 'offline', reachedBaseline: false }
      }
      if (worker.interrupted) {
        retryMs = 1000
        continue
      }
      if (!result || result.status !== 'offline' || closing.signal.aborted) return
      if (result.reachedBaseline) retryMs = 1000
      await sleep(retryMs / 2 + Math.random() * retryMs / 2, undefined, { signal }).catch(() => undefined)
      retryMs = Math.min(retryMs * 2, 30000)
    }
  }

  function wake(id: string) {
    if (closing.signal.aborted) return
    const existing = workers.get(id)
    if (existing) {
      existing.interrupted = true
      existing.wake?.abort()
      return
    }
    const worker: Worker = { interrupted: false }
    workers.set(id, worker)
    worker.done = run(id, worker).catch(reportFailure).finally(() => {
      workers.delete(id)
      if (worker.interrupted) wake(id)
    })
  }

  async function testConnection(
    input: IntegrationConfiguration, capabilities: V2CapabilityRegistry, context?: AdapterContext, runtimeModule?: RuntimeModuleDefinition,
  ): Promise<Probe> {
    const { kind, endpoint, credential } = input
    let capabilityIds: string[] = []
    let providerInstanceId: string | undefined
    let providerName: string | undefined
    let session: Session | undefined
    let timer: NodeJS.Timeout | undefined
    let resolveBaseline!: (probe: Probe) => void
    const baseline = new Promise<Probe>(resolve => { resolveBaseline = resolve })
    const stop = () => {
      resolveBaseline({ result: 'unreachable', capabilities: [] })
      session?.close()
    }
    try {
      closing.signal.addEventListener('abort', stop, { once: true })
      timer = setTimeout(stop, probeDeadlineMs)
      const connection = { endpoint, credential, integrationId: randomUUID(), generation: randomUUID(), capabilities, context, runtimeModule }
      session = await adapterFor(kind)(connection, async update => {
        if (update.type === 'ready') {
          providerInstanceId = update.providerInstanceId
          providerName = update.providerName
          capabilityIds = update.capabilities
        }
        if (update.type === 'baseline.end') {
          resolveBaseline(providerInstanceId && capabilityIds.length
            ? { result: 'ready', providerInstanceId, providerName, capabilities: capabilityIds }
            : { result: 'incompatible', capabilities: [] })
        }
      }, socketOptions)
      return await Promise.race([
        baseline,
        session.closed.then((status): Probe => ({
          result: status === 'invalidCredentials' || status === 'incompatible' ? status : 'unreachable',
          capabilities: [],
        })),
      ])
    } catch (error) {
      const reason = failure(error)
      return { result: reason === 'offline' ? 'unreachable' : reason, capabilities: [] }
    } finally {
      clearTimeout(timer)
      closing.signal.removeEventListener('abort', stop)
      if (session) {
        session.close()
        await session.closed
      }
    }
  }

  /** The capabilities a new or edited connection may serve; an extension link is only for external adapters. */
  async function enrollmentCapabilities(input: ExternalEnrollment) {
    if (!input.extensionId) return v2StandardCapabilities
    if (input.kind !== 'external') throw new V1Problem(422, 'EXTENSION_LINK_UNSUPPORTED', 'Unprocessable Content')
    await getExtension(pool, input.extensionId)
    return connectionCapabilities(pool, input.extensionId)
  }

  /** The linked extension's adapter settings with the Owner's values checked, stored ones filling in what's left out. */
  async function enrollmentSettings(input: ExternalEnrollment, stored?: Record<string, string>) {
    const declaration = input.kind === 'external' ? await readAdapterDeclaration(pool, input.extensionId) : undefined
    if (!declaration?.settings?.length && !input.settings) return { declaration, settings: undefined }
    return { declaration, settings: resolveAdapterSettings(declaration, input.settings, stored) }
  }

  /**
   * A name for a new connection the Owner left unnamed: what the provider calls itself, such as "Home Assistant · Home",
   * else the linked extension's title, else the kind of provider and its host.
   */
  async function defaultConnectionName(input: { kind: string; endpoint: string; extensionId?: string | null }, providerName?: string) {
    if (input.kind === 'home-assistant') return providerName ? `Home Assistant · ${providerName}` : 'Home Assistant'
    if (providerName) return providerName
    const manifest = input.extensionId ? await readActiveManifest(pool, input.extensionId) : undefined
    if (manifest) return manifest.title.slice(0, 120)
    return `Adapter · ${URL.parse(input.endpoint)?.hostname ?? 'unknown'}`.slice(0, 120)
  }

  async function probeCandidate(input: ExternalEnrollment, stored?: Record<string, string>) {
    if (closing.signal.aborted) throw new V1Problem(503, 'UNAVAILABLE', 'Service Unavailable')
    if (probes.size >= maximumProbes) throw new V1Problem(429, 'TRY_LATER', 'Too Many Requests', 1)
    const capabilities = await enrollmentCapabilities(input)
    const { declaration, settings } = await enrollmentSettings(input, stored)
    const context = await adapterContext(pool, declaration, settings)
    const runtimeModule = input.kind === 'external' ? await readRuntimeModule(pool, input.endpoint, input.extensionId) : undefined
    if (probes.size >= maximumProbes) throw new V1Problem(429, 'TRY_LATER', 'Too Many Requests', 1)
    const probe = testConnection(input, capabilities, context, runtimeModule).finally(() => { probes.delete(probe) })
    probes.add(probe)
    return { ...await probe, settings }
  }

  async function requireTestedProvider(input: ExternalEnrollment, stored?: Record<string, string>) {
    const probe = await probeCandidate(input, stored)
    if (closing.signal.aborted) throw new V1Problem(503, 'UNAVAILABLE', 'Service Unavailable')
    // The reason lets Studio say what to fix: the address, the token, or the provider's version.
    if (probe.result !== 'ready') throw new V1Problem(422, 'INTEGRATION_TEST_FAILED', 'Unprocessable Content', undefined, { testResult: probe.result })
    return { providerInstanceId: probe.providerInstanceId, providerName: probe.providerName, settings: probe.settings }
  }

  async function reconfigure(
    id: string, current: Awaited<ReturnType<typeof readIntegrationConfiguration>>, input: IntegrationConfiguration & { settings?: Record<string, string> },
    audit: AuditActor, action: 'integration.update' | 'integration.credential',
  ) {
    if (!current.providerInstanceId || input.kind !== current.kind) throw new V1Problem(409, 'PROVIDER_CHANGED', 'Conflict')
    // Stored adapter settings, secrets included, only go back to the same endpoint, like the stored credential.
    const stored = current.settingsEnvelope && input.endpoint === current.endpoint
      ? JSON.parse(cipher.open(id, current.settingsEnvelope, 'settings')) as Record<string, string> : undefined
    // The extension link is fixed for the connection's life.
    const { providerInstanceId, settings } = await requireTestedProvider({ ...input, extensionId: current.extensionId }, stored)
    if (providerInstanceId !== current.providerInstanceId) throw new V1Problem(409, 'PROVIDER_CHANGED', 'Conflict')
    const envelope = cipher.seal(id, input.credential)
    const settingsEnvelope = settings && Object.keys(settings).length ? cipher.seal(id, JSON.stringify(settings), 'settings') : null
    const updated = await auditedChange(pool, audit, action, [id], db =>
      replaceIntegrationConfiguration(db, id, current.version, providerInstanceId, input.name, input.endpoint, envelope, false, settingsEnvelope))
    if (current.secretEnvelope && cipher.open(id, current.secretEnvelope) !== input.credential) {
      revokeReplaced(current.kind, id, current.endpoint, current.secretEnvelope)
    }
    changed(id)
    if (updated.enabled) wake(id)
    return updated
  }

  /** Home Assistant and external adapters start with device control on (ADR-025) unless the Owner turns it off. */
  async function createConnection(input: Omit<ExternalEnrollment, 'name'> & { name?: string }, audit: AuditActor, allowDeviceControl = true) {
    const { providerInstanceId, providerName, settings } = await requireTestedProvider({ ...input, name: input.name ?? '' })
    const name = input.name || await defaultConnectionName(input, providerName)
    const created = await inV1Transaction(pool, async db => {
      if (input.extensionId) {
        await lockExtensions(db)
        await getExtension(db, input.extensionId)
      }
      const integration = await createIntegration(db, cipher, { ...input, name, settings }, providerInstanceId)
      await recordAudit(db, audit, 'integration.create', input.extensionId ? [integration.id, input.extensionId] : [integration.id])
      if (!allowDeviceControl) return integration
      const writable = await setIntegrationWritePolicy(db, integration.id, true)
      await recordAudit(db, audit, 'integration.write.enable', [integration.id])
      return writable
    })
    wake(created.id)
    return created
  }

  async function installedConnector(packageId: string) {
    const extension = await getExtension(pool, packageId)
    const release = await getExtensionRelease(pool, packageId, extension.activeVersion)
    if (!release?.connector) throw new V1Problem(422, 'EXTENSION_HAS_NO_CONNECTOR', 'Unprocessable Content')
    return { version: release.version, connector: release.connector }
  }

  async function probeJson(packageId: string, input: JsonConnectionInput) {
    const installed = await installedConnector(packageId)
    const result = await json.probe(input, installed.connector, closing.signal)
    return { ...installed, result }
  }

  async function saveJson(packageId: string, request: JsonConnectionInput, audit: AuditActor, integrationId?: string) {
    const current = integrationId ? await readIntegrationConfiguration(pool, integrationId) : undefined
    if (current && (current.kind !== 'http-json' || !current.providerInstanceId || current.extensionId !== packageId
      || current.endpoint !== request.endpoint || current.allowPrivateEndpoint !== request.allowPrivateEndpoint)) {
      throw new V1Problem(409, 'PROVIDER_CHANGED', 'Conflict')
    }
    // Editing without a token keeps the stored one. It is only reused for the same endpoint, which the check above enforces.
    const input = current && integrationId && request.token === undefined && current.secretEnvelope
      ? { ...request, token: (JSON.parse(cipher.open(integrationId, current.secretEnvelope)) as string | null) ?? undefined }
      : request
    const { version, connector, result } = await probeJson(packageId, input)
    if (result.result !== 'ready') throw new V1Problem(422, 'CONNECTOR_TEST_FAILED', 'Unprocessable Content', undefined, { testResult: result.result })
    const credential = JSON.stringify(input.token ?? null)
    const integration = await inV1Transaction(pool, async db => {
      await lockExtensions(db)
      if ((await getExtension(db, packageId)).activeVersion !== version) throw new V1Problem(409, 'EXTENSION_VERSION_CHANGED', 'Conflict')
      if (current && integrationId && current.providerInstanceId) {
        const updated = await replaceIntegrationConfiguration(db, integrationId, current.version, current.providerInstanceId,
          input.name, input.endpoint, cipher.seal(integrationId, credential), input.allowPrivateEndpoint)
        await recordAudit(db, audit, 'integration.update', [integrationId, packageId])
        return updated
      }
      const created = await createIntegration(db, cipher, { kind: 'http-json', name: input.name || connector.mapping.label, endpoint: input.endpoint,
        credential, extensionId: packageId, allowPrivateEndpoint: input.allowPrivateEndpoint }, randomUUID())
      await recordAudit(db, audit, 'integration.create', [created.id, packageId])
      return created
    })
    changed(integration.id)
    if (integration.enabled) wake(integration.id)
    return integration
  }

  return {
    observations,
    markStale(id: string, generation: string, resourceId: string, capability: string) {
      if (observations.markStale(id, generation, resourceId, capability)) changed(id)
    },
    /** A media resource's cover art from its connection, or undefined when the connection can't serve it. */
    async artwork(id: string, generation: string, key: string, reference: string, signal: AbortSignal) {
      const connection = connected.get(id)
      if (!connection || connection.generation !== generation || closing.signal.aborted) return undefined
      return connection.session.fetchArtwork?.(key, reference, AbortSignal.any([signal, closing.signal]))
    },
    /**
     * The location a runtime connection's module asks for and whether the Owner lowered it to approximate (HAK-207).
     * Undefined for a connection that doesn't run extension code.
     */
    async runtimeLocation(id: string) {
      const { rows: [row] } = await pool.query<{ endpoint: string; extensionId: string | null; location: 'coarse' | null }>(`
        SELECT endpoint, extension_id AS "extensionId", to_jsonb(integrations) ->> 'runtime_location' AS location
        FROM haku_v1.integrations WHERE id = $1 AND kind = 'external' AND retired_at IS NULL
      `, [id])
      if (!row || !isRuntimeEndpoint(row.endpoint)) return undefined
      const name = URL.parse(row.endpoint)?.hostname ?? ''
      const definition = await readRuntimeModule(pool, row.endpoint, row.extensionId) ?? socketOptions?.runtimeModules?.get(name)
      return { asked: definition?.runtime.household ?? 'none', approximate: row.location === 'coarse' }
    },
    /** Device certificates the Owner trusted for a runtime connection, by origin. */
    async runtimeCertificates(id: string): Promise<Record<string, string>> {
      const { rows: [row] } = await pool.query<{ certificates: Record<string, string> | null }>(`
        SELECT to_jsonb(integrations) -> 'runtime_certificates' AS certificates FROM haku_v1.integrations WHERE id = $1 AND retired_at IS NULL
      `, [id])
      return row?.certificates ?? {}
    },
    /**
     * Trusts a local device's certificate for a runtime connection, or forgets it when fingerprint is null, and restarts
     * the module. Haku only reaches devices at the address the Owner typed; this lets a self-signed one's handshake pass.
     */
    async setRuntimeCertificate(id: string, origin: string, fingerprint: string | null, audit: AuditActor) {
      const changed_ = await inV1Transaction(pool, async db => {
        const { rows: [row] } = await db.query<{ certificates: Record<string, string> | null }>(`
          SELECT to_jsonb(integrations) -> 'runtime_certificates' AS certificates FROM haku_v1.integrations
          WHERE id = $1 AND retired_at IS NULL FOR UPDATE
        `, [id])
        if (!row) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
        const certificates = { ...row.certificates }
        if ((certificates[origin] ?? null) === fingerprint) return false
        if (fingerprint) certificates[origin] = fingerprint
        else delete certificates[origin]
        if (Object.keys(certificates).length > 16) throw new V1Problem(409, 'TOO_MANY_CERTIFICATES', 'Conflict')
        await db.query(`
          UPDATE haku_v1.integrations SET runtime_certificates = $2,
            status = CASE WHEN enabled THEN 'connecting' ELSE status END, connection_generation = NULL, catalog_sequence = 0
          WHERE id = $1
        `, [id, Object.keys(certificates).length ? JSON.stringify(certificates) : null])
        await recordAudit(db, audit, fingerprint ? 'integration.certificate-trust' : 'integration.certificate-forget', [id])
        return true
      })
      if (changed_) {
        changed(id)
        wake(id)
      }
    },
    /** Lowers, or restores, the location a runtime connection's module gets, and restarts it so the change applies. */
    /** Where the provider sends the Owner back to after signing in. The Owner registers it with their app. */
    oauthRedirectUri,
    /** The sign-in a runtime connection's module declares, for Studio, or undefined when it has none (HAK-212). */
    async runtimeOAuth(id: string, origin: string) {
      const found = await runtimeConnection(id)
      const oauth = found?.definition.runtime.oauth
      if (!oauth) return undefined
      return {
        provider: oauth.provider, host: URL.parse(oauth.authorizeUrl)?.hostname ?? '', scopes: oauth.scopes,
        redirectUri: oauthRedirectUri(origin), signedIn: (await runtimeStore.loadOAuth(id)) !== null,
      }
    },
    /** Starts an OAuth sign-in: the URL the Owner's browser goes to, with PKCE and a single-use state. */
    async startRuntimeOAuth(id: string, ownerId: string, origin: string) {
      const found = await runtimeConnection(id)
      const oauth = found?.definition.runtime.oauth
      if (!found || !oauth) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
      const clientId = found.values[oauth.clientId]
      if (!clientId) throw new V1Problem(409, 'OAUTH_CLIENT_REQUIRED', 'Conflict')
      const now = Date.now()
      for (const [key, pending] of signIns) if (pending.expiresAt < now) signIns.delete(key)
      if (signIns.size >= 32) throw new V1Problem(429, 'TOO_MANY_SIGN_INS', 'Too Many Requests')
      const state = randomBytes(32).toString('base64url')
      const verifier = randomBytes(48).toString('base64url')
      const redirectUri = oauthRedirectUri(origin)
      signIns.set(state, { integrationId: id, ownerId, verifier, redirectUri, expiresAt: now + signInMs })
      const url = new URL(oauth.authorizeUrl)
      for (const [name, value] of Object.entries(oauth.authorizeParams)) url.searchParams.set(name, value)
      url.searchParams.set('response_type', 'code')
      url.searchParams.set('client_id', clientId)
      url.searchParams.set('redirect_uri', redirectUri)
      if (oauth.scopes.length) url.searchParams.set('scope', oauth.scopes.join(' '))
      url.searchParams.set('state', state)
      url.searchParams.set('code_challenge', createHash('sha256').update(verifier).digest('base64url'))
      url.searchParams.set('code_challenge_method', 'S256')
      return { authorizeUrl: url.href }
    },
    /**
     * Finishes a sign-in when the provider sends the Owner back: trades the code for tokens through the same request
     * checker the module uses, saves them sealed, and restarts the module. Returns the connection's id.
     */
    async finishRuntimeOAuth(state: string, code: string | null, providerError: string | null, ownerId: string, audit: AuditActor) {
      const pending = signIns.get(state)
      if (!pending || pending.expiresAt < Date.now() || pending.ownerId !== ownerId) {
        throw new V1Problem(400, 'OAUTH_STATE_INVALID', 'Bad Request')
      }
      signIns.delete(state)
      const id = pending.integrationId
      if (providerError || !code) {
        throw Object.assign(new V1Problem(400, 'OAUTH_DENIED', 'Bad Request'), { integrationId: id, providerError: providerError && /^[\w.-]{1,64}$/.test(providerError) ? providerError : undefined })
      }
      const found = await runtimeConnection(id)
      if (!found?.definition.runtime.oauth) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
      const broker = createBroker({
        runtime: found.definition.runtime, values: found.values, trustedCertificates: { ...found.definition.trustedCertificates, ...found.certificates },
        nonce: randomBytes(12).toString('hex'), limits: socketOptions?.runtimeTesting?.limits ?? defaultRunnerLimits,
        reservedHosts: socketOptions?.runtimeReservedHosts, resolve: socketOptions?.runtimeTesting?.resolve,
        ca: socketOptions?.runtimeTesting?.ca, route: socketOptions?.runtimeTesting?.route,
      })
      let tokens
      try { tokens = await broker.exchangeCode(code, pending.verifier, pending.redirectUri) }
      catch (error) {
        // The provider's own error code, such as invalid_client or redirect_uri_mismatch, tells the Owner what to fix.
        const providerCode = (error as { oauthError?: string }).oauthError
        throw Object.assign(new V1Problem(502, 'OAUTH_EXCHANGE_FAILED', 'Bad Gateway'), { integrationId: id, providerError: providerCode && /^[\w.-]{1,64}$/.test(providerCode) ? providerCode : undefined })
      }
      await runtimeStore.saveOAuth(id, tokens)
      await inV1Transaction(pool, db => recordAudit(db, audit, 'integration.oauth-sign-in', [id]))
      await restart(id)
      return id
    },
    /** Forgets a connection's sign-in and restarts its module, signed out. */
    async signOutRuntimeOAuth(id: string, audit: AuditActor) {
      const found = await runtimeConnection(id)
      if (!found?.definition.runtime.oauth) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
      await runtimeStore.saveOAuth(id, null)
      await inV1Transaction(pool, db => recordAudit(db, audit, 'integration.oauth-sign-out', [id]))
      await restart(id)
    },
    /**
     * Starts Sign in with Home Assistant: checks the address against the connection policy and returns Home Assistant's
     * login page, where the Owner's browser goes. Haku's origin is the client ID, so nothing is registered there.
     */
    async startHomeAssistantSignIn(input: HomeAssistantSignIn, ownerId: string, origin: string) {
      try { await resolveAdapterEndpoint('home-assistant', input.endpoint, socketOptions) }
      catch (error) {
        const testResult = error instanceof AdapterEndpointError && error.reason !== 'unreachable' ? 'restrictedEndpoint' : 'unreachable'
        throw new V1Problem(422, 'INTEGRATION_TEST_FAILED', 'Unprocessable Content', undefined, { testResult })
      }
      if (input.integrationId) {
        const current = await readIntegrationConfiguration(pool, input.integrationId)
        if (current.kind !== 'home-assistant' || !current.providerInstanceId) throw new V1Problem(409, 'PROVIDER_CHANGED', 'Conflict')
      }
      const now = Date.now()
      for (const [key, pending] of homeAssistantSignIns) if (pending.expiresAt < now) homeAssistantSignIns.delete(key)
      if (homeAssistantSignIns.size >= 32) throw new V1Problem(429, 'TOO_MANY_SIGN_INS', 'Too Many Requests')
      const state = randomBytes(32).toString('base64url')
      const verifier = randomBytes(48).toString('base64url')
      homeAssistantSignIns.set(state, { ...input, ownerId, verifier, expiresAt: now + signInMs })
      return {
        authorizeUrl: homeAssistantAuthorizeUrl(input.endpoint, {
          response_type: 'code', client_id: homeAssistantClientId(origin), redirect_uri: homeAssistantRedirectUri(origin), state,
          code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
        }),
      }
    },
    /**
     * Finishes Sign in with Home Assistant when it sends the Owner back: trades the code for a refresh token at the
     * address the sign-in started on, then adds the connection, or replaces a connection's credential after checking
     * it reaches the same Home Assistant user. Returns the connection's id.
     */
    async finishHomeAssistantSignIn(state: string, code: string | null, providerError: string | null, ownerId: string, origin: string, audit: AuditActor) {
      const pending = homeAssistantSignIns.get(state)
      if (!pending || pending.expiresAt < Date.now() || pending.ownerId !== ownerId) throw new V1Problem(400, 'OAUTH_STATE_INVALID', 'Bad Request')
      homeAssistantSignIns.delete(state)
      const context = { integrationId: pending.integrationId }
      const providerCode = (value: string | null | undefined) => value && /^[\w.-]{1,64}$/.test(value) ? value : undefined
      if (providerError || !code) {
        throw Object.assign(new V1Problem(400, 'OAUTH_DENIED', 'Bad Request'), { ...context, providerError: providerCode(providerError) })
      }
      const clientId = homeAssistantClientId(origin)
      let tokens
      try {
        tokens = await requestHomeAssistantTokens(pending.endpoint, {
          grant_type: 'authorization_code', code, client_id: clientId, code_verifier: pending.verifier,
        }, socketOptions, closing.signal)
      } catch (error) {
        const rejected = error instanceof HomeAssistantSignInRejected
        throw Object.assign(new V1Problem(502, 'OAUTH_EXCHANGE_FAILED', 'Bad Gateway'), {
          ...context, providerError: rejected ? providerCode(error.oauthError) : 'unreachable',
        })
      }
      if (!tokens.refreshToken) throw Object.assign(new V1Problem(502, 'OAUTH_EXCHANGE_FAILED', 'Bad Gateway'), context)
      const credential = homeAssistantOAuthCredential(clientId, tokens.refreshToken)
      try {
        let id: string
        if (pending.integrationId) {
          const current = await readIntegrationConfiguration(pool, pending.integrationId)
          id = (await reconfigure(pending.integrationId, current, {
            kind: 'home-assistant', name: pending.name || current.name, endpoint: pending.endpoint, credential,
          }, audit, 'integration.credential')).id
        } else {
          id = (await createConnection({ kind: 'home-assistant', endpoint: pending.endpoint, credential, name: pending.name },
            audit, pending.allowDeviceControl)).id
        }
        await inV1Transaction(pool, db => recordAudit(db, audit, 'integration.oauth-sign-in', [id]))
        return id
      } catch (error) {
        // The sign-in isn't kept, so it shouldn't stay in the Home Assistant user's profile either.
        void revokeHomeAssistantSignIn(pending.endpoint, credential, socketOptions)
        if (error instanceof V1Problem) Object.assign(error, context)
        throw error
      }
    },
    /** Whether a Home Assistant connection signed in, rather than using a long-lived token. */
    homeAssistantSignedIn(id: string, envelope: string | null) {
      if (!envelope) return false
      try { return readHomeAssistantCredential(cipher.open(id, envelope)).type === 'oauth' } catch { return false }
    },
    async setRuntimeLocation(id: string, approximate: boolean, audit: AuditActor) {
      const changed_ = await inV1Transaction(pool, async db => {
        const { rows: [row] } = await db.query<{ location: 'coarse' | null }>(`
          SELECT runtime_location AS location FROM haku_v1.integrations WHERE id = $1 AND retired_at IS NULL FOR UPDATE
        `, [id])
        if (!row) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
        if ((row.location === 'coarse') === approximate) return false
        await db.query(`
          UPDATE haku_v1.integrations SET runtime_location = $2,
            status = CASE WHEN enabled THEN 'connecting' ELSE status END, connection_generation = NULL, catalog_sequence = 0
          WHERE id = $1
        `, [id, approximate ? 'coarse' : null])
        await recordAudit(db, audit, 'integration.runtime-location', [id])
        return true
      })
      if (changed_) {
        changed(id)
        wake(id)
      }
    },
    /** The running module's diagnostics, or undefined when the connection has no live runtime session. */
    async runtimeStatus(id: string): Promise<RuntimeStatus | undefined> {
      return connected.get(id)?.session.status?.()
    },
    invoke(id: string, generation: string, invocation: AdapterV1Invocation, signal: AbortSignal): Promise<InvocationOutcome> {
      const connection = connected.get(id)
      const remaining = Date.parse(invocation.expiresAt) - Date.now()
      if (!connection || connection.generation !== generation || connection.pending.size >= 8
        || connection.pending.has(invocation.invocationId) || signal.aborted || remaining <= 0 || closing.signal.aborted) {
        return Promise.resolve('unavailable')
      }
      return new Promise(resolve => {
        const interrupt = () => finish('unknown')
        const timer = setTimeout(interrupt, remaining)
        const finish = (outcome: InvocationOutcome) => {
          clearTimeout(timer)
          signal.removeEventListener('abort', interrupt)
          connection.pending.delete(invocation.invocationId)
          resolve(outcome)
        }
        signal.addEventListener('abort', interrupt, { once: true })
        connection.pending.set(invocation.invocationId, finish)
        if (!connection.session.invoke(invocation)) finish('unavailable')
      })
    },
    subscribe(listener: (integrationId: string) => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    async start() {
      lastHousehold = JSON.stringify(await readHouseholdForAdapters(pool))
      for (const id of await resetIntegrations(pool)) wake(id)
    },
    async close() {
      closing.abort()
      for (const worker of workers.values()) worker.wake?.abort()
      await Promise.all([...probes, ...[...workers.values()].map(worker => worker.done)])
    },
    async testJson(packageId: string, input: JsonConnectionInput) {
      return (await probeJson(packageId, input)).result
    },
    async configureJson(packageId: string, input: JsonConnectionInput, audit: AuditActor, integrationId?: string) {
      return saveJson(packageId, input, audit, integrationId)
    },
    refreshExtension(integrationIds: string[]) {
      for (const id of integrationIds) {
        changed(id)
        wake(id)
      }
    },
    /** A connection's stored adapter settings, for the Owner's edit form. */
    openSettings(id: string, envelope: string) {
      return JSON.parse(cipher.open(id, envelope, 'settings')) as Record<string, string>
    },
    /** Dropped reports and events for a connection since the server started. */
    rejectedReports(id: string) {
      return rejected.get(id) ?? 0
    },
    sensorsOmitted(id: string) {
      return omittedSensors.get(id)
    },
    /** Tests an address the Owner typed for an extension's local device, before saving it (HAK-233). */
    async testAddress(extensionId: string, key: string, value: string) {
      if (addressTests >= maximumProbes) throw new V1Problem(429, 'TRY_LATER', 'Too Many Requests', 1)
      const manifest = await readActiveManifest(pool, extensionId)
      if (!manifest) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
      addressTests += 1
      try {
        return await testDeviceAddress(manifest, key, value, {
          reservedHosts: socketOptions?.runtimeReservedHosts, resolve: socketOptions?.runtimeTesting?.resolve,
          ca: socketOptions?.runtimeTesting?.ca, route: socketOptions?.runtimeTesting?.route,
        })
      } finally { addressTests -= 1 }
    },
    /** Tests a Home Assistant or external adapter address before the Owner enters its token. */
    async testEndpoint(kind: 'home-assistant' | 'external', endpoint: string) {
      if (addressTests >= maximumProbes) throw new V1Problem(429, 'TRY_LATER', 'Too Many Requests', 1)
      addressTests += 1
      try { return await testEndpoint(kind, endpoint, socketOptions) }
      finally { addressTests -= 1 }
    },
    async test(input: ExternalEnrollment) {
      const { result, capabilities } = await probeCandidate(input)
      return { result, capabilities }
    },
    /**
     * The household's location or time zone may have changed: reconnect the adapters whose extensions ask for it, so
     * their next `hello` carries the new one. Other household changes, such as formats, leave them connected.
     */
    async householdChanged() {
      const household = JSON.stringify(await readHouseholdForAdapters(pool))
      if (household === lastHousehold) return
      const first = lastHousehold === undefined
      lastHousehold = household
      if (first) return
      const { rows } = await pool.query<{ id: string }>(`
        SELECT integration.id FROM haku_v1.integrations AS integration
        JOIN haku_v1.extensions AS extension ON extension.id = integration.extension_id
        JOIN haku_v1.extension_releases AS release ON release.extension_id = extension.id AND release.version = extension.active_version
        WHERE integration.kind = 'external' AND integration.enabled AND integration.retired_at IS NULL
          AND (release.manifest -> 'adapter' ->> 'household')::boolean IS TRUE
      `)
      for (const { id } of rows) wake(id)
    },
    /** Home Assistant and external adapters start with device control on (ADR-025) unless the Owner turns it off. */
    async create(input: Omit<ExternalEnrollment, 'name'> & { name?: string }, audit: AuditActor, allowDeviceControl = true) {
      typedCredential(input.kind, input.credential)
      return createConnection(input, audit, allowDeviceControl)
    },
    async update(id: string, input: IntegrationUpdate, audit: AuditActor) {
      const current = await readIntegrationConfiguration(pool, id)
      const { credential } = input
      if (credential !== undefined) typedCredential(input.kind, credential)
      if (credential !== undefined) return reconfigure(id, current, { ...input, credential }, audit, 'integration.update')
      if (current.kind === 'http-json' || input.kind !== current.kind) throw new V1Problem(409, 'PROVIDER_CHANGED', 'Conflict')
      // The stored credential is never sent to a new endpoint: a new address needs the credential again.
      if (input.endpoint !== current.endpoint) throw new V1Problem(409, 'INTEGRATION_CREDENTIAL_REQUIRED', 'Conflict')
      // New adapter settings at the same endpoint reconnect with the stored credential.
      if (input.settings && current.secretEnvelope) {
        return reconfigure(id, current, { ...input, credential: cipher.open(id, current.secretEnvelope) }, audit, 'integration.update')
      }
      if (input.name === current.name) return readIntegration(pool, id)
      // Only the name changes, so the live session and its catalog stay as they are.
      const renamed = await auditedChange(pool, audit, 'integration.update', [id], db => renameIntegration(db, id, current.version, input.name))
      changed(id)
      return renamed
    },
    async rotate(id: string, credential: string, audit: AuditActor) {
      const current = await readIntegrationConfiguration(pool, id)
      if (current.kind === 'http-json') throw new V1Problem(409, 'CONNECTOR_CONFIGURATION_REQUIRED', 'Conflict')
      typedCredential(current.kind, credential)
      return reconfigure(id, current, { name: current.name, endpoint: current.endpoint, kind: current.kind, credential },
        audit, 'integration.credential')
    },
    async reconnect(id: string, audit: AuditActor) {
      await auditedChange(pool, audit, 'integration.reconnect', [id], db => requestIntegrationReconnect(db, id))
      changed(id)
      wake(id)
    },
    async retire(id: string, audit: AuditActor) {
      const current = await readIntegrationConfiguration(pool, id).catch(() => undefined)
      await auditedChange(pool, audit, 'integration.retire', [id], db => retireIntegration(db, id))
      observations.forget(id)
      rejected.delete(id)
      omittedSensors.delete(id)
      if (current) revokeReplaced(current.kind, id, current.endpoint, current.secretEnvelope)
      changed(id)
      wake(id)
    },
    async setEnabled(id: string, enabled: boolean, audit: AuditActor) {
      const result = await inV1Transaction(pool, async db => {
        const change = await setIntegrationEnabled(db, id, enabled)
        if (change.changed) await recordAudit(db, audit, enabled ? 'integration.enable' : 'integration.disable', [id])
        return change
      })
      if (result.changed) {
        changed(id)
        wake(id)
      }
      return result.integration
    },
  }
}
