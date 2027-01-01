// Starts and talks to one runner process per runtime module (ADR-041, HAK-205).
import { fork } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { connectionSettingType, parseConnectionSettingValue, readLocation } from '@haku/contracts'
import { addressesSecrets, createBroker } from './broker.ts'
import { createCalendars } from './calendar.ts'
import { createTaskLists } from './task-lists.ts'
import { createConnections } from './connections.ts'
import type { ConnectionEvent } from './connections.ts'
import type { BrokerOptions } from './broker.ts'
import { defaultRunnerLimits } from './protocol.ts'
import type { RunnerHandler, RunnerLimits, RunnerReply, RunnerRequest } from './protocol.ts'
import type { RuntimeDeclaration } from './registry.ts'
import { createEventGate } from './events.ts'
import type { EventSink } from './events.ts'
import { sourceExtension } from './source-extension.ts'

// The runner may read only its own code and the engine's packages.
const packageRoot = (name: string) => {
  const entry = fileURLToPath(import.meta.resolve(name))
  const marker = `node_modules/${name}/`
  return entry.slice(0, entry.lastIndexOf(marker) + marker.length - 1)
}
// The engine's own dependency, found from the engine, wherever a package manager puts it.
const engineTypes = dirname(dirname(createRequire(import.meta.resolve('quickjs-emscripten-core')).resolve('@jitl/quickjs-ffi-types')))
const here = dirname(fileURLToPath(import.meta.url))
const readable = [here, packageRoot('quickjs-emscripten-core'), packageRoot('@jitl/quickjs-wasmfile-release-sync'), engineTypes]
const runnerPath = `${here}/runner.${sourceExtension}`
const startDeadlineMs = 10_000
/** How often Haku renews a sign-in nothing used. Home Assistant, for one, forgets one unused for 90 days. */
const keepSignedInMs = 6 * 3600_000
/** Handlers that shape hundreds of items get more CPU time than the rest. */
const cpuBudget: Partial<Record<RunnerHandler, 'catalogCpuMs' | 'resolveCpuMs'>> = {
  catalog: 'catalogCpuMs', follow: 'catalogCpuMs', history: 'catalogCpuMs', calendar: 'catalogCpuMs', report: 'catalogCpuMs', browse: 'catalogCpuMs', search: 'catalogCpuMs', check: 'catalogCpuMs', resolve: 'resolveCpuMs',
}

/** What a module says about its resources, not yet checked. */
export type ResourceChange = { upsert?: unknown[]; retire?: string[]; reload?: boolean }
export type RunnerStore = Map<string, string>
export type CallResult = {
  value?: unknown; error?: string; cpuMs: number; wallMs: number
  /** The module says the service refused the Owner's API key, with its reason or an empty string (HAK-540). */
  keyRejected?: string
  /** The field of a form that `ctx.fieldError` named. */
  field?: string
}
export type Runner = Awaited<ReturnType<typeof startRunner>>

