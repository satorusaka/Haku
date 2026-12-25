import { hakuRepository } from '@haku/extension-host/release'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { readAddressAccounts, readAddresses, runtimeOAuthHakuAddress, runtimeOAuthHost, runtimeWidening, v1ExtensionRuntimeSchema } from '@haku/contracts'
import type { ProviderInvocation, V1ExtensionConnectionSetting, V1IntegrationAccess, V1IntegrationDeviceSignIn, V1IntegrationSignIn, V2CapabilityRegistry } from '@haku/contracts'
import type { Pool } from 'pg'
import { NotFound } from '@haku/extension-host/devices'
import { inV1Transaction } from '../../database.ts'
import { V1Problem } from '../../problem.ts'
import { auditedChange, recordAudit } from '../operations/audit.ts'
import type { AuditActor } from '../operations/audit.ts'
import { connectionCapabilities } from '../extensions/capabilities.ts'
import { getExtension, getExtensionRelease, lockExtensions } from '../extensions/store.ts'
import { readGrant, recordGrant } from '../extensions/grants.ts'
import { addressSettings, connectionContext, readActiveManifest, readConnectionDeclaration, readHouseholdLocation, readHouseholdTimeZone, readRuntimeModule, readSettingsDeclaration, resolveConnectionSettings } from './connection-context.ts'
import type { ConnectionContext } from './connection-context.ts'
import { ProviderProtocolError } from './provider-ingress.ts'
import { EndpointError, resolveHomeAssistantSocket } from './endpoint-policy.ts'
import { activeCatalogIdentities, applyResourceChanges, beginCatalogConnection, replaceResourceCatalog } from './catalog.ts'
import type { ExternalEnrollment, IntegrationConfiguration, IntegrationUpdate } from './catalog.ts'
import { integrationCredentialCipher } from './credentials.ts'
import { isRuntimeEndpoint, runtimeEndpointProtocol } from '@haku/extension-host/registry'
import type { RuntimeModuleDefinition } from '@haku/extension-host/registry'
import type { ProviderEvent, ProviderSessionOutcome } from './provider-events.ts'
import { connectHomeAssistant } from './providers/home-assistant/session.ts'
import {
  HomeAssistantSignInRejected, homeAssistantAuthorizeUrl, homeAssistantClientId, homeAssistantOAuthCredential,
  readHomeAssistantCredential, requestHomeAssistantTokens, revokeHomeAssistantSignIn,
} from './providers/home-assistant/oauth.ts'
import { connectHakuStatus } from './providers/haku/session.ts'
import type { HakuStatusOptions } from './providers/haku/session.ts'
import { hakuProvider, providerOf, runtimeCredential } from './providers.ts'
import { createSignInCoordinator, providerCode, signInRedirectUri } from './sign-in.ts'
import type { PendingSignIn } from './sign-in.ts'
import { connectRuntimeModule, moduleProblem } from './runtime/session.ts'
import type { RuntimeHistoryOutcome, RuntimeOptions, RuntimeStatus } from './runtime/session.ts'
import { providerRegistry } from '@haku/contracts/widgets'
import type { CivilRange, HistoryRequest } from '@haku/contracts/widgets'
import type { CalendarRangeOutcome } from '../runtime/calendar-range.ts'
import { createRuntimeStore } from './runtime/store.ts'
import { createBroker } from '@haku/extension-host/broker'
import type { OAuthState } from '@haku/extension-host/broker'
import { checkAccount, checkPastedAddress } from './runtime/address-check.ts'
import { testDeviceAddress } from './runtime/address-test.ts'
import { testEndpoint } from './endpoint-test.ts'
import { defaultRunnerLimits } from '@haku/extension-host/protocol'
import {
  adoptProviderInstance, createIntegration, ensureHakuIntegration, readIntegration, readIntegrationConfiguration, recordIntegrationStatus, renameIntegration, replaceIntegrationConfiguration, replaceIntegrationSettings,
  requestIntegrationReconnect, resetIntegrations, retireIntegration, setIntegrationEnabled,
} from './lifecycle-store.ts'
import type { Status } from './lifecycle-store.ts'
import { createObservationCache } from './observations.ts'
import { createResourceUse } from './resource-use.ts'
import { calendarEvents, rangeFromEvents, withCalendarRange } from './calendar-events-range.ts'
import { setIntegrationWritePolicy } from './write-policy.ts'
import type { CatalogResourceIdentity } from './observations.ts'

