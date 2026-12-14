// Spike (HAK-87): the sandbox runner. One child process per extension. Runs the extension's module inside QuickJS
// compiled to WebAssembly and talks to the server (host.mjs) over IPC. It never holds secret values, sockets or
// database access: every request goes to the server's broker as a message.
import { newQuickJSWASMModuleFromVariant, newVariant } from 'quickjs-emscripten-core'
import variant from '@jitl/quickjs-wasmfile-release-sync'

const send = message => process.send(message)
let vm, runtime, limits, nonce
let nextRequest = 1
const pendingHost = new Map() // host request id -> { deferred, callId }
const calls = new Map() // call id -> { cpuMs, done }
let current = null // call id whose code is running right now
let sliceStart = 0

function enter(callId) { current = callId; sliceStart = performance.now() }
function leave() {
  if (current !== null && calls.has(current)) calls.get(current).cpuMs += performance.now() - sliceStart
  current = null
}

/** Runs queued QuickJS jobs (promise reactions) as part of a call, counting their time against that call's budget. */
function pump(callId) {
  enter(callId)
  try {
    const result = runtime.executePendingJobs()
    if (result.error) { const error = vm.dump(result.error); result.error.dispose(); log('error', `Unhandled: ${JSON.stringify(error)}`) }
    else result.value?.dispose?.()
  } finally { leave() }
}

const log = (level, message) => send({ type: 'log', level, message: String(message).slice(0, 500) })

const prelude = `
'use strict';
const host = globalThis.__host; delete globalThis.__host;
delete globalThis.SharedArrayBuffer;
let callData = null;
function response(raw) {
  const r = JSON.parse(raw);
  if (r.error) throw new Error(r.error);
  return { status: r.status, ok: r.status >= 200 && r.status < 300, headers: r.headers,
    text: async () => r.body, json: async () => JSON.parse(r.body) };
}
const ctx = {
  fetch: async (url, init = {}) => response(await host.fetch(JSON.stringify({ url: String(url), method: init.method || 'GET',
    headers: init.headers || {}, body: init.body == null ? null : String(init.body) }))),
  secret: key => host.secret(String(key)),
  get settings() { return callData.settings },
  get household() { return callData.household },
  store: {
    get: async key => { const v = await host.store(JSON.stringify({ op: 'get', key })); return v === '' ? undefined : JSON.parse(v) },
    set: async (key, value) => { const r = await host.store(JSON.stringify({ op: 'set', key, value: JSON.stringify(value) })); if (r) throw new Error(JSON.parse(r).error) },
    delete: async key => { await host.store(JSON.stringify({ op: 'delete', key })) },
  },
  log: (level, message) => host.log(String(level), String(message)),
  now: () => Math.floor(Date.now() / 1000) * 1000,
};
Object.freeze(ctx); Object.freeze(ctx.store);
globalThis.__call = async (name, args, data) => {
  callData = JSON.parse(data);
  const handler = globalThis.__module && globalThis.__module[name];
  if (typeof handler !== 'function') throw new Error('The module has no ' + name + ' handler');
  return JSON.stringify(await handler(ctx, ...JSON.parse(args)));
};
`

function hostFunctions() {
  const host = vm.newObject()
  const fn = (name, impl) => { const f = vm.newFunction(name, impl); vm.setProp(host, name, f); f.dispose() }
  // Async host calls: hand back a QuickJS promise and resolve it when the server answers.
  const asyncCall = kind => function (payload) {
    const callId = current
    const id = nextRequest++
    const deferred = vm.newPromise()
    pendingHost.set(id, { deferred, callId })
    deferred.settled.then(() => pump(callId))
    send({ type: kind, id, callId, payload: vm.getString(payload) })
    return deferred.handle
  }
  fn('fetch', asyncCall('fetch'))
  fn('store', asyncCall('store'))
  fn('secret', key => vm.newString(`⁣haku-secret:${nonce}:${vm.getString(key).slice(0, 32)}⁣`))
  fn('log', (level, message) => { log(vm.getString(level), vm.getString(message)) })
  vm.setProp(vm.global, '__host', host)
  host.dispose()
}