export async function startRunner(options: {
  code: string
  runtime: RuntimeDeclaration
  values: Record<string, string>
  household: { latitude: number; longitude: number; timeZone: string } | null
  /** The household's time zone, for the dates of calendar files. The household's place needs a permission; this doesn't. */
  timeZone?: string
  trustedCertificates?: Record<string, string>
  reservedHosts?: Pick<ReadonlySet<string>, 'has'>
  /** The module's stored entries, kept by the caller so they survive a restart of its runner. */
  store?: RunnerStore
  /** Saves an entry, or deletes it when the value is null, before the module hears it succeeded. */
  persist?: (key: string, value: string | null) => Promise<void>
  limits?: RunnerLimits
  onLog?: (level: string, message: string) => void
  /** Receives what happens on the module's WebSocket and MQTT connections. */
  onConnectionEvent?: (event: ConnectionEvent) => void
  /** Takes resources the module adds, changes or retires with `ctx.resources`, answering why it can't, if so (HAK-561). */
  onResources?: (change: ResourceChange) => string | undefined
  /** Where events the module raises with `ctx.events` go (HAK-264). Without one, raises are checked and dropped. */
  events?: EventSink
  /** The connection's OAuth sign-in, when the module declares one (HAK-212). */
  oauth?: BrokerOptions['oauth']
  onSignInEnded?: BrokerOptions['onSignInEnded']
  /** When accounts' passwords were refused, kept by the caller, and who hears when that changes (HAK-557). */
  refusedAccounts?: BrokerOptions['refusedAccounts']
  onAccounts?: BrokerOptions['onAccounts']
  /** Tests only. */
  pingMs?: number
  resolve?: BrokerOptions['resolve']
  ca?: string[]
  route?: BrokerOptions['route']
  respond?: BrokerOptions['respond']
  /** Tests only: the time the module reads, and that its rate budget, sign-in and events follow. */
  now?: () => number
}) {
  const limits = options.limits ?? defaultRunnerLimits
  const nonce = randomBytes(12).toString('hex')
  const broker = createBroker({
    runtime: options.runtime, values: options.values, trustedCertificates: options.trustedCertificates, nonce, limits,
    reservedHosts: options.reservedHosts, resolve: options.resolve, ca: options.ca, route: options.route, oauth: options.oauth, onSignInEnded: options.onSignInEnded,
    respond: options.respond, now: options.now, refusedAccounts: options.refusedAccounts, onAccounts: options.onAccounts,
  })
  const calendars = createCalendars(broker, { zone: options.timeZone ?? options.household?.timeZone ?? 'UTC', now: options.now })
  const tasks = createTaskLists(broker, { zone: options.timeZone ?? options.household?.timeZone ?? 'UTC', writes: options.runtime.actions, now: options.now })
  const connections = createConnections(broker, limits, event => options.onConnectionEvent?.(event), { pingMs: options.runtime.live ? options.pingMs ?? 30_000 : undefined })
  const store = options.store ?? new Map()
  const events = createEventGate({ declared: options.runtime.events, sink: options.events, now: options.now })
  const household = grantedHousehold(options.runtime.household, options.household)
  /** The plain settings as the module reads them in `ctx.settings`. A location comes through the location grant. */
  const readSettings = (values: Record<string, string>) => Object.fromEntries(options.runtime.settings.filter(setting => !setting.secret).map(setting => {
    const value = values[setting.key]
    if (value === undefined) return [setting.key, null]
    if (connectionSettingType(setting) === 'location') return [setting.key, grantedPlace(options.runtime.household, readLocation(value), household)]
    return [setting.key, parseConnectionSettingValue(setting, value)]
  }))
  let settings = readSettings(options.values)
  /** The secret settings the Owner filled in, by key: the module may know that much. */
  const filled = options.runtime.settings.filter(setting => setting.secret && options.values[setting.key]).map(({ key }) => key)
  const timeZone = options.timeZone ?? options.household?.timeZone ?? 'UTC'
  // A service may repeat a key back in an error. What the module says about it is shown and logged without the key.
  const secrets = [...addressesSecrets(options.runtime, options.values), ...options.runtime.settings.flatMap(setting => setting.secret && (options.values[setting.key]?.length ?? 0) >= 4 ? [options.values[setting.key]!] : [])]
  const clean = (text: string) => secrets.reduce((cleaned, secret) => cleaned.replaceAll(secret, '•••'), text).slice(0, 500)
  function readResult({ value, error, keyRejected, field, cpuMs, wallMs }: Extract<RunnerReply, { type: 'result' }>): CallResult {
    if (error === undefined) return { value, cpuMs, wallMs }
    if (keyRejected === undefined) return { error: clean(error), ...field === undefined ? {} : { field }, cpuMs, wallMs }
    if (!options.runtime.apiKey) return { error: `Declare apiKey to use ctx.keyRejected: ${clean(error)}`, cpuMs, wallMs }
    return { error: clean(error), keyRejected: clean(keyRejected), cpuMs, wallMs }
  }
  const child = fork(runnerPath, [], {
    execArgv: ['--permission', ...readable.map(path => `--allow-fs-read=${path}`), '--max-old-space-size=64', '--disable-wasm-trap-handler'],
    env: {}, stdio: ['ignore', 'ignore', 'ignore', 'ipc'], serialization: 'json',
  })
  const keeping = options.runtime.oauth && setInterval(() => void broker.keepSignedIn(), keepSignedInMs).unref()
  const send = (message: RunnerRequest) => { if (child.connected) child.send(message) }
  const pending = new Map<string, (result: CallResult) => void>()
  const waiting = new Map<string, (message: RunnerReply) => void>()
  let nextCall = 1
  let exited = false
  let onExit: () => void = () => {}
  const failAll = (error: string) => {
    for (const finish of pending.values()) finish({ error, cpuMs: 0, wallMs: 0 })
    pending.clear()
  }
  child.on('exit', (code, signal) => {
    exited = true
    clearInterval(keeping)
    connections.closeAll()
    broker.stop()
    failAll(`The runner stopped (${signal ?? code}).`)
    for (const resolve of waiting.values()) resolve({ type: 'fatal', message: 'The runner stopped.' })
    waiting.clear()
    onExit()
  })
  child.on('error', () => child.kill('SIGKILL'))
  child.on('message', (message: RunnerReply) => {
    void (async () => {
      if (message.type === 'fetch') send({ type: 'reply', id: message.id, payload: await broker.fetch(message.payload) })
      else if (message.type === 'calendar') send({ type: 'reply', id: message.id, payload: await calendars.handle(message.payload) })
      else if (message.type === 'tasks') send({ type: 'reply', id: message.id, payload: await tasks.handle(message.payload) })
      else if (message.type === 'connection') send({ type: 'reply', id: message.id, payload: await connections.handle(message.payload) })
      else if (message.type === 'store') send({ type: 'reply', id: message.id, payload: await storeOperation(store, message.payload, options.runtime.storageBytes, options.persist) })
      else if (message.type === 'resources') {
        const error = options.onResources ? options.onResources(JSON.parse(message.payload) as ResourceChange) : 'Resources can only change on a running connection.'
        send({ type: 'reply', id: message.id, payload: error ? JSON.stringify({ error: error.slice(0, 500) }) : '' })
      } else if (message.type === 'renew') {
        const error = await broker.renewSignIn().then(() => '', (error: unknown) => broker.redact(error instanceof Error ? error.message : 'The sign-in could not be renewed.'))
        send({ type: 'reply', id: message.id, payload: error && JSON.stringify({ error }) })
      } else if (message.type === 'event') send({ type: 'reply', id: message.id, payload: await events.handle(message.payload) })
      else if (message.type === 'log') options.onLog?.(message.level, clean(message.message))
      else if (message.type === 'result') {
        pending.get(message.id)?.(readResult(message))
        pending.delete(message.id)
      } else if (message.type === 'fatal') {
        // The runner failed outside the sandbox's own error handling: fail every open call.
        failAll(`Runner error: ${message.message}`)
        waiting.get('loaded')?.(message)
        waiting.delete('loaded')
        if (message.broken) child.kill('SIGKILL')
      } else {
        waiting.get(message.type)?.(message)
        waiting.delete(message.type)
      }
    })()
  })
  const next = (type: string) => new Promise<RunnerReply>(resolve => {
    if (exited) resolve({ type: 'fatal', message: 'The runner stopped.' })
    else waiting.set(type, resolve)
  })
  const deadline = setTimeout(() => child.kill('SIGKILL'), startDeadlineMs)
  try {
    if ((await next('started')).type !== 'started') throw new Error('The runner did not start.')
    const loaded = next('loaded')
    send({ type: 'load', code: options.code, limits, nonce })
    const reply = await loaded
    if (reply.type !== 'loaded') throw new Error(reply.type === 'fatal' ? reply.message : 'The module did not load.')
  } catch (error) {
    child.kill('SIGKILL')
    connections.closeAll()
    broker.stop()
    throw error
  } finally { clearTimeout(deadline) }

  return {
    broker,
    connections,
    events,
    pid: child.pid,
    get exited() { return exited },
    /** Resolves when the runner process ends for any reason. */
    stopped: new Promise<void>(resolve => { if (exited) resolve(); else onExit = resolve }),
    /**
     * Calls a handler. `values` stands in for the saved settings during this call only, such as the Owner's unsaved
     * location while they search for a stop (doc 12).
     */
    call(handler: RunnerHandler, args: unknown[], values?: Record<string, string>): Promise<CallResult> {
      if (exited) return Promise.resolve({ error: 'The runner stopped.', cpuMs: 0, wallMs: 0 })
      const id = `c${nextCall++}`
      const cpuMs = limits[cpuBudget[handler] ?? 'callCpuMs']
      const done = new Promise<CallResult>(resolve => pending.set(id, resolve))
      const signIn = broker.oauth()
      const data = { settings: values ? readSettings(values) : settings, household, oauth: signIn ? { signedIn: signIn.signedIn } : null, timeZone, filled }
      send({ type: 'call', id, handler, args, data, cpuMs, now: options.now?.() })
      return done
    },
    /** New plain settings for the calls that follow. Secrets stay as the runner started with them. */
    setValues(values: Record<string, string>) {
      settings = readSettings(values)
    },
    async usage() {
      const reply = next('memory')
      send({ type: 'memory' })
      const message = await reply
      return message.type === 'memory' ? { memoryBytes: await ownMemory(child.pid) ?? message.rss, engineBytes: message.engineBytes, cpuPercent: message.cpuPercent } : undefined
    },
    stop() {
      connections.closeAll()
      broker.stop()
      child.kill('SIGKILL')
    },
  }
}