type SocketOptions = Parameters<typeof connectHomeAssistant>[2] & RuntimeOptions & {
  /** Tests only: how long Studio's use of values lasts after it last asked. */
  studioLingerMs?: number
  /** What Haku reports about itself to widgets (HAK-607). Without it there is nothing to bind those widgets to. */
  hakuStatus?: HakuStatusOptions
}
/** A connection's session. Most also fetch the pictures their reports name (HAK-132). */
type Session = {
  closed: Promise<ProviderSessionOutcome>
  invoke: (invocation: ProviderInvocation) => boolean
  close: () => void
  /** Reads one resource again, from a provider whose values otherwise only arrive when they change. */
  reread?: (key: string) => void
  /** What displays or Studio use may have changed, for a provider that follows only that (HAK-564). */
  usageChanged?: () => void
  fetchPicture?: (key: string, reference: string, signal: AbortSignal) => Promise<Buffer | undefined>
  /** Live diagnostics for an extension runtime module (HAK-207). */
  status?: () => Promise<RuntimeStatus>
  /** Bounded provider history from an extension runtime module (HAK-211). */
  /** `at`: read the window as it stood at that instant, for the previous period (HAK-485); now when left out. */
  history?: (key: string, request: HistoryRequest, zone: string, at?: number) => Promise<RuntimeHistoryOutcome>
  /** Calendar events for exact civil dates, as calendar.range.v1 (HAK-322; Home Assistant in HAK-327). */
  calendarRange?: (key: string, range: CivilRange, maxItems: number, zone: string) => Promise<CalendarRangeOutcome>
  /** Photos an extension runtime module offers (HAK-542). */
  photos?: PhotoSourceSession
  /** An extension runtime module's own words for why it stopped (HAK-363). */
  problem?: () => string | undefined
  /** Search results for a `choices` setting from an extension runtime module (doc 12). */
  options?: (key: string, query: string, values: Record<string, string>) => Promise<SettingOption[] | undefined>
  /** Applies saved settings without reconnecting, or false when the connection must restart (doc 12). */
  applySettings?: (values: Record<string, string>) => Promise<boolean>
}
type PhotoSourceSession = NonNullable<Awaited<ReturnType<typeof connectRuntimeModule>>['photos']>
type SettingOption = { value: string; label: string; detail?: string; meta?: string; group?: string }
/** Searches one connection runs at once: the Owner types faster than a module answers. */
const maximumSearches = 2
type InvocationOutcome = Extract<ProviderEvent, { type: 'result' }>['outcome'] | 'unavailable'
type Connected = {
  generation: string
  session: Session
  pending: Map<string, (outcome: InvocationOutcome) => void>
}
type Worker = { interrupted: boolean; wake?: AbortController; done?: Promise<void> }
type Probe = { capabilities: string[] } & (
  { result: 'ready'; providerInstanceId: string; providerName?: string }
  | { result: 'unreachable' | 'invalidCredentials' | 'incompatible'; message?: string }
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
/**
 * An extension module's first start may download what it lists, such as Singapore's 5,000 bus stops, inside its 15 s
 * catalog call, then refresh every resource once (HAK-363).
 */
const runtimeProbeDeadlineMs = 45_000

function failure(error: unknown): 'offline' | 'incompatible' | 'invalidCredentials' {
  // A Home Assistant sign-in that was revoked or expired needs the Owner to sign in again.
  if (error instanceof HomeAssistantSignInRejected) return 'invalidCredentials'
  return error instanceof EndpointError && error.reason !== 'unreachable' ? 'incompatible' : 'offline'
}

/** The reason lets Studio say what to fix: the address, the token or key, or the provider's version. */
const testFailed = (probe: Exclude<Probe, { result: 'ready' }>) => new V1Problem(422, 'INTEGRATION_TEST_FAILED', 'Unprocessable Content', undefined, {
  testResult: probe.result, ...(probe.message ? { testMessage: probe.message } : {}),
})

/**
 * What changed about a connection: its state (status, settings, catalog, availability), or only the latest reports of
 * some resources. Displays hear both; Studio refetches its Integrations pages only for the first (doc 01, P-HAK-16).
 */
export type IntegrationChange = { kind: 'state' } | { kind: 'values'; resourceIds: string[] }
const stateChanged: IntegrationChange = { kind: 'state' }

/** Where a sign-in is kept while it is being tried, before there is a connection to keep it. */
const tryingSignIn = (state: OAuthState): RuntimeOptions['runtimeStore'] => ({
  load: async () => new Map(), write: async () => {}, loadOAuth: async () => state,
  // A token renewed meanwhile is the one to keep.
  saveOAuth: async (_id, next) => { if (next) Object.assign(state, next) },
})

function connectorFor(kind: IntegrationConfiguration['kind']) {
  // Execution decides how a connection runs; nothing else in Haku needs to know (HAK-507).
  const execution = providerOf(kind).execution
  return execution === 'sandbox' ? connectRuntimeModule : connectHomeAssistant
}

export function createIntegrationLifecycle(
  pool: Pool, key: Buffer, socketOptions?: SocketOptions, reportFailure = () => {},
) {
  const cipher = integrationCredentialCipher(key)
  const runtimeStore = createRuntimeStore(pool, key)
  const observations = createObservationCache()
  const use = createResourceUse(pool, socketOptions?.studioLingerMs)
  use.subscribe(() => { for (const { session } of connected.values()) session.usageChanged?.() })
  const listeners = new Set<(integrationId: string, change: IntegrationChange) => void>()
  const workers = new Map<string, Worker>()
  const connected = new Map<string, Connected>()
  const probes = new Set<Promise<Probe>>()
  let addressTests = 0
  const closing = new AbortController()
  // Reports and events dropped for not matching their capability's schema, per connection, since the server started.
  const rejected = new Map<string, number>()
  /** Times a connection stopped by itself and was started again, since the server started (HAK-516). */
  const restarts = new Map<string, number>()
  const omittedResources = new Map<string, number>()
  /** Why each extension's API key was refused, in the extension's words (HAK-540). Kept until its next session. */
  const keyProblems = new Map<string, string>()
  /** Why each connection's module last stopped and what it had logged, until it runs again (HAK-619). */
  const stopped = new Map<string, Pick<RuntimeStatus, 'logs'> & { problem: string | null }>()
  /** When each connection's accounts last had their password refused (HAK-557), kept across its sessions. */
  const refusedAccounts = new Map<string, Map<string, number>>()
  // The household location modules last heard about, to reconnect them only when it changes.
  /** The household's place and its time zone, as the running modules started with them. */
  let lastHousehold: [place: string, zone: string] | undefined
  const currentHousehold = async (): Promise<[string, string]> => [JSON.stringify(await readHouseholdLocation(pool)), await readHouseholdTimeZone(pool)]
  // Sign-ins started in Studio and not yet finished (HAK-510). In memory: a restart just means signing in again.
  const signIns = createSignInCoordinator({ signal: closing.signal, devicePollMs: socketOptions?.runtimeTesting?.devicePollMs })
  // Setting searches running per connection (doc 12).
  const searches = new Map<string, number>()

  /** Runs a check of something the Owner typed into an extension's list of addresses, a few at a time. */
  async function addressCheck<T>(extensionId: string, key: string, check: (
    module: RuntimeModuleDefinition, setting: V1ExtensionConnectionSetting, options: Parameters<typeof checkPastedAddress>[3],
  ) => Promise<T>) {
    if (addressTests >= maximumProbes) throw new V1Problem(429, 'TRY_LATER', 'Too Many Requests', 1)
    const manifest = await readActiveManifest(pool, extensionId)
    const setting = manifest?.connection?.settings?.find(entry => entry.key === key && entry.type === 'addresses')
    const module = manifest && setting && !socketOptions?.runtimeDisabled
      ? await readRuntimeModule(pool, `${runtimeEndpointProtocol}//${manifest.id}`, extensionId) : undefined
    if (!module || !setting) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
    addressTests += 1
    try {
      return await check(module, setting, {
        household: null, timeZone: await readHouseholdTimeZone(pool), reservedHosts: socketOptions?.runtimeReservedHosts, ...socketOptions?.runtimeTesting,
      })
    } finally { addressTests -= 1 }
  }

  /** A runtime connection's module definition and the Owner's settings for it, or undefined for any other connection. */
  async function runtimeConnection(id: string) {
    const { rows: [row] } = await pool.query<{ endpoint: string; extensionId: string | null; settingsEnvelope: string | null; certificates: Record<string, string> | null }>(`
      SELECT endpoint, extension_id AS "extensionId", settings_envelope AS "settingsEnvelope", to_jsonb(integrations) -> 'runtime_certificates' AS certificates
      FROM haku_v1.integrations WHERE id = $1 AND kind = 'extension' AND retired_at IS NULL
    `, [id])
    if (!row) return undefined
    const name = URL.parse(row.endpoint)?.hostname ?? ''
    const definition = await readRuntimeModule(pool, row.endpoint, row.extensionId) ?? socketOptions?.runtimeModules?.get(name)
    if (!definition) return undefined
    const values = row.settingsEnvelope ? JSON.parse(cipher.open(id, row.settingsEnvelope, 'settings')) as Record<string, string> : {}
    return { definition, values, certificates: row.certificates ?? {} }
  }

  /** A broker for a runtime connection's sign-in requests, under the same checks as the module's own requests. */
  function signInBroker(found: NonNullable<Awaited<ReturnType<typeof runtimeConnection>>>, origin?: string) {
    return createBroker({
      runtime: found.definition.runtime, values: found.values, trustedCertificates: { ...found.definition.trustedCertificates, ...found.certificates },
      hakuAddress: origin && new URL('/', origin).href,
      nonce: randomBytes(12).toString('hex'), limits: socketOptions?.runtimeTesting?.limits ?? defaultRunnerLimits,
      reservedHosts: socketOptions?.runtimeReservedHosts, resolve: socketOptions?.runtimeTesting?.resolve,
      ca: socketOptions?.runtimeTesting?.ca, route: socketOptions?.runtimeTesting?.route,
    })
  }

  /** An extension's code with an address the Owner typed, before a connection has it. */
  async function extensionAt(extensionId: string, endpoint: string) {
    const manifest = await readActiveManifest(pool, extensionId)
    const at = addressSettings(manifest)
    const definition = at && await readRuntimeModule(pool, `${runtimeEndpointProtocol}//${manifest!.id}`, extensionId)
    return definition && { definition, values: { [at.address]: endpoint }, certificates: {} }
  }

  /** Tells the provider a sign-in Haku no longer keeps is over. Best effort, in the background. */
  function endSignIn(found: NonNullable<Awaited<ReturnType<typeof runtimeConnection>>>, state: OAuthState | null) {
    if (state) void signInBroker(found).revokeSignIn(state).catch(() => {})
  }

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

  /**
   * Reads what ending a connection needs while it is still there. Call the answer once the transaction that retires it
   * commits: it signs out at the provider, stops the session and forgets what Haku held for it.
   */
  async function beforeRetire(id: string) {
    const current = await readIntegrationConfiguration(pool, id).catch(() => undefined)
    const found = current?.kind === 'extension' ? await runtimeConnection(id) : undefined
    const signedIn = found?.definition.runtime.oauth ? await runtimeStore.loadOAuth(id) : null
    return () => {
      if (found) endSignIn(found, signedIn)
      observations.forget(id)
      signIns.forget(id)
      rejected.delete(id)
      stopped.delete(id)
      restarts.delete(id)
      omittedResources.delete(id)
      keyProblems.delete(id)
      if (current) revokeReplaced(current.kind, id, current.endpoint, current.secretEnvelope)
      changed(id)
      wake(id)
    }
  }

  function changed(id: string, change: IntegrationChange = stateChanged) {
    for (const listener of listeners) listener(id, change)
  }

  async function attempt(id: string, signal: AbortSignal) {
    const stored = await inV1Transaction(pool, db => beginCatalogConnection(db, cipher, id))
    if (!stored || signal.aborted) return null
    const { generation } = stored
    let { providerInstanceId } = stored
    changed(id)
    if ((!providerInstanceId && stored.kind !== 'home-assistant') || (stored.kind === hakuProvider && !socketOptions?.hakuStatus)) {
      await recordIntegrationStatus(pool, id, generation, 'incompatible')
      return { status: 'incompatible', reachedBaseline: false } as const
    }
    const provider = providerOf(stored.kind)
    const capabilities = provider.capabilities === 'extension' ? await connectionCapabilities(pool, stored.extensionId) : providerRegistry
    const context = provider.settings === 'extension'
      ? await connectionContext(pool, await readConnectionDeclaration(pool, stored.extensionId), stored.settings) : undefined
    const runtimeModule = provider.execution === 'sandbox' ? await readRuntimeModule(pool, stored.endpoint, stored.extensionId)
      ?? socketOptions?.runtimeModules?.get(URL.parse(stored.endpoint)?.hostname ?? '') : undefined
    const haku = provider.execution === 'server' ? socketOptions?.hakuStatus : undefined
    observations.begin(id, generation, runtimeModule && runtimeModule.runtime.refreshSeconds * 1000, haku ? 'used' : runtimeModule?.runtime.live)
    // A provider that doesn't answer calendar ranges itself gets them derived from the events its calendars report.
    const derivedRanges = provider.features.calendarRanges === 'derived'
    const onRejected = (count: number) => { rejected.set(id, Math.min((rejected.get(id) ?? 0) + count, Number.MAX_SAFE_INTEGER)) }
    let reachedBaseline = false
    let status: Status
    keyProblems.delete(id)
    const pending: Connected['pending'] = new Map()
    try {
      const onUpdate = async (update: ProviderEvent, sessionSignal: AbortSignal) => {
        if (signal.aborted || sessionSignal.aborted) throw new Error('Integration was interrupted.')
        let current = true
        let identities: CatalogResourceIdentity[] | null | undefined
        if (update.type === 'ready') {
          // One that went back from its extension learns which Home Assistant it is here (HAK-573).
          if (!providerInstanceId && await adoptProviderInstance(pool, id, generation, update.providerInstanceId)) providerInstanceId = update.providerInstanceId
          // The ingress keeps only the capabilities this connection may serve.
          if (update.providerInstanceId !== providerInstanceId || !update.capabilities.length) {
            throw new ProviderProtocolError('Provider identity or capabilities do not match this integration.')
          }
        } else if (update.type === 'catalog.complete') {
          const resources = derivedRanges ? update.resources.map(withCalendarRange) : update.resources
          identities = await inV1Transaction(pool, async db =>
            (await replaceResourceCatalog(db, id, generation, update.seq, resources)) ? activeCatalogIdentities(db, id) : null)
        } else if (update.type === 'resources.changed') {
          // A module's calendar reports its events; Haku answers its date ranges from them for calendar widgets.
          const upserts = derivedRanges ? update.upserts.map(withCalendarRange) : update.upserts
          const { retiredKeys } = update
          identities = await inV1Transaction(pool, async db =>
            (await applyResourceChanges(db, id, generation, update.seq, { upserts, retiredKeys })) ? activeCatalogIdentities(db, id, upserts.map(resource => resource.key)) : null)
        } else if (update.type === 'observations') {
          const resourceIds = observations.record(id, generation, update.observations)
          if (resourceIds.size) changed(id, { kind: 'values', resourceIds: [...resourceIds] })
        } else if (update.type === 'result') {
          pending.get(update.invocationId)?.(update.outcome)
        } else if (update.type === 'baseline.end') {
          current = await recordIntegrationStatus(pool, id, generation, 'ready')
          reachedBaseline = current
          if (current) stopped.delete(id)
          if (current && !signal.aborted && !sessionSignal.aborted) observations.setConnected(id, generation, true)
          if (current) changed(id)
        }
        if (!current || identities === null) throw new Error('Integration generation was replaced.')
        if (identities && !signal.aborted && !sessionSignal.aborted) {
          if ((update.type === 'catalog.complete' || update.type === 'resources.changed') && update.resourcesOmitted !== undefined) {
            if (update.resourcesOmitted) omittedResources.set(id, update.resourcesOmitted)
            else omittedResources.delete(id)
          }
          if (update.type === 'resources.changed') observations.changeCatalog(id, generation, identities, update.retiredKeys)
          else observations.setCatalog(id, generation, identities)
          changed(id)
        }
      }
      if (!refusedAccounts.has(id)) refusedAccounts.set(id, new Map())
      const onLive = (up: boolean) => {
        observations.setLive(id, generation, up)
        // Coming up shows once values are reported again.
        if (!up) changed(id)
      }
      const connection = { integrationId: id, ...stored, capabilities, onRejected, refusedAccounts: refusedAccounts.get(id), onAccounts: () => changed(id), onLive, used: () => use.keys(id), onFollow: (keys: readonly string[]) => observations.setFollowed(id, generation, keys), context, runtimeModule, persistent: true }
      const session: Session = stored.kind === hakuProvider ? await connectHakuStatus({
        pool, ...connection, watchIntegrations: listen => {
          const listener = (changedId: string, change: IntegrationChange) => { if (changedId !== id && change.kind === 'state') listen() }
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
      }, onUpdate, haku!) : await connectorFor(stored.kind)(connection, onUpdate, { ...socketOptions, runtimeStore })
      connected.set(id, { generation, session, pending })
      if (signal.aborted) session.close()
      else signal.addEventListener('abort', session.close, { once: true })
      const outcome = await session.closed
      signal.removeEventListener('abort', session.close)
      status = outcome === 'invalidCredentials' || outcome === 'incompatible' ? outcome : 'offline'
      const problem = status === 'invalidCredentials' ? session.problem?.() : undefined
      if (problem) keyProblems.set(id, problem)
      if (session.status && !signal.aborted) {
        const { logs } = await session.status()
        if (!signal.aborted) stopped.set(id, { problem: session.problem?.() ?? null, logs })
      }
    } catch (error) {
      status = failure(error)
    } finally {
      if (connected.get(id)?.generation === generation) connected.delete(id)
      for (const finish of pending.values()) finish('unknown')
      observations.setConnected(id, generation, false)
      changed(id)
    }
    // Studio reads the status again once it is saved: the change above came before it.
    if (!signal.aborted && await recordIntegrationStatus(pool, id, generation, status)) changed(id)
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
      if (!worker.interrupted) restarts.set(id, (restarts.get(id) ?? 0) + 1)
    }
  }

  function wake(id: string) {
    if (closing.signal.aborted) return
    const existing = workers.get(id)
    if (existing) {
      existing.interrupted = true
      existing.wake?.abort()
      stopped.delete(id)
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
    input: IntegrationConfiguration, capabilities: V2CapabilityRegistry, context?: ConnectionContext, runtimeModule?: RuntimeModuleDefinition, signIn?: OAuthState,
  ): Promise<Probe> {
    const { kind, endpoint, credential } = input
    let capabilityIds: string[] = []
    let providerInstanceId: string | undefined
    let providerName: string | undefined
    let session: Session | undefined
    let timer: NodeJS.Timeout | undefined
    let resolveBaseline!: (probe: Probe) => void
    const baseline = new Promise<Probe>(resolve => { resolveBaseline = resolve })
    const runtime = providerOf(kind).features.slowFirstStart
    const deadline = runtime ? runtimeProbeDeadlineMs : probeDeadlineMs
    const stop = (message?: string) => {
      resolveBaseline({ result: 'unreachable', capabilities: [], ...(message ? { message } : {}) })
      session?.close()
    }
    const late = () => stop(runtime ? `The extension’s code didn’t finish starting within ${deadline / 1000} seconds.` : undefined)
    const shut = () => stop()
    try {
      closing.signal.addEventListener('abort', shut, { once: true })
      timer = setTimeout(late, deadline)
      const connection = { endpoint, credential, integrationId: randomUUID(), generation: randomUUID(), capabilities, context, runtimeModule }
      session = await connectorFor(kind)(connection, async update => {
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
      }, signIn ? { ...socketOptions, runtimeStore: tryingSignIn(signIn) } : socketOptions)
      return await Promise.race([
        baseline,
        session.closed.then((status): Probe => {
          const message = session?.problem?.()
          return {
            result: status === 'invalidCredentials' || status === 'incompatible' ? status : 'unreachable',
            capabilities: [], ...(message ? { message } : {}),
          }
        }),
      ])
    } catch (error) {
      const reason = failure(error)
      return { result: reason === 'offline' ? 'unreachable' : reason, capabilities: [] }
    } finally {
      clearTimeout(timer)
      closing.signal.removeEventListener('abort', shut)
      if (session) {
        session.close()
        await session.closed
      }
    }
  }

  /** The capabilities a new or edited connection may serve; only providers with extension capabilities link one. */
  async function enrollmentCapabilities(input: ExternalEnrollment) {
    if (!input.extensionId) return providerRegistry
    if (providerOf(input.kind).capabilities !== 'extension') throw new V1Problem(422, 'EXTENSION_LINK_UNSUPPORTED', 'Unprocessable Content')
    await getExtension(pool, input.extensionId)
    return connectionCapabilities(pool, input.extensionId)
  }

  /** The linked extension's settings with the Owner's values checked, stored ones filling in what's left out. */
  async function enrollmentSettings(input: ExternalEnrollment, stored?: Record<string, string>) {
    const declaration = await readSettingsDeclaration(pool, input.kind, input.extensionId)
    if (!declaration?.settings?.length && !input.settings) return { declaration, settings: undefined }
    return { declaration, settings: resolveConnectionSettings(declaration, input.settings, stored) }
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
    const { title, address } = providerOf(input.kind)
    return (address ? `${title} · ${URL.parse(input.endpoint)?.hostname ?? 'unknown'}` : title).slice(0, 120)
  }

  /**
   * What Studio sent for an extension that signs in at an address, as the connection keeps it: the address and the
   * token are two of the extension's settings. Everything else passes as it is.
   */
  async function atAddress<T extends { kind: IntegrationConfiguration['kind']; endpoint: string; credential: string; settings?: Record<string, string> }>(
    input: T, extensionId: string | null | undefined, signedIn = false,
  ): Promise<T> {
    if (input.kind !== 'extension' || isRuntimeEndpoint(input.endpoint)) return input
    const manifest = extensionId ? await readActiveManifest(pool, extensionId) : undefined
    const at = addressSettings(manifest)
    if (!manifest || !at || (!signedIn && (!at.token || input.credential === runtimeCredential))) throw new V1Problem(400, 'INVALID_INPUT', 'Bad Request')
    return {
      ...input, endpoint: `${runtimeEndpointProtocol}//${manifest.id}`, credential: runtimeCredential,
      settings: { ...input.settings, [at.address]: input.endpoint, ...at.token ? { [at.token]: signedIn ? '' : input.credential } : {} },
    }
  }

  async function probeCandidate(input: ExternalEnrollment, stored?: Record<string, string>, signIn?: OAuthState) {
    if (closing.signal.aborted) throw new V1Problem(503, 'UNAVAILABLE', 'Service Unavailable')
    if (probes.size >= maximumProbes) throw new V1Problem(429, 'TRY_LATER', 'Too Many Requests', 1)
    const capabilities = await enrollmentCapabilities(input)
    const { declaration, settings } = await enrollmentSettings(input, stored)
    const context = await connectionContext(pool, declaration, settings)
    const runtimeModule = providerOf(input.kind).execution === 'sandbox' ? await readRuntimeModule(pool, input.endpoint, input.extensionId) : undefined
    if (probes.size >= maximumProbes) throw new V1Problem(429, 'TRY_LATER', 'Too Many Requests', 1)
    const probe = testConnection(input, capabilities, context, runtimeModule, signIn).finally(() => { probes.delete(probe) })
    probes.add(probe)
    return { ...await probe, settings }
  }

  async function requireTestedProvider(input: ExternalEnrollment, stored?: Record<string, string>, signIn?: OAuthState) {
    const probe = await probeCandidate(input, stored, signIn)
    if (closing.signal.aborted) throw new V1Problem(503, 'UNAVAILABLE', 'Service Unavailable')
    if (probe.result !== 'ready') throw testFailed(probe)
    return { providerInstanceId: probe.providerInstanceId, providerName: probe.providerName, settings: probe.settings }
  }

  async function reconfigure(
    id: string, current: Awaited<ReturnType<typeof readIntegrationConfiguration>>, input: IntegrationConfiguration & { settings?: Record<string, string> },
    audit: AuditActor, action: 'integration.update' | 'integration.credential', signIn?: OAuthState | null,
  ) {
    if ((!current.providerInstanceId && current.kind !== 'home-assistant') || input.kind !== current.kind) throw new V1Problem(409, 'PROVIDER_CHANGED', 'Conflict')
    // Stored settings, secrets included, only go back to the same endpoint, like the stored credential.
    // Home Assistant's settings hold no secrets, so they move with the connection to a new address (HAK-390).
    const stored = current.settingsEnvelope && (input.endpoint === current.endpoint || current.kind === 'home-assistant')
      ? JSON.parse(cipher.open(id, current.settingsEnvelope, 'settings')) as Record<string, string> : undefined
    // The extension link is fixed for the connection's life.
    const { providerInstanceId, settings } = await requireTestedProvider({ ...input, extensionId: current.extensionId }, stored, signIn ?? undefined)
    if (providerInstanceId !== (current.providerInstanceId ?? providerInstanceId)) throw new V1Problem(409, 'PROVIDER_CHANGED', 'Conflict')
    const envelope = cipher.seal(id, input.credential)
    const settingsEnvelope = settings && Object.keys(settings).length ? cipher.seal(id, JSON.stringify(settings), 'settings') : null
    // A sign-in this one takes the place of ends at the address it was made for.
    const before = signIn === undefined ? undefined : await runtimeConnection(id)
    const replaced = before ? await runtimeStore.loadOAuth(id) : null
    const updated = await auditedChange(pool, audit, action, [id], async db => {
      if (signIn !== undefined) await runtimeStore.saveOAuth(id, signIn, db)
      return replaceIntegrationConfiguration(db, id, current.version, providerInstanceId, input.name, input.endpoint, envelope, settingsEnvelope)
    })
    if (before) endSignIn(before, replaced)
    if (current.secretEnvelope && cipher.open(id, current.secretEnvelope) !== input.credential) {
      revokeReplaced(current.kind, id, current.endpoint, current.secretEnvelope)
    }
    changed(id)
    if (updated.enabled) wake(id)
    return updated
  }

  /** Connections start with device control on (ADR-025) unless the Owner turns it off. */
  async function createConnection(input: Omit<ExternalEnrollment, 'name'> & { name?: string }, audit: AuditActor, allowDeviceControl = true, signIn?: OAuthState) {
    const { providerInstanceId, providerName, settings } = await requireTestedProvider({ ...input, name: input.name ?? '' }, undefined, signIn)
    const name = input.name || await defaultConnectionName(input, providerName)
    const created = await inV1Transaction(pool, async db => {
      const extension = input.extensionId ? (await lockExtensions(db), await getExtension(db, input.extensionId)) : undefined
      const integration = await createIntegration(db, cipher, { ...input, name, settings }, providerInstanceId)
      if (signIn) await runtimeStore.saveOAuth(integration.id, signIn, db)
      // Adding a connection that runs code approves what its release asks for (HAK-511).
      if (extension?.activeVersion && input.kind === 'extension') {
        const runtime = (await getExtensionRelease(db, extension.id, extension.activeVersion))?.manifest.runtime
        if (runtime) await recordGrant(db, integration.id, extension.repository, extension.activeVersion, v1ExtensionRuntimeSchema.parse(runtime))
      }
      await recordAudit(db, audit, 'integration.create', input.extensionId ? [integration.id, input.extensionId] : [integration.id])
      if (!allowDeviceControl) return integration
      const writable = await setIntegrationWritePolicy(db, integration.id, true)
      await recordAudit(db, audit, 'integration.write.enable', [integration.id])
      return writable
    })
    wake(created.id)
    return created
  }

  return {
    observations,
    /** Which resources displays and Studio use, for extensions that follow only those. */
    use,
    markStale(id: string, generation: string, resourceId: string, capability: string) {
      const key = observations.markStale(id, generation, resourceId, capability)
      if (key === undefined) return
      changed(id, { kind: 'values', resourceIds: [resourceId] })
      const connection = connected.get(id)
      if (connection?.generation === generation) connection.session.reread?.(key)
    },
    /** A picture a resource's report names, from its connection, or undefined when the connection can't serve it. */
    async picture(id: string, generation: string, key: string, reference: string, signal: AbortSignal) {
      const connection = connected.get(id)
      if (!connection || connection.generation !== generation || closing.signal.aborted) return undefined
      return connection.session.fetchPicture?.(key, reference, AbortSignal.any([signal, closing.signal]))
    },
    /** The photos a live connection offers, or undefined when it isn't live or offers none. */
    photos(id: string) {
      return closing.signal.aborted ? undefined : connected.get(id)?.session.photos
    },
    /**
     * A resource's bounded history from its connection (HAK-211). Undefined when the connection isn't live at this
     * generation or can't report history.
     */
    async history(id: string, generation: string, key: string, request: HistoryRequest, zone: string, at?: number) {
      const connection = connected.get(id)
      if (!connection || connection.generation !== generation || closing.signal.aborted) return undefined
      return connection.session.history?.(key, request, zone, at)
    },
    /** A calendar resource's events for exact civil dates (HAK-322). Undefined when the connection can't answer. */
    async calendarRange(id: string, generation: string, key: string, range: CivilRange, maxItems: number, zone: string) {
      const connection = connected.get(id)
      if (!connection || connection.generation !== generation || closing.signal.aborted) return undefined
      if (connection.session.calendarRange) return connection.session.calendarRange(key, range, maxItems, zone)
      // An extension calendar: its latest events report, by date.
      const events = observations.latest(id, generation, key, calendarEvents)
      if (events === undefined) return { issue: { code: 'CALENDAR_UNAVAILABLE', path: '', message: 'The calendar is not connected.' } }
      const { rows: [resource] } = await pool.query<{ label: string }>(
        'SELECT label FROM haku_v1.resources WHERE integration_id = $1 AND external_key = $2 AND retired_at IS NULL', [id, key])
      return { report: rangeFromEvents(events, resource?.label ?? 'Calendar', range, maxItems, zone) }
    },
    /**
     * The location a runtime connection's module asks for and whether the Owner lowered it to approximate (HAK-207).
     * Undefined for a connection that doesn't run extension code.
     */
    async runtimeLocation(id: string) {
      const { rows: [row] } = await pool.query<{ endpoint: string; extensionId: string | null; location: 'coarse' | null }>(`
        SELECT endpoint, extension_id AS "extensionId", to_jsonb(integrations) ->> 'runtime_location' AS location
        FROM haku_v1.integrations WHERE id = $1 AND kind = 'extension' AND retired_at IS NULL
      `, [id])
      if (!row) return undefined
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
    /** What the Owner approved for a connection (HAK-511), worded for Studio's Access list. */
    async access(id: string): Promise<V1IntegrationAccess> {
      const current = await readIntegrationConfiguration(pool, id)
      if (current.kind !== 'extension') {
        const host = URL.parse(current.endpoint)?.host ?? current.endpoint
        const items: V1IntegrationAccess['items'] = [{ kind: 'host', text: `Connects to ${host}` }]
        if (current.kind === 'home-assistant') {
          items.push({ kind: 'signin', text: this.homeAssistantSignedIn(id, current.secretEnvelope) ? 'Signed in to Home Assistant' : 'Uses a long-lived access token' })
        }
        return { publisher: null, approvedVersion: null, approvedAt: null, items }
      }
      const grant = await readGrant(pool, id)
      if (!grant) return { publisher: null, approvedVersion: null, approvedAt: null, items: [] }
      const release = current.extensionId ? await getExtensionRelease(pool, current.extensionId, grant.approvedVersion) : undefined
      const labels = Object.fromEntries((release?.manifest.connection?.settings ?? []).map(setting => [setting.key, setting.label]))
      // Everything the grant allows, as the consent worded it: what it adds over code that may do nothing.
      const nothing = { ...v1ExtensionRuntimeSchema.parse({ module: grant.runtime.module }), storageBytes: 0 }
      const approximate = (await this.runtimeLocation(id))?.approximate
      const items = runtimeWidening(nothing, grant.runtime, labels).map(item =>
        item.kind === 'location' && approximate ? { ...item, text: 'Uses the household’s approximate location' } : item)
      // Code that comes with Haku has no publisher of its own to name.
      if (grant.publisher === hakuRepository) return { publisher: null, approvedVersion: null, approvedAt: grant.approvedAt, items }
      return { publisher: grant.publisher, approvedVersion: grant.approvedVersion, approvedAt: grant.approvedAt, items }
    },
    /**
     * How a connection signs in (HAK-510): Home Assistant at its address, or the OAuth sign-in its extension's code
     * declares. Null when it has none; API keys and tokens are secret settings instead.
     */
    async signIn(id: string, origin: string): Promise<V1IntegrationSignIn> {
      const current = await readIntegrationConfiguration(pool, id)
      if (current.kind === 'home-assistant') {
        return {
          strategy: 'home-assistant', provider: 'Home Assistant', host: URL.parse(current.endpoint)?.hostname ?? '', scopes: [],
          redirectUri: null, signedIn: this.homeAssistantSignedIn(id, current.secretEnvelope), problem: null, revocable: false, device: null,
        }
      }
      const found = current.kind === 'extension' ? await runtimeConnection(id) : undefined
      const oauth = found?.definition.runtime.oauth
      if (!oauth) return null
      const running = (await connected.get(id)?.session.status?.())?.oauth
      const kept = await runtimeStore.loadOAuth(id)
      return {
        strategy: oauth.flow === 'device' ? 'device' : 'oauth', provider: oauth.provider, host: runtimeOAuthHost(oauth) ?? signInBroker(found!).signInHost(), scopes: oauth.scopes,
        redirectUri: oauth.flow === 'device' ? null : signInRedirectUri(origin),
        // The running module knows whether the provider ended the sign-in; the database knows when it isn't running.
        signedIn: running?.signedIn ?? Boolean(kept && kept.ended === undefined), problem: running?.problem ?? kept?.ended ?? null,
        // At an address the Owner typed there is no signed-out state, as revokeSignIn says.
        revocable: !oauth.address, device: oauth.flow === 'device' ? signIns.deviceStatus(id) : null,
      }
    },
    /**
     * Signs a connection in again: the provider's page for the Owner's browser, or the code to show them for a device
     * sign-in. A Home Assistant connection may sign in at a new address.
     */
    async startSignIn(id: string, input: { endpoint?: string; name?: string }, ownerId: string, origin: string, audit: AuditActor): Promise<{ authorizeUrl: string } | { device: V1IntegrationDeviceSignIn }> {
      const current = await readIntegrationConfiguration(pool, id)
      if (current.kind === 'home-assistant') {
        return this.startHomeAssistantSignIn({ endpoint: input.endpoint ?? current.endpoint, name: input.name, integrationId: id, allowDeviceControl: true }, ownerId, origin)
      }
      const found = current.kind === 'extension' ? await runtimeConnection(id) : undefined
      const oauth = found?.definition.runtime.oauth
      if (!found || !oauth) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
      if (oauth.address && input.endpoint) {
        return this.startAddressSignIn({ extensionId: current.extensionId!, endpoint: input.endpoint, name: input.name, integrationId: id, allowDeviceControl: true }, ownerId, origin)
      }
      if (oauth.clientId !== runtimeOAuthHakuAddress && !found.values[oauth.clientId]) throw new V1Problem(409, 'OAUTH_CLIENT_REQUIRED', 'Conflict')
      const broker = signInBroker(found, origin)
      if (oauth.flow === 'device') {
        try {
          return {
            device: await signIns.device(id, {
              start: () => broker.startDevice(), poll: code => broker.pollDevice(code),
              keep: async tokens => {
                await runtimeStore.saveOAuth(id, tokens)
                await inV1Transaction(pool, db => recordAudit(db, audit, 'integration.oauth-sign-in', [id]))
                await restart(id)
              },
            }),
          }
        } catch (error) {
          if (error instanceof V1Problem) throw error
          throw new V1Problem(502, 'OAUTH_EXCHANGE_FAILED', 'Bad Gateway', undefined, {
            providerError: providerCode((error as { oauthError?: string }).oauthError) ?? 'unreachable',
          })
        }
      }
      const redirectUri = signInRedirectUri(origin)
      const { state, challenge } = signIns.begin(ownerId, { strategy: 'oauth', integrationId: id, redirectUri })
      try { return { authorizeUrl: await broker.authorizeUrl({ redirectUri, state, challenge }) } }
      catch (error) {
        // The address isn't one Haku may use, or can't be found.
        throw new V1Problem(422, 'INTEGRATION_TEST_FAILED', 'Unprocessable Content', undefined, { testResult: 'unreachable', testMessage: (error as Error).message })
      }
    },
    /**
     * Starts Sign in with Home Assistant: checks the address against the connection policy and returns Home Assistant's
     * login page, where the Owner's browser goes. Haku's origin is the client ID, so nothing is registered there.
     */
    async startHomeAssistantSignIn(input: HomeAssistantSignIn, ownerId: string, origin: string) {
      try { await resolveHomeAssistantSocket(input.endpoint, socketOptions) }
      catch (error) {
        const testResult = error instanceof EndpointError && error.reason !== 'unreachable' ? 'restrictedEndpoint' : 'unreachable'
        throw new V1Problem(422, 'INTEGRATION_TEST_FAILED', 'Unprocessable Content', undefined, { testResult })
      }
      if (input.integrationId) {
        const current = await readIntegrationConfiguration(pool, input.integrationId)
        if (current.kind !== 'home-assistant') throw new V1Problem(409, 'PROVIDER_CHANGED', 'Conflict')
      }
      const { state, challenge } = signIns.begin(ownerId, { strategy: 'home-assistant', ...input })
      return {
        authorizeUrl: homeAssistantAuthorizeUrl(input.endpoint, {
          response_type: 'code', client_id: homeAssistantClientId(origin), redirect_uri: signInRedirectUri(origin), state,
          code_challenge: challenge, code_challenge_method: 'S256',
        }),
      }
    },
    /** Starts signing in on the page at an address the Owner typed, for an extension that declares it signs in there. */
    async startAddressSignIn(input: Omit<Extract<PendingSignIn, { strategy: 'address' }>, 'strategy' | 'redirectUri'>, ownerId: string, origin: string) {
      const found = await extensionAt(input.extensionId, input.endpoint)
      if (!found) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
      const redirectUri = signInRedirectUri(origin)
      const { state, challenge } = signIns.begin(ownerId, { strategy: 'address', ...input, redirectUri })
      try { return { authorizeUrl: await signInBroker(found, origin).authorizeUrl({ redirectUri, state, challenge }) } }
      catch (error) {
        throw new V1Problem(422, 'INTEGRATION_TEST_FAILED', 'Unprocessable Content', undefined, { testResult: error instanceof NotFound ? 'unreachable' : 'restrictedEndpoint' })
      }
    },
    /**
     * Finishes a redirect sign-in when the provider sends the Owner back to the one callback. The state says which
     * strategy keeps the result. Returns the connection's id; a failure carries it too, so Studio returns there.
     */
    async finishSignIn(state: string, code: string | null, providerError: string | null, ownerId: string, origin: string, audit: AuditActor) {
      const pending = signIns.take(state, ownerId)
      const context = { integrationId: pending.integrationId, strategy: pending.strategy }
      if (providerError || !code) {
        throw Object.assign(new V1Problem(400, 'OAUTH_DENIED', 'Bad Request'), { ...context, providerError: providerCode(providerError) })
      }
      if (pending.strategy === 'oauth') {
        const id = pending.integrationId
        const found = await runtimeConnection(id)
        if (!found?.definition.runtime.oauth) throw Object.assign(new V1Problem(404, 'NOT_FOUND', 'Not Found'), context)
        let tokens
        try { tokens = await signInBroker(found, origin).exchangeCode(code, pending.verifier, pending.redirectUri) }
        catch (error) {
          // The provider's own error code, such as invalid_client or redirect_uri_mismatch, tells the Owner what to fix.
          throw Object.assign(new V1Problem(502, 'OAUTH_EXCHANGE_FAILED', 'Bad Gateway'), { ...context, providerError: providerCode((error as { oauthError?: string }).oauthError) })
        }
        const replaced = await runtimeStore.loadOAuth(id)
        await runtimeStore.saveOAuth(id, tokens)
        await inV1Transaction(pool, db => recordAudit(db, audit, 'integration.oauth-sign-in', [id]))
        await restart(id)
        endSignIn(found, replaced)
        return { id, strategy: pending.strategy }
      }
      if (pending.strategy === 'address') {
        const { extensionId, endpoint } = pending
        const found = await extensionAt(extensionId, endpoint)
        if (!found) throw Object.assign(new V1Problem(404, 'NOT_FOUND', 'Not Found'), context)
        let tokens
        try { tokens = await signInBroker(found, origin).exchangeCode(code, pending.verifier, pending.redirectUri) }
        catch (error) {
          throw Object.assign(new V1Problem(502, 'OAUTH_EXCHANGE_FAILED', 'Bad Gateway'), { ...context, providerError: providerCode((error as { oauthError?: string }).oauthError) ?? 'unreachable' })
        }
        try {
          const current = pending.integrationId ? await readIntegrationConfiguration(pool, pending.integrationId) : undefined
          const input = await atAddress({ kind: 'extension' as const, name: pending.name || (current?.name ?? ''), endpoint, credential: runtimeCredential }, extensionId, true)
          const id = current ? (await reconfigure(pending.integrationId!, current, input, audit, 'integration.credential', tokens)).id
            : (await createConnection({ ...input, extensionId, name: pending.name }, audit, pending.allowDeviceControl, tokens)).id
          await inV1Transaction(pool, db => recordAudit(db, audit, 'integration.oauth-sign-in', [id]))
          return { id, strategy: pending.strategy }
        } catch (error) {
          // The sign-in isn't kept, so it shouldn't stay in the account's profile either.
          endSignIn(found, tokens)
          if (error instanceof V1Problem) Object.assign(error, context)
          throw error
        }
      }
      // Home Assistant: trade the code for a refresh token at the address the sign-in started on, then add the
      // connection, or replace a connection's credential after checking it reaches the same Home Assistant user.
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
        return { id, strategy: pending.strategy }
      } catch (error) {
        // The sign-in isn't kept, so it shouldn't stay in the Home Assistant user's profile either.
        void revokeHomeAssistantSignIn(pending.endpoint, credential, socketOptions)
        if (error instanceof V1Problem) Object.assign(error, context)
        throw error
      }
    },
    /** Revokes a connection's sign-in: forgets its tokens and restarts its module, signed out. */
    async revokeSignIn(id: string, audit: AuditActor) {
      const current = await readIntegrationConfiguration(pool, id)
      const found = current.kind === 'extension' ? await runtimeConnection(id) : undefined
      const oauth = found?.definition.runtime.oauth
      // A sign-in at an address the Owner typed is the connection's credential, as Home Assistant's is: there is no
      // signed-out state, and removing the connection ends the sign-in there.
      if (current.kind === 'home-assistant' || oauth?.address) throw new V1Problem(409, 'SIGN_IN_NOT_REVOCABLE', 'Conflict')
      if (!found || !oauth) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
      signIns.forget(id)
      const ended = await runtimeStore.loadOAuth(id)
      await runtimeStore.saveOAuth(id, null)
      await inV1Transaction(pool, db => recordAudit(db, audit, 'integration.oauth-sign-out', [id]))
      await restart(id)
      endSignIn(found, ended)
    },
    /**
     * The address of a connection whose extension signs in there, whether it did (or uses a token), and the settings
     * that hold the two. Undefined for any other connection.
     */
    async address(id: string, current: Awaited<ReturnType<typeof readIntegrationConfiguration>>) {
      if (current.kind !== 'extension' || !current.extensionId) return undefined
      const at = addressSettings(await readActiveManifest(pool, current.extensionId))
      if (!at) return undefined
      const stored: Record<string, string> = current.settingsEnvelope ? this.openSettings(id, current.settingsEnvelope) : {}
      return { endpoint: stored[at.address] ?? '', signedIn: Boolean(await runtimeStore.loadOAuth(id)), settings: [at.address, at.token] }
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
    /** What the module left behind when it stopped, or undefined while it runs. */
    runtimeStop(id: string) {
      return stopped.get(id)
    },
    invoke(id: string, generation: string, invocation: ProviderInvocation, signal: AbortSignal): Promise<InvocationOutcome> {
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
    subscribe(listener: (integrationId: string, change: IntegrationChange) => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    async start() {
      lastHousehold = await currentHousehold()
      if (socketOptions?.hakuStatus) await ensureHakuIntegration(pool, cipher)
      for (const id of await resetIntegrations(pool)) wake(id)
    },
    async close() {
      closing.abort()
      use.close()
      for (const worker of workers.values()) worker.wake?.abort()
      await Promise.all([...probes, ...[...workers.values()].map(worker => worker.done)])
    },
    /** `forgetReports` when the new release reads them differently: what the old one reported would no longer fit. */
    refreshExtension(integrationIds: string[], forgetReports = false) {
      for (const id of integrationIds) {
        if (forgetReports) observations.forget(id)
        changed(id)
        wake(id)
      }
    },
    /**
     * Saves an extension's settings from the integration's Settings tab (doc 12). Values left out keep what's stored.
     * Plain settings apply to the running module without a reconnect; a new secret, or a connection that isn't running,
     * reconnects so the module starts with them.
     */
    async updateSettings(id: string, input: Record<string, string>, audit: AuditActor) {
      const current = await readIntegrationConfiguration(pool, id)
      const declaration = await readSettingsDeclaration(pool, current.kind, current.extensionId)
      if (!declaration?.settings?.length) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
      // The address and its token change together, with Edit connection: a saved token never goes to another address.
      if ((await this.address(id, current))?.settings.some(key => key && key in input)) throw new V1Problem(400, 'INVALID_INPUT', 'Bad Request')
      const stored = current.settingsEnvelope ? JSON.parse(cipher.open(id, current.settingsEnvelope, 'settings')) as Record<string, string> : {}
      const settings = resolveConnectionSettings(declaration, input, stored)
      // The running module's requests use the secrets and links it started with, so a change to one starts it again.
      const links = (value = '[]') => JSON.stringify([...readAddresses(value).map(({ id, url, account }) => [id, url, account]), ...readAddressAccounts(value).map(({ id, url, username, password }) => [id, url, username, password])].sort())
      const secretChanged = declaration.settings.some(setting => setting.secret ? (settings[setting.key] ?? '') !== (stored[setting.key] ?? '')
        : setting.type === 'addresses' && links(settings[setting.key]) !== links(stored[setting.key]))
      // A new API key is tried first, so a mistyped one never takes the place of the stored one (HAK-540). Only a refusal
      // stops the save: the service may be down, and the key right.
      const key = declaration.apiKey?.setting
      if (key && settings[key] !== stored[key]) {
        const probe = await probeCandidate({ ...current, credential: current.secretEnvelope ? cipher.open(id, current.secretEnvelope) : '', settings: input }, stored)
        if (probe.result === 'invalidCredentials') throw testFailed(probe)
      }
      const settingsEnvelope = Object.keys(settings).length ? cipher.seal(id, JSON.stringify(settings), 'settings') : null
      const updated = await auditedChange(pool, audit, 'integration.update', [id], db => replaceIntegrationSettings(db, id, current.version, settingsEnvelope))
      // A new password gets its chance at once.
      if (secretChanged) refusedAccounts.delete(id)
      const live = connected.get(id)
      const applied = !secretChanged && current.kind === 'extension' && live?.session.applySettings
        ? await live.session.applySettings(settings).catch(() => false) : false
      if (!applied && updated.enabled) await restart(id)
      else changed(id)
      return updated
    },
    /**
     * Search results for a `choices` setting, from the connection's running module (doc 12). `draft` holds the plain
     * settings as the Owner has them on screen; secrets always come from what's stored.
     */
    async searchSettingOptions(id: string, key: string, query: string, draft: Record<string, string>) {
      const current = await readIntegrationConfiguration(pool, id)
      const declaration = await readSettingsDeclaration(pool, current.kind, current.extensionId)
      const setting = declaration?.settings?.find(entry => entry.key === key)
      if (!setting || setting.type !== 'choices') throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
      const stored = current.settingsEnvelope ? JSON.parse(cipher.open(id, current.settingsEnvelope, 'settings')) as Record<string, string> : {}
      const plain = Object.fromEntries(Object.entries(draft).filter(([name]) => declaration!.settings!.some(entry => entry.key === name && !entry.secret)))
      let values: Record<string, string>
      try { values = resolveConnectionSettings({ ...declaration!, settings: declaration!.settings!.map(entry => ({ ...entry, required: false })) }, plain, stored) }
      catch { values = stored }
      const session = connected.get(id)?.session
      if (!session?.options) throw new V1Problem(409, 'INTEGRATION_NOT_CONNECTED', 'Conflict')
      const running = searches.get(id) ?? 0
      if (running >= maximumSearches) throw new V1Problem(429, 'TRY_LATER', 'Too Many Requests', 1)
      searches.set(id, running + 1)
      try {
        const options = await session.options(key, query, values)
        if (!options) throw new V1Problem(409, 'INTEGRATION_NOT_CONNECTED', 'Conflict')
        return { options }
      } catch (error) {
        if (error instanceof V1Problem) throw error
        throw new V1Problem(422, 'SETTING_SEARCH_FAILED', 'Unprocessable Content', undefined, { testMessage: moduleProblem(error) ?? 'The extension could not search.' })
      } finally {
        const left = (searches.get(id) ?? 1) - 1
        if (left) searches.set(id, left)
        else searches.delete(id)
      }
    },
    /** A connection's stored settings, for the Owner's edit form. */
    openSettings(id: string, envelope: string) {
      return JSON.parse(cipher.open(id, envelope, 'settings')) as Record<string, string>
    },
    /** Dropped reports and events for a connection since the server started. */
    rejectedReports(id: string) {
      return rejected.get(id) ?? 0
    },
    restarts(id: string) {
      return restarts.get(id) ?? 0
    },
    /** The reason a connection with refused credentials gives, when its extension has one. */
    keyProblem(integration: { id: string; status: string }) {
      return integration.status === 'invalidCredentials' ? keyProblems.get(integration.id) : undefined
    },
    resourcesOmitted(id: string) {
      return omittedResources.get(id)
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
    /** Asks an extension's module what a pasted link is, in a sandbox of its own that knows only that link (HAK-554). */
    checkAddress: (extensionId: string, key: string, url: string) =>
      addressCheck(extensionId, key, (module, setting, options) => checkPastedAddress(module, setting, url, options)),
    /** Signs in to a calendar server the Owner typed, before anything is saved (HAK-557). */
    checkAccount: (extensionId: string, key: string, account: { url: string; username: string; password: string }) =>
      addressCheck(extensionId, key, (module, setting, options) => checkAccount(module, setting.key, account, options)),
    /**
     * Lists a saved account's calendars with its stored password, or a new one the Owner typed. Each says which saved
     * one it is.
     */
    async checkSavedAccount(id: string, key: string, accountId: string, password?: string) {
      const current = await readIntegrationConfiguration(pool, id)
      const stored = current.settingsEnvelope ? JSON.parse(cipher.open(id, current.settingsEnvelope, 'settings')) as Record<string, string> : {}
      const account = readAddressAccounts(stored[key] ?? '[]').find(entry => entry.id === accountId)
      if (!account || !current.extensionId) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
      const certificates = (await runtimeConnection(id))?.certificates
      const answer = await addressCheck(current.extensionId, key, (module, setting, options) =>
        checkAccount(module, setting.key, { ...account, ...password === undefined ? {} : { password } }, options, certificates))
      if (answer.result !== 'found') return answer
      const saved = new Map(readAddresses(stored[key]!).filter(item => item.account === accountId).map(item => [item.url, item.id]))
      return { ...answer, calendars: answer.calendars.map(calendar => ({ ...calendar, ...saved.has(calendar.url) ? { id: saved.get(calendar.url) } : {} })) }
    },
    /** The accounts whose server no longer takes the saved password, by id. */
    refusedAccounts: (id: string, key: string) => new Set([...refusedAccounts.get(id)?.keys() ?? []].filter(at => at.startsWith(`${key}.`)).map(at => at.slice(key.length + 1))),
    /** Tests the address of an extension that signs in there, before the Owner does. */
    async testSignInAddress(extensionId: string, endpoint: string) {
      const at = addressSettings(await readActiveManifest(pool, extensionId))
      if (!at) throw new V1Problem(404, 'NOT_FOUND', 'Not Found')
      return this.testAddress(extensionId, at.address, endpoint)
    },
    /** Tests a Home Assistant address before the Owner enters its token. */
    async testEndpoint(endpoint: string) {
      if (addressTests >= maximumProbes) throw new V1Problem(429, 'TRY_LATER', 'Too Many Requests', 1)
      addressTests += 1
      try { return await testEndpoint(endpoint, socketOptions) }
      finally { addressTests -= 1 }
    },
    async test(typed: ExternalEnrollment) {
      const probe = await probeCandidate(await atAddress(typed, typed.extensionId))
      return { result: probe.result, capabilities: probe.capabilities, ...('message' in probe && probe.message ? { message: probe.message } : {}) }
    },
    /**
     * The household's location or time zone may have changed: reconnect the modules whose extensions ask for it, or
     * read calendars by its days, so they start with the new one. Other household changes, such as formats, leave them connected.
     */
    async householdChanged() {
      const before = lastHousehold
      const household = lastHousehold = await currentHousehold()
      if (!before) return
      const moved = household[0] !== before[0], rezoned = household[1] !== before[1]
      if (!moved && !rezoned) return
      const { rows } = await pool.query<{ id: string }>(`
        SELECT integration.id FROM haku_v1.integrations AS integration
        JOIN haku_v1.extensions AS extension ON extension.id = integration.extension_id
        JOIN haku_v1.extension_releases AS release ON release.extension_id = extension.id AND release.version = extension.active_version
        WHERE integration.kind = 'extension' AND integration.enabled AND integration.retired_at IS NULL
          AND (($1 AND (release.manifest -> 'connection' ->> 'household')::boolean IS TRUE)
            OR ($2 AND (release.manifest -> 'runtime' ->> 'calendar')::boolean IS TRUE))
      `, [moved, rezoned])
      for (const { id } of rows) wake(id)
    },
    /** Connections start with device control on (ADR-025) unless the Owner turns it off. */
    async create(input: Omit<ExternalEnrollment, 'name'> & { name?: string }, audit: AuditActor, allowDeviceControl = true) {
      typedCredential(input.kind, input.credential)
      return createConnection(await atAddress(input, input.extensionId), audit, allowDeviceControl)
    },
    async update(id: string, typed: IntegrationUpdate, audit: AuditActor) {
      const current = await readIntegrationConfiguration(pool, id)
      const address = await this.address(id, current)
      if (address?.settings.some(key => key && key in (typed.settings ?? {}))) throw new V1Problem(400, 'INVALID_INPUT', 'Bad Request')
      if (address && typed.kind === 'extension' && typed.credential !== undefined && !isRuntimeEndpoint(typed.endpoint)) {
        return reconfigure(id, current, await atAddress({ ...typed, credential: typed.credential }, current.extensionId), audit, 'integration.update', null)
      }
      const input = address && typed.endpoint === address.endpoint ? { ...typed, endpoint: current.endpoint } : typed
      const { credential } = input
      if (credential !== undefined) typedCredential(input.kind, credential)
      if (credential !== undefined) return reconfigure(id, current, { ...input, credential }, audit, 'integration.update')
      if (input.kind !== current.kind) throw new V1Problem(409, 'PROVIDER_CHANGED', 'Conflict')
      // The stored credential is never sent to a new endpoint: a new address needs the credential again.
      if (input.endpoint !== current.endpoint) throw new V1Problem(409, 'INTEGRATION_CREDENTIAL_REQUIRED', 'Conflict')
      // New settings at the same endpoint reconnect with the stored credential.
      if (input.settings && current.secretEnvelope) {
        return reconfigure(id, current, { ...input, credential: cipher.open(id, current.secretEnvelope) }, audit, 'integration.update')
      }
      // Extension code has no token, so after a restore cleared the stored placeholder, entering its settings again is enough.
      if (input.settings && current.kind === 'extension') {
        return reconfigure(id, current, { ...input, credential: runtimeCredential }, audit, 'integration.update')
      }
      if (input.name === current.name) return readIntegration(pool, id)
      // Only the name changes, so the live session and its catalog stay as they are.
      const renamed = await auditedChange(pool, audit, 'integration.update', [id], db => renameIntegration(db, id, current.version, input.name))
      changed(id)
      return renamed
    },
    async rotate(id: string, credential: string, audit: AuditActor) {
      const current = await readIntegrationConfiguration(pool, id)
      typedCredential(current.kind, credential)
      const address = await this.address(id, current)
      if (address) {
        return reconfigure(id, current, await atAddress({ kind: current.kind, name: current.name, endpoint: address.endpoint, credential }, current.extensionId),
          audit, 'integration.credential', null)
      }
      return reconfigure(id, current, { name: current.name, endpoint: current.endpoint, kind: current.kind, credential },
        audit, 'integration.credential')
    },
    async reconnect(id: string, audit: AuditActor) {
      await auditedChange(pool, audit, 'integration.reconnect', [id], db => requestIntegrationReconnect(db, id))
      changed(id)
      wake(id)
    },
    async retire(id: string, audit: AuditActor) {
      const retired = await beforeRetire(id)
      await auditedChange(pool, audit, 'integration.retire', [id], db => retireIntegration(db, id))
      retired()
    },
    beforeRetire,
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
