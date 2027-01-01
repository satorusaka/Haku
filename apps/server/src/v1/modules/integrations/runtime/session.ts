// A runtime module as a connection (ADR-041, HAK-205). What the module returns goes
// through the provider ingress, so catalog limits, capability checks and report schemas apply before Haku keeps it.
import { createHash, randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { choiceCodeMax, parseSettingFields, providerBatchSize, v2StandardCapabilities } from '@haku/contracts'
import { historyWindowSpan, negotiateHistory } from '@haku/contracts/widgets'
import type { CivilRange, HistoryRequest, WidgetReportSettings } from '@haku/contracts/widgets'
import { shapeCalendarRange } from '@haku/extension-host/calendar-dates'
import type { CalendarDatesOutcome } from '@haku/extension-host/calendar-dates'
import { shapeHistory } from '@haku/extension-host/history'
import type { RuntimeHistoryOutcome } from '@haku/extension-host/history'
import { askReport } from '@haku/extension-host/check'
import type { ReportOutcome } from '../../runtime/reports.ts'
import type { PhotoImage, PhotoPick, ProviderFrame, ProviderInvocation, ProviderResource, V2CapabilityRegistry } from '@haku/contracts'
import { ProviderProtocolError, createProviderIngress } from '../provider-ingress.ts'
import { EndpointError } from '../endpoint-policy.ts'
import type { ConnectionContext } from '../connection-context.ts'
import type { ProviderEvent, ProviderSessionOutcome } from '../provider-events.ts'
import type { OAuthState } from '@haku/extension-host/broker'
import { startRunner } from '@haku/extension-host/host'
import { keysPerCall } from '@haku/extension-host/protocol'
import type { RunnerHandler } from '@haku/extension-host/protocol'
import type { Runner } from '@haku/extension-host/host'
import { CatalogError, createResourceList } from '@haku/extension-host/resources'
import { PhotoSourceError, readPhotoPage, resolvePhotos, samplePhotos } from '@haku/extension-host/photos'
import { eventBytes, eventsForCall } from '@haku/extension-host/connections'
import type { ConnectionEvent } from '@haku/extension-host/connections'
import type { RuntimeModuleDefinition, RuntimeModuleRegistry } from '@haku/extension-host/registry'
import type { RuntimeStore } from './store.ts'

/** Consecutive failed refreshes before the connection goes offline and the lifecycle backs off. */
const breakerFailures = 5
/** The least time between two writes of single resource changes, so a busy module's changes are saved together. */
const changeIntervalMs = 250
/** How long a live module's connection may be away before the integration counts as offline and starts over. */
const liveAwayMs = 60_000
/** The most connection events Haku queues while the module catches up. */
const eventQueue = 500
/**
 * The most messages that wait for a live module (HAK-563). Past either limit Haku drops all of them, waits for the rush to
 * pass and has the module read everything again: keeping only some would lose the last change of a value.
 */
const liveQueue = { messages: 20_000, bytes: 16 * 1024 * 1024 }
const rushMs = 500
/** The least time between two lists a module asks for with `ctx.resources.reload`. */
const relistGapMs = 10_000
const frameKinds = new Set(['catalog', 'resources.changed', 'observations', 'baseline.end', 'result', 'ready'])
/** The most capabilities a module's ready frame advertises. */
const maxReadyCapabilities = 64
/** The most search results a module's `options` handler returns (doc 12). */
const optionsMax = 50
export type { RuntimeHistoryOutcome } from '@haku/extension-host/history'
import type { EventSink } from '@haku/extension-host/events'

/** What a session calls. The steps of a sign-in run apart from it (module-sign-in.ts). */
type SessionHandler = Exclude<RunnerHandler, `signIn.${string}` | 'identify'>

export type RuntimeOptions = {
  /** The kill switch: HAKU_EXTENSION_RUNTIME=off refuses every module, installed or registered. */
  runtimeDisabled?: boolean
  /** Development registry modules, by name. Installed extensions bring their own module with the connection. */
  runtimeModules?: RuntimeModuleRegistry
  /** Host names and addresses a module may never use as a local device, such as Haku's database. */
  runtimeReservedHosts?: Pick<ReadonlySet<string>, 'has'>
  /** Where connections keep their module's store. Without it, or for a connection test, the store lives in memory. */
  runtimeStore?: RuntimeStore
  /**
   * Where a connection's `ctx.events` go (HAK-264): the display events engine (HAK-326). Without one, as in a
   * connection test, the gate still checks each raise and then drops it.
   */
  runtimeEvents?: (integrationId: string) => EventSink
  /** Hears each line of a saved connection's log, which the status page keeps only the last of. */
  onLog?: (level: string, message: string) => void
  /** Tests only. */
  runtimeTesting?: Pick<Parameters<typeof startRunner>[0], 'resolve' | 'ca' | 'route' | 'limits'> & { refreshMs?: number; pingMs?: number; awayMs?: number; liveQueue?: { messages: number; bytes: number }; relistMs?: number; devicePollMs?: number }
}
type Connection = {
  integrationId: string
  generation: string
  endpoint: string
  capabilities?: V2CapabilityRegistry
  onRejected?: (count: number) => void
  /** When accounts' passwords were refused, and who hears when that changes (HAK-557). */
  refusedAccounts?: Map<string, number>
  onAccounts?: () => void
  /** Hears when a live module's connections come up or go down (HAK-562). */
  onLive?: (up: boolean) => void
  /** The keys of the connection's resources in use, for a module that follows only those (HAK-564). A test has none. */
  used?: () => Promise<ReadonlySet<string>>
  /** Hears which resources the module follows, before it does. */
  onFollow?: (keys: readonly string[]) => void
  context?: ConnectionContext
  /** The linked extension's installed module, when the endpoint names that extension. */
  runtimeModule?: RuntimeModuleDefinition
  /** A saved connection, as opposed to a test of one: only it keeps its module's store. */
  persistent?: boolean
  /** The Owner chose approximate location for this connection, whatever the module asks for (HAK-207). */
  runtimeLocation?: 'coarse'
  /** Device certificates the Owner trusted for this connection, SHA-256 by origin such as https://192.168.1.20:5001. */
  runtimeCertificates?: Record<string, string>
}
/** What the status page shows for a runtime connection (HAK-207). Counts are since the module last started. */
export type RuntimeStatus = {
  module: string
  startedAt: string
  lastRefreshAt: string | null
  calls: Record<SessionHandler, number>
  failedCalls: number
  budgetHits: number
  requests: number
  refused: number
  refusedBy: Record<string, number>
  bytesIn: number
  openConnections: number
  droppedMessages: number
  /** Device certificates refused because the Owner hasn't trusted them, newest per origin. */
  untrustedCertificates: { origin: string; fingerprint: string; at: string }[]
  /** Its process's memory, the engine's share of it, and recent CPU as a percentage of one core (HAK-516). */
  usage: { memoryBytes: number; engineBytes: number; cpuPercent: number } | null
  /** The OAuth sign-in, when the module declares one (HAK-212). */
  oauth: { signedIn: boolean; signedInAt: string | null; problem: string | null } | null
  logs: { at: string; level: string; message: string }[]
}
const logLines = 50

type Observation = Extract<ProviderFrame, { type: 'observations' }>['observations'][number]


export class RuntimeModuleError extends Error {
  /** The field of a form the module named with `ctx.fieldError`. */
  readonly field: string | undefined
  constructor(message: string, field?: string) {
    super(message)
    this.field = field
  }
}
/** The module says the service refused the Owner's API key (HAK-540). */
class KeyRejected extends RuntimeModuleError {}

/** A module's error as the Owner reads it: its message without the error's name, such as "Error: ". */
export function moduleProblem(error: unknown) {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : ''
  return message.replace(/^(?:[A-Z]\w*)?Error: /, '').trim().slice(0, 300) || undefined
}

/** The Owner may lower a module's location precision to approximate, never raise it. */
export function grantedRuntime(runtime: RuntimeModuleDefinition['runtime'], location: 'coarse' | undefined) {
  return location === 'coarse' && runtime.household === 'precise' ? { ...runtime, household: 'coarse' as const } : runtime
}

/** What a module's `options` handler returned, kept to items Studio can show. Anything else is dropped. */
function readOptions(value: unknown) {
  if (!Array.isArray(value)) throw new RuntimeModuleError('options must return a list.')
  const text = (item: unknown, max: number) => typeof item === 'string' && item.trim() && item.length <= max && !/[\p{Cc}\p{Cs}]/u.test(item) ? item.trim() : undefined
  const out: { value: string; label: string; detail?: string; meta?: string; group?: string; code?: string }[] = []
  const seen = new Set<string>()
  for (const item of value.slice(0, optionsMax)) {
    if (!item || typeof item !== 'object') continue
    const entry = item as Record<string, unknown>
    const value = text(entry.value, 64)
    const label = text(entry.label, 120)
    if (!value || !label || seen.has(value)) continue
    seen.add(value)
    const detail = text(entry.detail, 120)
    const meta = text(entry.meta, 32)
    const group = text(entry.group, 40)
    const code = text(entry.code, choiceCodeMax)
    out.push({ value, label, ...(detail ? { detail } : {}), ...(meta ? { meta } : {}), ...(group ? { group } : {}), ...(code ? { code } : {}) })
  }
  return out
}

/** A stable provider identity per module, so the connection's test and its later sessions agree. */
export function providerInstanceFor(name: string) {
  const hex = createHash('sha256').update(`haku-runtime:${name}`).digest('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${(8 + (parseInt(hex[16], 16) & 3)).toString(16)}${hex.slice(17, 20)}-${hex.slice(20, 32)}`
}

export async function connectRuntimeModule(
  connection: Connection,
  onUpdate: (update: ProviderEvent, signal: AbortSignal) => Promise<void>,
  options: RuntimeOptions = {},
) {
  const name = URL.parse(connection.endpoint)?.hostname ?? ''
  const definition = options.runtimeDisabled ? undefined
    : connection.runtimeModule?.name === name ? connection.runtimeModule : options.runtimeModules?.get(name)
  // Off, or not registered: the connection can't work until the Owner fixes it, so don't retry quickly.
  if (!definition) throw new EndpointError('restrictedEndpoint')
  const ingress = createProviderIngress(connection.capabilities, reject)
  const lifetime = new AbortController()
  const signal = lifetime.signal
  let baseline = false
  /** The resources are recorded, so `message` may report on them. */
  let listed = false
  let runner: Runner | undefined
  const saved = connection.persistent ? options.runtimeStore : undefined
  let events: ConnectionEvent[] = []
  let dropped = 0
  let delivering = false
  let emitting: Promise<unknown> = Promise.resolve()
  const startedAt = new Date().toISOString()
  let lastRefreshAt: string | null = null
  const calls: RuntimeStatus['calls'] = { catalog: 0, refresh: 0, follow: 0, invoke: 0, message: 0, history: 0, calendar: 0, report: 0, options: 0, check: 0, browse: 0, search: 0, resolve: 0 }
  let failedCalls = 0
  let budgetHits = 0
  let droppedTotal = 0
  const logs: RuntimeStatus['logs'] = []
  /** Why the module stopped, in its own words where it gave some, for the Owner adding or fixing the connection. */
  let problem: string | undefined
  /** The last error a handler gave, for when too many in a row end the connection. */
  let lastError: string | undefined
  /** Set once the service refused the key, by whichever handler heard it first. The connection then stops. */
  let refused: KeyRejected | undefined
  let refuse: (error: KeyRejected) => void = () => {}
  const refusal = new Promise<never>((_, reject) => { refuse = reject })
  refusal.catch(() => {})
  function log(level: string, message: string) {
    logs.push({ at: new Date().toISOString(), level, message })
    if (logs.length > logLines) logs.shift()
    options.onLog?.(level, message)
  }

  /** Counts reports Haku refused, and logs each reason once: the next refresh would repeat it. */
  const refusals = new Set<string>()
  function reject(count: number, problems: string[]) {
    connection.onRejected?.(count)
    for (const problem of problems) {
      if (refusals.has(problem) || refusals.size >= logLines) continue
      refusals.add(problem)
      log('error', `Report refused: ${problem}`.slice(0, 500))
    }
  }

  /** The key or the sign-in no longer works, so the connection stops until the Owner replaces it. */
  function stopForOwner(reason: string) {
    if (refused) return
    refused = new KeyRejected(reason)
    refuse(refused)
  }

  /** Calls a handler, counting it, its failures and its budget hits for the status page. */
  async function call(handler: SessionHandler, args: unknown[], values?: Record<string, string>) {
    calls[handler]++
    const result = await runner!.call(handler, args, values)
    if (result.error) {
      failedCalls++
      if (/CPU budget|No answer within|Result over/.test(result.error)) budgetHits++
      log('error', `${handler}: ${result.error}`)
      lastError = result.error
    }
    if (result.keyRejected !== undefined) stopForOwner(result.keyRejected)
    return result
  }

  function gaveUp() {
    problem = moduleProblem(lastError)
    return 'offline' as const
  }

  /** Frames go to the ingress one at a time, in order, whichever handler produced them. */
  function emit(frame: Record<string, unknown>) {
    const next = emitting.then(async () => {
      signal.throwIfAborted()
      if (!frameKinds.has(String(frame.type))) throw new ProviderProtocolError('Unknown frame.')
      const update = ingress.accept(frame)
      if (update) await onUpdate(update, signal)
    })
    emitting = next.catch(() => {})
    return next
  }

  async function report(value: unknown) {
    if (value == null) return
    const items = observations(value)
    for (let index = 0; index < items.length; index += providerBatchSize) {
      await emit({ type: 'observations', observations: items.slice(index, index + providerBatchSize) })
    }
  }

  /** A live module's values are fresh while its connections are up. After they were away, everything is read again. */
  const { live } = definition.runtime
  let up = false
  let away: NodeJS.Timeout | undefined
  let leave: (error: RuntimeModuleError) => void = () => {}
  const gone = new Promise<never>((_, reject) => { leave = reject })
  gone.catch(() => {})
  let unread = false
  /** What is in use may have changed since the module last heard. */
  let useChanged = false
  /** The module asked for its resources to be listed again. */
  let listAgain = false
  /** The same, from a `message` call that hasn't finished. */
  let listAfter = false
  /** Taps the module is handling. What it asks for then needn't wait: the gap is for a module that asks all the time by itself. */
  let taps = 0
  let listAtOnce = false
  /** Resources the service doesn't push are due for a reading. */
  let timedDue = false
  let wake = () => {}
  function readAgain() {
    unread = true
    wake()
  }
  function usageChanged() {
    if (live !== 'used') return
    useChanged = true
    wake()
  }
  function reload() {
    if (list.listing) return 'The resources are being listed already.'
    if (taps) listAtOnce = true
    if (delivering) listAfter = true
    else {
      listAgain = true
      wake()
    }
    return undefined
  }
  /** Notices whether the connections are up now, and answers whether they just came up. */
  function follow(reason?: string) {
    if (!live || !runner || runner.connections.up === up) return false
    up = !up
    clearTimeout(away)
    connection.onLive?.(up)
    if (!up && runner.connections.open) away = setTimeout(() => leave(new RuntimeModuleError(reason ?? 'The connection closed and did not come back.')), options.runtimeTesting?.awayMs ?? liveAwayMs)
    return up
  }

  let queuedBytes = 0
  let rushing = false
  /** Queues a live module's event, or drops every message when it falls too far behind. */
  function queueLive(event: ConnectionEvent) {
    if (rushing && event.type === 'message') {
      dropped++
      droppedTotal++
      return
    }
    events.push(event)
    queuedBytes += eventBytes(event)
    const most = options.runtimeTesting?.liveQueue ?? liveQueue
    if (events.length <= most.messages && queuedBytes <= most.bytes) return
    const kept = events.filter(({ type }) => type !== 'message')
    dropped += events.length - kept.length
    droppedTotal += events.length - kept.length
    log('warn', `The extension fell behind by ${events.length} messages, so everything is read again.`)
    events = kept
    queuedBytes = 0
    rushing = true
    // Messages queue again before the module hears of it, so none is lost between its new reading and what follows.
    setTimeout(() => {
      rushing = false
      void deliver()
    }, rushMs).unref()
  }

  /** Queues what happened on a connection. The oldest messages give way when the module falls behind. */
  function queue(event: ConnectionEvent) {
    if (live) queueLive(event)
    else events.push(event)
    if (event.type === 'closed') follow(`The ${event.connection} connection closed and did not come back. ${event.reason ?? ''}`.trim())
    while (!live && events.length > eventQueue) {
      const at = events.findIndex(entry => entry.type === 'message')
      events.splice(at < 0 ? 0 : at, 1)
      dropped++
      droppedTotal++
    }
    void deliver()
  }

  /** Hands queued events to the module's `message` handler in batches, one call at a time, once its resources are listed. */
  async function deliver() {
    if (delivering || !listed) return
    delivering = true
    try {
      while ((events.length || (dropped && !rushing)) && !signal.aborted) {
        const batch = events.splice(0, eventsForCall(events))
        for (const event of batch) queuedBytes -= eventBytes(event)
        let again = batch[0]?.type === 'open' && follow()
        if (dropped && !rushing) {
          batch.unshift({ connection: '*', type: 'dropped', dropped })
          dropped = 0
          again = true
        }
        const result = await call('message', [batch])
        if (listAfter) {
          listAfter = false
          listAgain = true
          wake()
        }
        // A bad answer to one batch is the module's problem, not the connection's: count it and go on.
        if (!result.error) await report(result.value).catch(error => {
          if (!(error instanceof RuntimeModuleError)) throw error
          reject(1, [error.message])
        })
        // The module may have opened a connection itself.
        if (!events.some(({ type }) => type === 'open') && follow()) again = true
        if (again) readAgain()
      }
    } catch { lifetime.abort() } finally { delivering = false }
  }

  function observations(value: unknown): Observation[] {
    if (!Array.isArray(value)) throw new RuntimeModuleError('refresh must return a list.')
    const reportedAt = new Date().toISOString()
    const out: Observation[] = []
    let dropped = 0
    for (const item of value) {
      const { key, capability, value: report } = (item ?? {}) as { key?: unknown; capability?: unknown; value?: unknown }
      if (typeof key !== 'string' || typeof capability !== 'string' || (report !== null && (typeof report !== 'object' || Array.isArray(report)))) {
        dropped++
        continue
      }
      out.push({ key, capability, reportedAt, availability: report === null ? 'unavailable' : 'ready', value: report as Observation['value'] })
    }
    if (dropped) reject(dropped, ['each one needs a key, a capability and a value that is an object or null.'])
    return out
  }

  async function refresh(keys: string[]) {
    let failed = false
    for (let start = 0; start < keys.length && !signal.aborted && !refused; start += keysPerCall) {
      const result = await call('refresh', [keys.slice(start, start + keysPerCall)])
      if (result.error) {
        failed = true
        continue
      }
      await report(result.value)
    }
    if (!failed) lastRefreshAt = new Date().toISOString()
    return !failed
  }

  /** The resources a module that follows only what is in use was last told. */
  let followed = new Set<string>()
  /**
   * Has the module report its resources: all of them, or, when it follows only what is in use, those. Not `everything`
   * means only the ones that came into use. False when something failed.
   */
  async function read(everything: boolean) {
    if (live !== 'used') return refresh(keys)
    let used: ReadonlySet<string>
    try { used = await connection.used?.() ?? new Set() } catch {
      log('warn', 'Haku could not look up what is in use.')
      return false
    }
    const now = keys.filter(key => used.has(key))
    const before = followed
    if (!everything && now.length === before.size && now.every(key => before.has(key))) return true
    // Told first, so nothing the module sends from here on is left out.
    connection.onFollow?.(now)
    const result = await call('follow', [now])
    if (result.error) return false
    followed = new Set(now)
    return refresh(everything ? now : now.filter(key => !before.has(key)))
  }

  /** The saved sign-in. A connection test starts signed out: the Owner signs in once the connection exists. */
  async function signIn() {
    if (!definition!.runtime.oauth) return undefined
    return {
      state: saved ? await saved.loadOAuth(connection.integrationId) : null,
      save: async (state: OAuthState | null) => { await saved?.saveOAuth(connection.integrationId, state) },
    }
  }

  /** The resource keys the module listed last, refreshed in turn. A settings change can list others (doc 12). */
  let keys: string[] = []
  let labels = new Map<string, string>()
  /** Every listed resource as Haku last recorded it, to leave out changes that change nothing. */
  let recorded = new Map<string, string>()
  /** Single changes not recorded yet, the newest for each key; null retires it. */
  const changes = new Map<string, ProviderResource | null>()
  let changing = false
  /** One catalog write at a time: a single change waits for a whole list, and the other way round. */
  let writing: Promise<unknown> = Promise.resolve()
  function write<T>(work: () => Promise<T>): Promise<T> {
    const done = writing.then(work)
    writing = done.catch(() => {})
    return done
  }
  let advertised = new Set<string>()
  const list = createResourceList({
    capability: name => advertised.size && !advertised.has(name) ? `This extension has no capability ${name.slice(0, 128)}.` : undefined,
    others: named => [...new Set([...recorded.keys(), ...changes.keys()])].filter(key => !named.has(key) && (changes.has(key) ? changes.get(key) !== null : true)).length,
    onChange({ upsert, retire }) {
      for (const resource of upsert) changes.set(resource.key, resource)
      for (const key of retire) changes.set(key, null)
      void applyChanges()
    },
  })
  /** Calls `catalog` and answers its resources, as the module described them. */
  async function readCatalog() {
    list.begin()
    const listed = await call('catalog', [])
    if (listed.error) {
      list.abandon()
      return { error: listed.error }
    }
    try {
      return { resources: list.finish(listed.value) }
    } catch (error) {
      if (error instanceof CatalogError) return { error: error.message }
      throw error
    }
  }
  function record(resources: { key: string; label?: unknown }[]) {
    labels = new Map(resources.map(resource => [resource?.key, String(resource?.label ?? '')]))
    recorded = new Map(resources.map(resource => [resource?.key, JSON.stringify(resource)]))
    keys = [...recorded.keys()]
  }

  /** One whole list at a time: the module's pages for one must not end up in another. */
  let listing: Promise<unknown> = Promise.resolve()
  let listedAt = 0
  const listGapLeft = () => listAtOnce ? 0 : Math.max(0, listedAt + (options.runtimeTesting?.relistMs ?? relistGapMs) - performance.now())
  /** Has the module list its resources again. The ones it no longer lists retire, and the ones it keeps stay bound. */
  function relist(): Promise<boolean> {
    const done = listing.then(async () => {
      listAgain = listAtOnce = false
      listedAt = performance.now()
      const { resources } = await readCatalog()
      if (!resources) return false
      follow()
      // What the module changed before it listed everything again is in that list.
      changes.clear()
      try {
        await write(async () => {
          const next = new Set(resources.map(resource => resource.key))
          const retired = keys.filter(key => !next.has(key))
          // Retired keys go first, so their places are free. A batch holds both, up to its limit together.
          for (let start = 0; start < retired.length + resources.length; start += providerBatchSize) {
            const retiredKeys = retired.slice(start, start + providerBatchSize)
            const from = Math.max(0, start - retired.length)
            await emit({ type: 'resources.changed', upserts: resources.slice(from, from + providerBatchSize - retiredKeys.length), retiredKeys })
          }
          record(resources)
        })
      } catch { return false }
      void applyChanges()
      return true
    })
    listing = done.catch(() => {})
    return done
  }

  /** Records up to one batch of the waiting changes, and answers which resources are new; nothing when none differed. */
  async function applyBatch() {
    const upserts: ProviderResource[] = []
    const retiredKeys: string[] = []
    for (const [key, resource] of changes) {
      if (upserts.length + retiredKeys.length === providerBatchSize) break
      changes.delete(key)
      if (!resource) {
        if (recorded.has(key)) retiredKeys.push(key)
      } else if (recorded.get(key) !== JSON.stringify(resource)) upserts.push(resource)
    }
    if (!upserts.length && !retiredKeys.length) return undefined
    await emit({ type: 'resources.changed', upserts, retiredKeys })
    const added = upserts.filter(({ key }) => !recorded.has(key)).map(({ key }) => key)
    for (const resource of upserts) {
      recorded.set(resource.key, JSON.stringify(resource))
      labels.set(resource.key, resource.label)
    }
    for (const key of retiredKeys) {
      recorded.delete(key)
      labels.delete(key)
    }
    keys = [...recorded.keys()]
    return added
  }

  /** Records the module's single changes, touching only the resources they name, and refreshes new ones. */
  async function applyChanges() {
    if (changing || !baseline) return
    changing = true
    try {
      while (changes.size && !signal.aborted) {
        const added = await write(applyBatch)
        if (!added) continue
        if (live === 'used') usageChanged()
        else if (added.length) await refresh(added)
        await sleep(changeIntervalMs, undefined, { signal })
      }
    } catch { lifetime.abort() } finally { changing = false }
  }

  /** A calendar's events for exact dates (HAK-553), from the module's `calendar` handler. */
  async function answerCalendar(key: string, range: CivilRange, maxItems: number, zone: string): Promise<CalendarDatesOutcome> {
    const unavailable: CalendarDatesOutcome = { issue: { code: 'CALENDAR_UNAVAILABLE', path: '', message: 'The calendar can’t be read right now.' } }
    // Not only after the baseline: widgets can ask as soon as the calendar is listed, while the first refresh still reads.
    if (signal.aborted || !runner || runner.exited) return unavailable
    const result = await call('calendar', [{ key, ...range, zone, maxItems }])
    if (result.error) return unavailable
    const outcome = shapeCalendarRange(result.value, { label: labels.get(key) ?? '', range, maxItems, zone, now: Date.now() })
    if (outcome.issue?.code === 'CALENDAR_INVALID') wrong('calendar', [`CALENDAR_INVALID at ${outcome.issue.path}: ${outcome.issue.message}`])
    return outcome
  }

  const photoSource = definition.runtime.photos
  const running = () => baseline && !signal.aborted && runner && !runner.exited ? runner : undefined
  /** A wrong answer is the module's problem: it shows on the Owner's status page. */
  function wrong(handler: SessionHandler, problems: string[]) {
    if (!problems.length) return
    failedCalls++
    log('error', `${handler}: ${problems.slice(0, 5).join(' · ')}${problems.length > 5 ? ` · and ${problems.length - 5} more` : ''}`.slice(0, 500))
  }
  async function photoPage(handler: 'browse' | 'search', args: Record<string, unknown>) {
    const current = running()
    if (!current) return undefined
    const result = await call(handler, [args])
    if (result.error) throw new RuntimeModuleError(moduleProblem(result.error) ?? 'The extension could not list its photos.')
    try {
      const { page, problems } = readPhotoPage(handler, result.value, photoSource!.picks)
      wrong(handler, problems)
      return current.broker.lasting(page)
    } catch (error) {
      if (!(error instanceof PhotoSourceError)) throw error
      wrong(handler, [error.message])
      throw new RuntimeModuleError(error.message)
    }
  }
  async function foundPhotos<T extends { problems: string[] }>(find: () => Promise<T>) {
    const current = running()
    if (!current) return undefined
    try {
      const { problems, ...found } = await find()
      wrong('resolve', problems)
      return current.broker.lasting(found)
    } catch (error) {
      if (!(error instanceof PhotoSourceError)) throw error
      throw new RuntimeModuleError(moduleProblem(error) ?? 'The extension could not find its photos.')
    }
  }
  /**
   * The photos a module offers (HAK-542), when its manifest declares them. Each answers undefined while the module isn't
   * running, and throws the module's reason when it fails. Image references keep working after a restart.
   */
  const photos = photoSource && {
    /** One level of the source: null for the top, or a `path` it gave. */
    browse: (path: string | null, cursor: string | null, today: string) => photoPage('browse', { path, cursor, today }),
    async search(query: string, cursor: string | null) {
      if (!photoSource.search) throw new RuntimeModuleError('This extension has no photo search.')
      return photoPage('search', { query, cursor })
    },
    resolve: (picks: PhotoPick[], today: string) => foundPhotos(() => resolvePhotos(cursor => call('resolve', [{ picks, cursor, today }]))),
    /** A few of a selection's photos, for Studio to show before it is saved. */
    sample: (picks: PhotoPick[], today: string) => foundPhotos(() => samplePhotos(picks, some => call('resolve', [{ picks: some, cursor: null, today }]))),
    /** The image itself, which never enters the sandbox. Undefined when it isn't one, or is over the limit. */
    async fetch(image: PhotoImage, photoSignal: AbortSignal) {
      return running()?.broker.photo(image, AbortSignal.any([photoSignal, signal]))
    },
  }

  let timedReads: NodeJS.Timeout | undefined
  const closed = (async (): Promise<ProviderSessionOutcome> => {
    try {
      const store = saved ? await saved.load(connection.integrationId) : new Map<string, string>()
      const persist = saved ? (key: string, value: string | null) => saved.write(connection.integrationId, key, value) : undefined
      const oauth = await signIn()
      // The service ended the sign-in: nothing works until the Owner signs in, and the module must not list an empty home.
      if (oauth?.state?.ended !== undefined) throw new KeyRejected(oauth.state.ended)
      runner = await startRunner({
        code: definition.code, runtime: grantedRuntime(definition.runtime, connection.runtimeLocation), values: connection.context?.settings ?? {},
        household: connection.context?.household ?? null, timeZone: connection.context?.timeZone, trustedCertificates: { ...definition.trustedCertificates, ...connection.runtimeCertificates },
        reservedHosts: options.runtimeReservedHosts, refusedAccounts: connection.refusedAccounts, onAccounts: connection.onAccounts, store, persist, onConnectionEvent: queue, onResources: change => change.reload ? reload() : list.change(change), onLog: log, oauth, onSignInEnded: stopForOwner, events: options.runtimeEvents?.(connection.integrationId), ...options.runtimeTesting,
      })
      signal.throwIfAborted()
      const { resources, error } = await readCatalog()
      if (!resources) throw refused ?? new RuntimeModuleError(error)
      const named = resources.flatMap(resource => Array.isArray(resource?.capabilities) ? resource.capabilities : [])
      // The module advertises what it lists now, its extension's own capabilities, and then standard ones as room
      // allows: a module with nothing to list yet, such as one waiting for the Owner to sign in or to add stops in
      // Settings (doc 12), can list them later without a reconnect.
      const offered = Object.keys(connection.capabilities ?? {})
      const own = offered.filter(name => !Object.hasOwn(v2StandardCapabilities, name))
      const capabilities = [...new Set([...own, ...named, ...offered])].filter(name => typeof name === 'string').slice(0, maxReadyCapabilities)
      advertised = new Set(capabilities)
      await emit({
        type: 'ready', providerInstanceId: providerInstanceFor(definition.name), capabilities,
      })
      const snapshotId = randomUUID()
      for (let batch = 0; batch === 0 || batch * providerBatchSize < resources.length; batch++) {
        const slice = resources.slice(batch * providerBatchSize, (batch + 1) * providerBatchSize)
        await emit({ type: 'catalog', snapshotId, batch, final: (batch + 1) * providerBatchSize >= resources.length, resources: slice })
      }
      record(resources)
      follow()
      // Before the first reading, which may wait for what the service says over a connection.
      listed = true
      void deliver()
      if (!await read(true)) unread = true
      if (refused) throw refused
      await emit({ type: 'baseline.end', snapshotId })
      baseline = true
      void applyChanges()
      let failures = 0
      const intervalMs = options.runtimeTesting?.refreshMs ?? definition.runtime.refreshSeconds * 1000
      const exited = runner.stopped.then(() => { throw new RuntimeModuleError('The runner stopped.') })
      exited.catch(() => {})
      timedReads = setInterval(() => {
        timedDue = live !== false && list.timed.size > 0
        if (timedDue) wake()
      }, intervalMs)
      const aborted = new Promise<never>((_, reject) => { signal.addEventListener('abort', () => reject(signal.reason), { once: true }) })
      aborted.catch(() => {})
      while (live && !signal.aborted) {
        // A module that asks for new lists all the time gets one now and then. When everything is to be read anyway, the list comes first.
        const listIn = listAgain && !unread ? listGapLeft() : 0
        if (!unread && !useChanged && !timedDue && (!listAgain || !up || listIn > 0)) {
          let due: NodeJS.Timeout | undefined
          const woken = new Promise<void>(resolve => {
            wake = resolve
            if (listIn > 0) due = setTimeout(resolve, listIn)
          })
          await Promise.race([woken, aborted, exited, refusal, gone]).finally(() => clearTimeout(due))
          continue
        }
        const everything = unread
        const changed = useChanged
        const timed = timedDue && !everything ? (live === 'used' ? [...followed] : keys).filter(key => list.timed.has(key)) : []
        unread = useChanged = timedDue = false
        // Coming up asks again.
        if (!up) continue
        if (timed.length) await Promise.race([refresh(timed), exited, refusal, gone])
        const again = listAgain && listIn <= 0
        const listed = !again || await Promise.race([relist(), exited, refusal, gone])
        if (listed && (!everything && !again && !changed || await Promise.race([read(everything || again), exited, refusal, gone]))) {
          failures = 0
          continue
        }
        if (++failures >= breakerFailures) return gaveUp()
        await Promise.race([sleep(options.runtimeTesting?.refreshMs ?? 1000 * 2 ** (failures - 1), undefined, { signal }), exited, refusal, gone])
        unread = true
        if (!listed) listAgain = true
      }
      while (!signal.aborted) {
        const asked = new Promise<void>(resolve => { wake = () => { if (listAgain) resolve() } })
        await Promise.race([sleep(intervalMs, undefined, { signal }), listAgain ? undefined : asked, exited, refusal])
        if (listAgain) {
          const tapped = new Promise<void>(resolve => { wake = () => { if (listAtOnce) resolve() } })
          await Promise.race([sleep(listGapLeft(), undefined, { signal }), tapped, exited, refusal])
        }
        if (listAgain && !await Promise.race([relist(), exited, refusal])) {
          listAgain = true
          if (++failures >= breakerFailures) return gaveUp()
          await Promise.race([sleep(intervalMs, undefined, { signal }), exited, refusal])
          continue
        }
        failures = (await Promise.race([refresh(keys), exited, refusal])) ? 0 : failures + 1
        if (failures >= breakerFailures) return gaveUp()
      }
      return 'stopped'
    } catch (error) {
      if (signal.aborted) return 'stopped'
      if (error instanceof ProviderProtocolError) return 'incompatible'
      problem = moduleProblem(error)
      // Trying the same key again won't help, and could lock the account: wait for the Owner to replace it.
      return error instanceof KeyRejected ? 'invalidCredentials' : 'offline'
    } finally {
      clearTimeout(away)
      clearInterval(timedReads)
      lifetime.abort()
      runner?.stop()
    }
  })()

  return {
    closed,
    /** The module's own message for why it stopped, such as a setting it needs (HAK-363). */
    problem: () => problem,
    invoke(invocation: ProviderInvocation) {
      if (!baseline || signal.aborted || !definition.runtime.actions || Date.parse(invocation.expiresAt) <= Date.now()) return false
      void (async () => {
        taps++
        const result = await call('invoke', [{ key: invocation.key, capability: invocation.capability, action: invocation.action, args: invocation.args }]).finally(() => { taps-- })
        const outcome = result.error ? 'unknown' : result.value === 'accepted' || result.value === 'declined' ? result.value : 'unknown'
        if (!signal.aborted) await emit({ type: 'result', invocationId: invocation.invocationId, outcome }).catch(() => lifetime.abort())
      })()
      return true
    },
    close: () => lifetime.abort(),
    photos,
    /**
     * Search results for a `choices` setting or a `choice` with `search` (doc 12), as the Owner types, or for the
     * `fields` of its form: at most 50 items the module offers, each a
     * value, label and optional detail, meta and group. `values` are the settings as the Owner has them on screen,
     * unsaved, so a search can use a location they just picked. Undefined while the module isn't running.
     */
    async options(key: string, query: string, values: Record<string, string>, fields: Record<string, string> = {}) {
      if (!baseline || signal.aborted || !runner || runner.exited) return undefined
      const declared = definition.runtime.settings.find(setting => setting.key === key)?.fields ?? []
      const result = await call('options', [key, { query, fields: parseSettingFields(declared, fields) }], values)
      if (result.error) throw new RuntimeModuleError(moduleProblem(result.error) ?? 'The extension could not search.', result.field)
      return readOptions(result.value)
    },
    /** What displays or Studio use may have changed: tells the module, when it follows only that. */
    usageChanged,
    /** Reads one of a live module's resources again, after a command left its value uncertain. */
    reread(key: string) {
      if (live && baseline && !signal.aborted) refresh([key]).catch(() => {})
    },
    /**
     * Applies settings the Owner saved without reconnecting (doc 12): the module lists its resources again, the ones it
     * no longer lists retire, the rest report at once, and resources it keeps stay bound. False when the session
     * can't, such as before its baseline; the caller then restarts the connection.
     */
    async applySettings(values: Record<string, string>) {
      if (!baseline || signal.aborted || !runner || runner.exited) return false
      runner.setValues(values)
      if (!await relist()) return false
      // A changed resource reads again from its next report, so every listed one reports now.
      if (live === 'used') readAgain()
      else if (keys.length) await refresh(keys)
      return true
    },
    /**
     * A bounded history report for one resource (HAK-211, Widget Framework doc 16). The request is negotiated against
     * the module's declared offer first, so the module never sees a kind, window or size it didn't promise. Haku fills
     * in the window, zone, profile and generation time, and checks the result: a report that would need guessing is
     * refused, never repaired.
     */
    async history(key: string, request: HistoryRequest, zone: string, at?: number): Promise<RuntimeHistoryOutcome> {
      const unavailable = (message: string): RuntimeHistoryOutcome => ({ issue: { code: 'HISTORY_UNAVAILABLE', path: '', message } })
      if (!baseline || signal.aborted || !runner || runner.exited) return unavailable('The extension is not connected.')
      const offer = definition.runtime.history.find(entry => entry.kind === request.kind)
      if (!offer) return { issue: { code: 'HISTORY_KIND', path: '/kind', message: `This extension has no ${request.kind} history.` } }
      const { profile, issue } = negotiateHistory(request, offer)
      if (!profile) return { issue: issue! }
      // A previous period is read as the window stood at `at` (HAK-485).
      const now = at ?? Date.now()
      const window = historyWindowSpan(profile.window, now, zone)
      const result = await call('history', [{ key, kind: profile.kind, window, windowName: profile.window, resolution: profile.resolution, maxItems: profile.maxItems, zone }])
      if (result.error) return unavailable('The extension could not fetch this history.')
      const outcome = shapeHistory(result.value, { key, profile, window, zone, now, refreshSeconds: definition.runtime.refreshSeconds })
      if (outcome.issue && outcome.issue.code !== 'HISTORY_NONE') {
        // A report the module got wrong is the module's problem: it shows on the Owner's status page.
        failedCalls++
        log('error', `history: ${outcome.issue.code} at ${outcome.issue.path || '/'}: ${outcome.issue.message}`)
        return { issue: { ...outcome.issue, code: 'HISTORY_INVALID' } }
      }
      return outcome
    },
    /** One widget's own report, made from its settings (HAK-723). Undefined while the module can't answer. */
    async report(key: string, capability: string, settings: WidgetReportSettings): Promise<ReportOutcome | undefined> {
      if (!baseline || signal.aborted || !runner || runner.exited) return undefined
      const answer = await askReport(runner, { key, capability, settings }, connection.capabilities?.[capability])
      calls.report++
      if (answer.keyRejected !== undefined) stopForOwner(answer.keyRejected)
      const problem = answer.error ?? answer.problem
      if (problem === undefined) return { value: answer.value ?? null }
      wrong('report', [`${key}: ${problem}`])
      return undefined
    },
    ...definition.runtime.calendar ? { calendarRange: answerCalendar } : {},
    /**
     * A picture a report names (HAK-210). The picture route only asks for a reference the resource reports
     * now, so the module chose this URL; Haku fetches it under the module's own network rules.
     */
    async fetchPicture(_key: string, reference: string, pictureSignal: AbortSignal) {
      if (!baseline || signal.aborted || !runner || runner.exited) return undefined
      return runner.broker.image(reference, AbortSignal.any([pictureSignal, signal]))
    },
    /** The module's status for the Owner's status page. Messages are the module's own log lines and Haku's errors. */
    async status(): Promise<RuntimeStatus> {
      const stats = runner?.broker.stats
      const usage = runner && !runner.exited ? await Promise.race([runner.usage(), sleep(1000).then(() => undefined)]) : undefined
      return {
        module: definition.name, startedAt, lastRefreshAt, calls: { ...calls }, failedCalls, budgetHits,
        requests: stats?.requests ?? 0, refused: stats?.refused ?? 0, refusedBy: { ...stats?.refusedBy }, bytesIn: stats?.bytesIn ?? 0,
        openConnections: runner?.connections.open ?? 0, droppedMessages: droppedTotal,
        untrustedCertificates: [...runner?.broker.devices.untrusted ?? []].map(([origin, seen]) => ({ origin, ...seen }))
          .filter(entry => connection.runtimeCertificates?.[entry.origin] !== entry.fingerprint), usage: usage ?? null,
        oauth: runner?.broker.oauth() ?? null, logs: [...logs],
      }
    },
  }
}