/**
 * The memory only this process uses. Its resident size also counts the Node program, about 45 MB that the server and
 * every runner share. Only Linux tells the two apart.
 */
async function ownMemory(pid: number | undefined) {
  const status = await readFile(`/proc/${pid}/status`, 'utf8').catch(() => '')
  const kilobytes = /^RssAnon:\s+(\d+) kB$/m.exec(status)?.[1]
  return kilobytes ? Number(kilobytes) * 1024 : undefined
}

/** The household location at the precision the Owner granted: coarse is rounded to about 1 km. */
function grantedHousehold(precision: RuntimeDeclaration['household'], place: { latitude: number; longitude: number; timeZone: string } | null) {
  if (!place || precision === 'none') return null
  if (precision === 'precise') return place
  return { latitude: Math.round(place.latitude * 100) / 100, longitude: Math.round(place.longitude * 100) / 100, timeZone: place.timeZone }
}

/**
 * A location setting's place at the precision the Owner granted (doc 12): the household's place for Household, the
 * Owner's latitude and longitude for Custom, rounded like the household for an approximate grant, and null for None or
 * without a location grant.
 */
function grantedPlace(precision: RuntimeDeclaration['household'], value: ReturnType<typeof readLocation>,
  household: { latitude: number; longitude: number } | null) {
  if (!value || value.mode === 'none' || precision === 'none') return null
  if (value.mode === 'household') return household && { latitude: household.latitude, longitude: household.longitude }
  if (precision === 'precise') return { latitude: value.latitude, longitude: value.longitude }
  return { latitude: Math.round(value.latitude * 100) / 100, longitude: Math.round(value.longitude * 100) / 100 }
}

const entryBytes = (key: string, value: string) => Buffer.byteLength(key) + Buffer.byteLength(value)

async function storeOperation(store: RunnerStore, payload: string, quota: number, persist?: (key: string, value: string | null) => Promise<void>) {
  const operation = JSON.parse(payload) as { op: string; key: string; value?: string }
  const key = String(operation.key)
  if (!key || key.length > 128) return operation.op === 'get' ? '' : JSON.stringify({ error: 'A store key is 1 to 128 characters.' })
  if (operation.op === 'get') return store.get(key) ?? ''
  try {
    if (operation.op === 'delete') {
      if (store.has(key)) await persist?.(key, null)
      store.delete(key)
      return ''
    }
    if (operation.op !== 'set' || typeof operation.value !== 'string') return JSON.stringify({ error: 'Unknown store operation.' })
    let used = 0
    for (const [name, value] of store) if (name !== key) used += entryBytes(name, value)
    if (used + entryBytes(key, operation.value) > quota) return JSON.stringify({ error: `The extension's storage is full (${quota} bytes).` })
    await persist?.(key, operation.value)
    store.set(key, operation.value)
    return ''
  } catch {
    return JSON.stringify({ error: 'Haku could not save to the extension\'s storage.' })
  }
}