async function load({ code, limits: given, nonce: n }) {
  const started = performance.now()
  limits = given
  nonce = n
  // QuickJS's own malloc limit did not hold in testing (a module grew to 2 GB), so cap the WebAssembly memory itself:
  // the engine can never address more than this, whatever it allocates.
  const pages = Math.ceil(limits.wasmBytes / 65536)
  const wasmMemory = new WebAssembly.Memory({ initial: Math.min(pages, 256), maximum: pages })
  const quickjs = await newQuickJSWASMModuleFromVariant(newVariant(variant, { wasmMemory }))
  runtime = quickjs.newRuntime()
  runtime.setMemoryLimit(limits.heapBytes)
  runtime.setMaxStackSize(limits.stackBytes ?? 192 * 1024)
  runtime.setInterruptHandler(() => {
    if (current === null) return false
    const call = calls.get(current)
    return call ? call.cpuMs + (performance.now() - sliceStart) > limits.cpuMs : false
  })
  vm = runtime.newContext()
  hostFunctions()
  calls.set('load', { cpuMs: 0 })
  for (const [source, name] of [[prelude, 'prelude.js'], [code, 'module.js']]) {
    enter('load')
    const result = vm.evalCode(source, name)
    leave()
    if (result.error) { const error = vm.dump(result.error); result.error.dispose(); throw new Error(`${name}: ${JSON.stringify(error)}`) }
    result.value.dispose()
  }
  const loadCpu = calls.get('load').cpuMs
  calls.delete('load')
  return { loadMs: performance.now() - started, loadCpuMs: loadCpu }
}

async function call({ id, handler, args, data }) {
  const record = { cpuMs: 0 }
  calls.set(id, record)
  const cpuBefore = process.cpuUsage()
  const started = performance.now()
  enter(id)
  const fnHandle = vm.getProp(vm.global, '__call')
  const result = vm.callFunction(fnHandle, vm.undefined, vm.newString(handler), vm.newString(JSON.stringify(args)), vm.newString(JSON.stringify(data)))
  fnHandle.dispose()
  leave()
  if (result.error) { const error = vm.dump(result.error); result.error.dispose(); calls.delete(id); return { error: describe(error), cpuMs: record.cpuMs } }
  const promise = result.value
  const settled = vm.resolvePromise(promise)
  promise.dispose()
  pump(id)
  const timeout = new Promise(resolve => setTimeout(() => resolve('timeout'), limits.wallMs))
  const outcome = await Promise.race([settled, timeout])
  calls.delete(id)
  const cpu = process.cpuUsage(cpuBefore)
  const stats = { cpuMs: record.cpuMs, processCpuMs: (cpu.user + cpu.system) / 1000, wallMs: performance.now() - started }
  if (outcome === 'timeout') return { error: `Timed out after ${limits.wallMs} ms`, ...stats }
  if (outcome.error) { const error = vm.dump(outcome.error); outcome.error.dispose(); return { error: describe(error), ...stats } }
  const value = vm.getString(outcome.value)
  outcome.value.dispose()
  if (value.length > limits.resultBytes) return { error: `Result over ${limits.resultBytes} bytes`, ...stats }
  return { value: JSON.parse(value), ...stats }
}

const describe = error => typeof error === 'object' && error ? `${error.name ?? 'Error'}: ${error.message ?? JSON.stringify(error)}` : String(error)

function memory() {
  const handle = runtime.computeMemoryUsage()
  const usage = vm.dump(handle)
  handle.dispose()
  return { rss: process.memoryUsage().rss, quickjsUsed: usage.memory_used_size, quickjsMalloc: usage.malloc_size, quickjsLimit: usage.malloc_limit }
}

process.on('message', async message => {
  try {
    if (message.type === 'load') send({ type: 'loaded', ...await load(message) })
    else if (message.type === 'call') send({ type: 'result', id: message.id, ...await call(message) })
    else if (message.type === 'reply') {
      const waiting = pendingHost.get(message.id)
      if (!waiting) return
      pendingHost.delete(message.id)
      // A late answer for a call that already timed out is dropped.
      if (!calls.has(waiting.callId)) { waiting.deferred.dispose(); return }
      const value = vm.newString(message.payload)
      waiting.deferred.resolve(value)
      value.dispose()
    } else if (message.type === 'memory') send({ type: 'memory', ...memory() })
    else if (message.type === 'probe') {
      // Test hook: shows what the runner process itself may do under Node's permission model.
      const results = {}
      try { (await import('node:fs')).readFileSync('/etc/hostname'); results.readOutside = 'allowed' } catch (e) { results.readOutside = e.code }
      try { (await import('node:fs')).writeFileSync('/tmp/haku-runner-probe', 'x'); results.write = 'allowed' } catch (e) { results.write = e.code }
      try { (await import('node:child_process')).execSync('true'); results.childProcess = 'allowed' } catch (e) { results.childProcess = e.code }
      results.env = Object.keys(process.env).filter(key => key !== 'NODE_CHANNEL_FD' && key !== 'NODE_CHANNEL_SERIALIZATION_MODE')
      send({ type: 'probe', results })
    }
  } catch (error) {
    send({ type: 'fatal', message: error.message })
  }
})
send({ type: 'started' })
