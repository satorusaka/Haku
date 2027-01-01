// The sandbox runner (ADR-041, HAK-205). The server starts one of these child processes per runtime module, under
// Node's permission model with an empty environment. It runs the module in QuickJS compiled to WebAssembly and talks
// to the server over IPC. It holds no secret values, sockets or database access: every request is a message to the
// server's broker, which decides.
import { createHash, createHmac, randomBytes, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import variant from '@jitl/quickjs-wasmfile-release-sync'
import { newQuickJSWASMModuleFromVariant, newVariant } from 'quickjs-emscripten-core'
import type { QuickJSContext, QuickJSDeferredPromise, QuickJSHandle, QuickJSRuntime } from 'quickjs-emscripten-core'
import { civilTime } from './civil-time.ts'
import { collatorFor, compareText, localeAnswer } from './locale.ts'
import type { RunnerLimits, RunnerReply, RunnerRequest } from './protocol.ts'

// Web-standard globals over ctx (HAK-217), run after the prelude and before the module.
const globalsSource = readFileSync(new URL('./sandbox-globals.js', import.meta.url), 'utf8')
const send = (message: RunnerReply) => { process.send?.(message) }
let vm: QuickJSContext
let runtime: QuickJSRuntime
let limits: RunnerLimits
let nonce = ''
let nextRequest = 1
const pendingHost = new Map<number, { deferred: QuickJSDeferredPromise; callId: string }>()
const calls = new Map<string, { cpuMs: number; budgetMs: number; started: number }>()
let current: string | null = null
/** Promises that can never settle, released when their call ends. */
let unresolved: { callId: string; deferred: QuickJSDeferredPromise }[] = []
let sliceStart = 0
/**
 * The CPU time this process has used, in milliseconds. Time on the clock would charge a call for its wait while other
 * programs use the processor. Node 22 only counts the whole process.
 */
const cpuNow = () => {
  const { user, system } = process.threadCpuUsage?.() ?? process.cpuUsage()
  return (user + system) / 1000
}

function enter(callId: string) {
  current = callId
  sliceStart = cpuNow()
}

function leave() {
  const call = current === null ? undefined : calls.get(current)
  if (call) call.cpuMs += cpuNow() - sliceStart
  current = null
}

/** Room for a whole secret after the 500 characters the host keeps, so it can take the secret out before it cuts. */
const messageLength = 1100

function describe(error: unknown) {
  if (error && typeof error === 'object') {
    const { name, message } = error as { name?: unknown; message?: unknown }
    return `${typeof name === 'string' ? name : 'Error'}: ${typeof message === 'string' ? message : JSON.stringify(error)}`.slice(0, messageLength)
  }
  return String(error).slice(0, messageLength)
}

/** What a failed call answers: the error, and the module's reason when it threw `ctx.keyRejected()`, or the field when it threw `ctx.fieldError()`. */
function failure(error: unknown) {
  const { name, message, field } = (error && typeof error === 'object' ? error : {}) as { name?: unknown; message?: unknown; field?: unknown }
  if (name === 'FieldError' && typeof field === 'string') return { error: typeof message === 'string' && message ? message.slice(0, messageLength) : 'Check this.', field: field.slice(0, 32) }
  if (name !== 'KeyRejected') return { error: describe(error) }
  const keyRejected = typeof message === 'string' ? message.slice(0, messageLength) : ''
  return { error: keyRejected || 'The key was refused.', keyRejected }
}

function log(level: string, message: string) {
  send({ type: 'log', level: ['debug', 'info', 'warn', 'error'].includes(level) ? level as 'info' : 'info', message: message.slice(0, messageLength) })
}

/** Runs queued promise reactions as part of a call, counting their time against that call's budget. */
function pump(callId: string) {
  enter(callId)
  try {
    const result = runtime.executePendingJobs()
    if (result.error) {
      log('error', `Unhandled: ${describe(vm.dump(result.error))}`)
      result.error.dispose()
    }
  } finally { leave() }
}

// Runs before the module. Takes the host functions away from the global object and exposes only a frozen `ctx`.
const prelude = `
'use strict';
const host = globalThis.__host; delete globalThis.__host;
delete globalThis.SharedArrayBuffer; delete globalThis.Atomics;
let callData = null;
function response(raw) {
  const r = JSON.parse(raw);
  if (r.error) throw new Error(r.error);
  return Object.freeze({ status: r.status, ok: r.status >= 200 && r.status < 300, headers: r.headers,
    text: async () => r.body, json: async () => JSON.parse(r.body) });
}
function encode(data) {
  if (data == null) return {};
  if (typeof data === 'string') return { text: data };
  if (data instanceof ArrayBuffer) data = new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return { bytes: Array.from(new Uint8Array(data.buffer, data.byteOffset, data.byteLength)) };
  return { text: String(data) };
}
const decode = r => r.bytes ? new Uint8Array(r.bytes) : r.text;
async function connection(request) {
  const r = JSON.parse(await host.connection(JSON.stringify(request)));
  if (r.error) throw new Error(r.error);
  return r;
}
function civil(ask, given, zone) {
  const r = JSON.parse(host.time(ask, given, zone == null ? callData.timeZone : String(zone)));
  if (r.error) throw new RangeError(r.error);
  return r.value;
}
const renew = async () => { const r = await host.renew(''); if (r) throw new Error(JSON.parse(r).error) };
const ctx = {
  fetch: async (url, init = {}) => response(await host.fetch(JSON.stringify({ url: String(url), method: String(init.method || 'GET'),
    headers: init.headers || {}, body: init.body == null ? null : String(init.body) }))),
  readCalendar: async (url, options = {}) => {
    const { start, end, zone, maxItems, headers } = options;
    const r = JSON.parse(await host.calendar(JSON.stringify({ url: String(url), headers: headers || {}, start, end, zone, maxItems })));
    if (r.error) throw new Error(r.error);
    return r;
  },
  readTasks: async url => {
    const r = JSON.parse(await host.tasks(JSON.stringify({ url: String(url) })));
    if (r.error) throw new Error(r.error);
    return r;
  },
  setTaskDone: async (url, id, done) => {
    const r = JSON.parse(await host.tasks(JSON.stringify({ url: String(url), id: String(id), done: done === true })));
    if (r.error) throw new Error(r.error);
    return r;
  },
  secret: key => host.secret(String(key)),
  hasSecret: key => callData.filled.includes(String(key)),
  address: (key, id) => host.secret(String(key) + '.' + String(id)),
  keyRejected: message => Object.assign(new Error(message == null ? '' : String(message)), { name: 'KeyRejected' }),
  fieldError: (field, message) => Object.assign(new Error(message == null ? '' : String(message)), { name: 'FieldError', field: String(field) }),
  get settings() { return callData.settings },
  get household() { return callData.household },
  get oauth() { return callData.oauth && Object.freeze({ ...callData.oauth, renew }) },
  store: Object.freeze({
    get: async key => { const v = await host.store(JSON.stringify({ op: 'get', key: String(key) })); return v === '' ? undefined : JSON.parse(v) },
    set: async (key, value) => { const r = await host.store(JSON.stringify({ op: 'set', key: String(key), value: JSON.stringify(value) })); if (r) throw new Error(JSON.parse(r).error) },
    delete: async key => { await host.store(JSON.stringify({ op: 'delete', key: String(key) })) },
  }),
  connections: Object.freeze({
    open: (name, url, options = {}) => connection({ op: 'open', name: String(name), url: String(url), headers: options.headers || {},
      protocols: options.protocols || [], subscribe: options.subscribe || [], answerBytes: options.answerBytes, skipLarge: options.skipLarge === true,
      username: options.username == null ? undefined : String(options.username), password: options.password == null ? undefined : String(options.password) }),
    request: async (name, message, options = {}) => {
      const { id, answer, total, skipped, pages } = await connection({ op: 'request', name: String(name), text: JSON.stringify(message),
        list: options.list, fields: options.fields, timeoutMs: options.timeoutMs });
      return Object.freeze({ id, answer, total, skipped, pages: async function* () {
        for (let page = 0; page < pages; page++) yield (await connection({ op: 'page', name: String(name), id, page })).items;
      } });
    },
    send: (name, data) => connection({ op: 'send', name: String(name), ...encode(data) }),
    publish: (name, topic, data, options = {}) => connection({ op: 'publish', name: String(name), topic: String(topic), ...encode(data), retain: options.retain === true }),
    subscribe: (name, topics) => connection({ op: 'subscribe', name: String(name), topics: [].concat(topics).map(String) }),
    close: name => connection({ op: 'close', name: String(name) }),
  }),
  exchange: async (url, data, options = {}) => {
    const r = await connection({ op: 'exchange', url: String(url), ...encode(data), until: options.until == null ? undefined : String(options.until),
      maxBytes: options.maxBytes, timeoutMs: options.timeoutMs, binary: options.binary === true });
    return Object.freeze({ data: decode(r), complete: r.complete });
  },
  resources: Object.freeze({
    upsert: async resources => { const r = await host.resources(JSON.stringify({ upsert: [].concat(resources) })); if (r) throw new Error(JSON.parse(r).error) },
    retire: async keys => { const r = await host.resources(JSON.stringify({ retire: [].concat(keys).map(String) })); if (r) throw new Error(JSON.parse(r).error) },
    reload: async () => { const r = await host.resources('{"reload":true}'); if (r) throw new Error(JSON.parse(r).error) },
  }),
  events: Object.freeze({
    raise: async (kind, options = {}) => {
      const r = JSON.parse(await host.event(JSON.stringify({ op: 'raise', kind: String(kind), key: String(options.key),
        dedupe: options.dedupe == null ? undefined : String(options.dedupe), payload: options.payload })));
      if (r.error) throw new Error(r.error);
      return r.id;
    },
    resolve: async id => { const r = JSON.parse(await host.event(JSON.stringify({ op: 'resolve', id: String(id) }))); if (r.error) throw new Error(r.error) },
  }),
  log: (level, message) => host.log(String(level), String(message)),
  now: () => Math.floor(Date.now() / 1000) * 1000,
  time: Object.freeze({
    date: (at, zone) => civil('date', String(at instanceof Date ? at.getTime() : at), zone),
    midnight: (date, zone) => civil('midnight', String(date), zone),
  }),
};
Object.freeze(ctx);
globalThis.__ctx = ctx;
globalThis.__call = async (name, args, data) => {
  callData = JSON.parse(data);
  const module = globalThis.__module;
  const handler = name.split('.').reduce((at, key) => at == null ? undefined : at[key], module);
  if (typeof handler !== 'function') throw new Error('The module has no ' + name + ' handler');
  let parsed = JSON.parse(args);
  if (name === 'message') parsed = [parsed[0].map(event => {
    const out = { connection: event.connection, type: event.type };
    if (event.topic !== undefined) out.topic = event.topic;
    if (event.reason !== undefined) out.reason = event.reason;
    if (event.dropped !== undefined) out.dropped = event.dropped;
    if (event.text !== undefined || event.bytes !== undefined) out.data = decode(event);
    return Object.freeze(out);
  })];
  const value = await handler(ctx, ...parsed);
  return value === undefined ? 'null' : JSON.stringify(value);
};
`

function installHost() {
  const host = vm.newObject()
  const define = (name: string, impl: (...args: QuickJSHandle[]) => QuickJSHandle | void) => {
    const fn = vm.newFunction(name, impl)
    vm.setProp(host, name, fn)
    fn.dispose()
  }
  // Async host calls hand back a QuickJS promise, resolved when the server answers.
  const asyncCall = (kind: 'fetch' | 'calendar' | 'tasks' | 'store' | 'connection' | 'event' | 'resources' | 'renew') => (payload: QuickJSHandle) => {
    const callId = current
    if (callId === null) throw new Error('Host calls are only allowed during a call.')
    const id = nextRequest++
    const deferred = vm.newPromise()
    pendingHost.set(id, { deferred, callId })
    send({ type: kind, id, payload: vm.getString(payload) })
    return deferred.handle
  }
  define('fetch', asyncCall('fetch'))
  define('calendar', asyncCall('calendar'))
  define('tasks', asyncCall('tasks'))
  define('store', asyncCall('store'))
  define('connection', asyncCall('connection'))
  define('event', asyncCall('event'))
  define('resources', asyncCall('resources'))
  define('renew', asyncCall('renew'))
  define('time', (ask, given, zone) => vm.newString(JSON.stringify(civilTime(vm.getString(ask), vm.getString(given), vm.getString(zone)))))
  define('secret', key => vm.newString(`⁣haku-secret:${nonce}:${vm.getString(key).slice(0, 64)}⁣`))
  define('log', (level, message) => { log(vm.getString(level), vm.getString(message)) })
  vm.setProp(vm.global, '__host', host)
  host.dispose()
  installHelpers()
}

const urlFields = ['href', 'origin', 'protocol', 'username', 'password', 'host', 'hostname', 'port', 'pathname', 'search', 'hash'] as const
const hashes: Record<string, string> = { 'SHA-1': 'sha1', 'SHA-256': 'sha256', 'SHA-384': 'sha384', 'SHA-512': 'sha512' }
const urlJson = (url: URL) => JSON.stringify(Object.fromEntries(urlFields.map(field => [field, url[field]])))
const byteList = (text: string) => {
  const list = JSON.parse(text) as unknown
  if (!Array.isArray(list) || list.length > 4 * 1024 * 1024 || list.some(value => !Number.isInteger(value) || value < 0 || value > 255)) {
    throw new Error('Expected a list of bytes.')
  }
  return Buffer.from(list as number[])
}

/** Synchronous helpers for the web-standard globals. They compute; none of them reaches outside the runner. */
function installHelpers() {
  const helpers = vm.newObject()
  const define = (name: string, impl: (...args: QuickJSHandle[]) => QuickJSHandle) => {
    const fn = vm.newFunction(name, impl)
    vm.setProp(helpers, name, fn)
    fn.dispose()
  }
  define('parseUrl', (input, base, hasBase) => {
    const url = vm.dump(hasBase) ? URL.parse(vm.getString(input), vm.getString(base)) : URL.parse(vm.getString(input))
    return vm.newString(url ? urlJson(url) : JSON.stringify({ error: `Invalid URL: ${vm.getString(input).slice(0, 200)}` }))
  })
  define('setUrl', (href, field, value) => {
    const url = URL.parse(vm.getString(href))
    const name = vm.getString(field)
    if (!url || !urlFields.includes(name as typeof urlFields[number]) || name === 'origin') return vm.newString(JSON.stringify({ error: 'Invalid URL' }))
    if (name === 'href') {
      const next = URL.parse(vm.getString(value))
      return vm.newString(next ? urlJson(next) : JSON.stringify({ error: 'Invalid URL' }))
    }
    ;(url as unknown as Record<string, string>)[name] = vm.getString(value)
    return vm.newString(urlJson(url))
  })
  define('digest', (algorithm, data) => {
    const name = hashes[vm.getString(algorithm)]
    if (!name) throw new Error('Unsupported digest.')
    return vm.newString(JSON.stringify([...createHash(name).update(byteList(vm.getString(data))).digest()]))
  })
  define('hmac', (algorithm, key, data) => {
    const name = hashes[vm.getString(algorithm)]
    if (!name) throw new Error('Unsupported HMAC hash.')
    return vm.newString(JSON.stringify([...createHmac(name, byteList(vm.getString(key))).update(byteList(vm.getString(data))).digest()]))
  })
  define('randomUUID', () => vm.newString(randomUUID()))
  define('randomBytes', count => vm.newString(JSON.stringify([...randomBytes(Math.min(65536, Math.max(0, Number(vm.dump(count)) | 0)))])))
  define('locale', request => vm.newString(localeAnswer(vm.getString(request))))
  define('collator', request => {
    const order = collatorFor(vm.getString(request))
    return typeof order === 'number' ? vm.newNumber(order) : vm.newString(order)
  })
  define('compare', (order, text, against) => vm.newNumber(compareText(vm.getNumber(order), vm.getString(text), vm.getString(against))))
  // A timer belongs to the call that set it, and never outlives that call's wall-clock budget.
  define('sleep', ms => {
    const callId = current
    if (callId === null) throw new Error('Timers are only allowed during a call.')
    const deferred = vm.newPromise()
    const delay = Math.max(0, Number(vm.dump(ms)) || 0)
    // A timer due after the call's deadline would never matter: the call ends first and drops it.
    if (delay >= limits.wallMs - (performance.now() - calls.get(callId)!.started)) {
      unresolved.push({ callId, deferred })
      return deferred.handle
    }
    const timer = setTimeout(() => {
      if (!calls.has(callId)) {
        deferred.dispose()
        return
      }
      deferred.resolve(vm.undefined)
      pump(callId)
    }, delay)
    timer.unref()
    return deferred.handle
  })
  vm.setProp(vm.global, '__helpers', helpers)
  helpers.dispose()
}

async function load(code: string, given: RunnerLimits, givenNonce: string) {
  limits = given
  nonce = givenNonce
  // QuickJS's own allocation limit did not hold against a memory bomb in the HAK-87 spike, so cap the WebAssembly
  // memory itself: the engine can never address more than this, whatever it allocates.
  const pages = Math.ceil(limits.wasmBytes / 65536)
  const wasmMemory = new WebAssembly.Memory({ initial: Math.min(pages, 256), maximum: pages })
  const quickjs = await newQuickJSWASMModuleFromVariant(newVariant(variant, { wasmMemory }))
  runtime = quickjs.newRuntime()
  runtime.setMemoryLimit(limits.heapBytes)
  runtime.setMaxStackSize(limits.stackBytes)
  runtime.setInterruptHandler(() => {
    const call = current === null ? undefined : calls.get(current)
    return call ? call.cpuMs + (cpuNow() - sliceStart) > call.budgetMs : false
  })
  vm = runtime.newContext()
  installHost()
  calls.set('load', { cpuMs: 0, budgetMs: limits.loadCpuMs, started: performance.now() })
  try {
    for (const [source, name] of [[prelude, 'prelude.js'], [globalsSource, 'globals.js'], [code, 'module.js']] as const) {
      enter('load')
      const result = vm.evalCode(source, name)
      leave()
      if (result.error) {
        const error = describe(vm.dump(result.error))
        result.error.dispose()
        throw new Error(`${name}: ${error}`)
      }
      result.value.dispose()
    }
  } finally { calls.delete('load') }
}

async function call(id: string, handler: string, args: unknown[], data: unknown, budgetMs: number): Promise<RunnerReply> {
  const started = performance.now()
  const record = { cpuMs: 0, budgetMs, started }
  calls.set(id, record)
  const finish = (fields: { value?: unknown; error?: string; keyRejected?: string; field?: string }): RunnerReply => {
    calls.delete(id)
    for (const entry of unresolved) if (entry.callId === id) entry.deferred.dispose()
    unresolved = unresolved.filter(entry => entry.callId !== id)
    return { type: 'result', id, cpuMs: record.cpuMs, wallMs: performance.now() - started, ...fields }
  }
  enter(id)
  const fn = vm.getProp(vm.global, '__call')
  const given = [handler, JSON.stringify(args), JSON.stringify(data)].map(text => vm.newString(text))
  const result = vm.callFunction(fn, vm.undefined, ...given)
  fn.dispose()
  for (const handle of given) handle.dispose()
  leave()
  if (result.error) {
    const failed = failure(vm.dump(result.error))
    result.error.dispose()
    return finish(failed)
  }
  const settled = vm.resolvePromise(result.value)
  result.value.dispose()
  pump(id)
  let timer: NodeJS.Timeout | undefined
  const outcome = await Promise.race([settled, new Promise<'timeout'>(resolve => { timer = setTimeout(resolve, limits.wallMs, 'timeout') })])
  clearTimeout(timer)
  if (outcome === 'timeout') return finish({ error: `No answer within ${limits.wallMs} ms` })
  if (outcome.error) {
    const failed = failure(vm.dump(outcome.error))
    outcome.error.dispose()
    return finish(record.cpuMs > budgetMs ? { error: `Over the ${budgetMs} ms CPU budget` } : failed)
  }
  const text = vm.getString(outcome.value)
  outcome.value.dispose()
  if (text.length > limits.resultBytes) return finish({ error: `Result over ${limits.resultBytes} bytes` })
  return finish({ value: JSON.parse(text) })
}

// Share of one core over the last 10 to 20 seconds (HAK-516): the older of two marks is what a reading compares with.
const cpuWindowMs = 10_000
const cpuMark = () => ({ at: performance.now(), cpu: process.cpuUsage() })
let cpuMarks = [cpuMark(), cpuMark()] as const
setInterval(() => { cpuMarks = [cpuMarks[1], cpuMark()] }, cpuWindowMs).unref()

function cpuPercent() {
  const [{ at, cpu }] = cpuMarks
  const { user, system } = process.cpuUsage(cpu)
  return Math.round((user + system) / 10 / Math.max(performance.now() - at, 1) * 10) / 10
}

function memory(): RunnerReply {
  const handle = runtime.computeMemoryUsage()
  const usage = vm.dump(handle) as { memory_used_size: number }
  handle.dispose()
  return { type: 'memory', rss: process.memoryUsage().rss, engineBytes: usage.memory_used_size, cpuPercent: cpuPercent() }
}

process.on('message', (message: RunnerRequest) => {
  void (async () => {
    try {
      if (message.type === 'load') {
        await load(message.code, message.limits, message.nonce)
        send({ type: 'loaded' })
      } else if (message.type === 'call') {
        // Tests only: the engine reads the time from this process, so the module's Date and ctx.now() follow.
        const { now } = message
        if (now !== undefined) Date.now = () => now
        send(await call(message.id, message.handler, message.args, message.data, message.cpuMs))
      } else if (message.type === 'reply') {
        const waiting = pendingHost.get(message.id)
        if (!waiting) return
        pendingHost.delete(message.id)
        // A late answer for a call that already ended is dropped.
        if (!calls.has(waiting.callId)) {
          waiting.deferred.dispose()
          return
        }
        const value = vm.newString(message.payload)
        waiting.deferred.resolve(value)
        value.dispose()
        // Before the next answer is read: what this one sets going belongs to its own call, or a request it makes
        // would count as another call's and lose its answer when that call ends.
        pump(waiting.callId)
      } else if (message.type === 'memory') send(memory())
    } catch (error) {
      // After a trap the engine's memory can't be trusted, and every later call would fail too.
      send({ type: 'fatal', message: error instanceof Error ? error.message.slice(0, 500) : 'Runner error', broken: error instanceof WebAssembly.RuntimeError })
    }
  })()
})
send({ type: 'started' })
