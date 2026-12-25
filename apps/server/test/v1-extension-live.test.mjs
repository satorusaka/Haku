// Live modules (HAK-562): values arrive over a connection, stay fresh while it is up, and are read again after it drops.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { WebSocketServer } from 'ws'
import { v1ExtensionManifestSchema, v2StandardCapabilities } from '@haku/contracts'
import { runtimeDeclarationFromManifest, runtimeDeclarationSchema } from '@haku/extension-host/registry'
import { createObservationCache } from '../src/v1/modules/integrations/observations.ts'
import { connectRuntimeModule } from '../src/v1/modules/integrations/runtime/session.ts'

const number = 'sensor.number.v1'
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))

/** A home that says every state when asked and pushes changes, and a module that follows it as a real one would. */
async function start(t, { testing = {}, live = true, pong = true, states = { lamp: 1, fan: 2 } } = {}) {
  const home = { states, sockets: new Set(), refuse: false, subscriptions: 0 }
  const serve = port => new Promise(resolve => {
    const server = new WebSocketServer({ host: '127.0.0.1', port, autoPong: pong })
    server.on('connection', socket => {
      home.sockets.add(socket)
      socket.on('close', () => home.sockets.delete(socket))
      socket.on('message', raw => {
        const { id } = JSON.parse(raw)
        home.subscriptions++
        socket.send(JSON.stringify(home.refuse ? { id, error: 'starting' } : { id, states }))
      })
    })
    server.on('listening', () => resolve(server))
  })
  let server = await serve(0)
  const { port } = server.address()
  home.push = (key, value) => { states[key] = value; for (const socket of home.sockets) socket.send(JSON.stringify({ changed: { [key]: value } })) }
  home.burst = messages => { for (const socket of home.sockets) for (const message of messages) socket.send(JSON.stringify(message)) }
  home.drop = () => { for (const socket of home.sockets) socket.terminate() }
  home.stop = () => new Promise(resolve => { home.drop(); server.close(() => resolve()) })
  home.start = async () => { server = await serve(port) }
  t.after(() => home.stop())
  const code = `
let states = {}
let loaded = false
const load = async ctx => { const { answer } = await ctx.connections.request('home', { type: 'states' }); if (answer.error) throw new Error(answer.error); states = answer.states; loaded = true }
const report = keys => keys.filter(key => key in states).map(key => ({ key, capability: '${number}', value: { value: states[key], unit: '°C' } }))
globalThis.__module = {
  catalog: async ctx => { await ctx.connections.open('home', 'ws://home.lan:8123/'); await load(ctx); const list = Object.keys(states).map(key => ({ key, label: key, capabilities: ['${number}'] })); while (list.length) await ctx.resources.upsert(list.splice(0, 1000)) },
  refresh: async (ctx, keys) => { if (!loaded) await load(ctx); return report(keys) },
  message: async (ctx, events) => {
    const changed = {}
    for (const event of events) {
      if (event.type === 'closed' || event.type === 'dropped') loaded = false
      if (event.type === 'message') Object.assign(changed, JSON.parse(event.data).changed)
    }
    Object.assign(states, changed)
    return report(Object.keys(changed))
  },
}`
  const runtime = runtimeDeclarationSchema.parse({ live, local: [{ setting: 'home', protocols: ['http', 'ws'], purpose: 'Home' }], settings: [{ key: 'home' }] })
  let now = 0
  const integrationId = randomUUID()
  const generation = randomUUID()
  const cache = createObservationCache(() => now)
  cache.begin(integrationId, generation, 0, live)
  const updates = []
  const changes = []
  const session = await connectRuntimeModule({
    integrationId, generation, endpoint: 'haku-runtime://home', capabilities: v2StandardCapabilities, context: { settings: { home: 'http://home.lan:8123' }, household: null },
    onLive: up => { changes.push(up); cache.setLive(integrationId, generation, up) },
  }, async update => {
    updates.push(update)
    if (update.type === 'catalog.complete') cache.setCatalog(integrationId, generation, update.resources.map(resource => ({ ...resource, id: resource.key })))
    if (update.type === 'observations') cache.record(integrationId, generation, update.observations)
    if (update.type === 'baseline.end') cache.setConnected(integrationId, generation, true)
  }, {
    runtimeModules: new Map([['home', { name: 'home', code, runtime, trustedCertificates: {} }]]),
    runtimeTesting: { resolve: async () => ['192.168.1.50'], route: () => ({ address: '127.0.0.1', port }), refreshMs: 50, ...testing },
  })
  t.after(() => session.close())
  const until = async (ready, what) => {
    const deadline = Date.now() + 10_000
    while (!await ready() && Date.now() < deadline) await wait(10)
    assert.ok(await ready(), what)
  }
  await until(() => updates.some(update => update.type === 'baseline.end'), 'the module connects')
  const read = key => { const { availability, value } = cache.read(integrationId, generation, key, number, true); return [availability, value?.value] }
  return { home, session, cache, integrationId, generation, changes, until, read, pass: ms => { now += ms }, refreshes: async () => (await session.status()).calls.refresh }
}

test('an extension declares that its values are live', () => {
  const manifest = v1ExtensionManifestSchema.parse({
    formatVersion: 1, id: 'example.home', title: 'Home', repository: 'example/home', version: '1.0.0', compatibility: { serverMajor: 1 }, widgets: [],
    runtime: { module: { path: 'runtime.js', sha256: 'a'.repeat(64) }, live: true },
  })
  assert.equal(runtimeDeclarationFromManifest(manifest).live, true)
  assert.equal(runtimeDeclarationSchema.parse({}).live, false)
})

test('live values stay fresh while the connection is up, and nothing is read again', async t => {
  const { home, until, read, pass, refreshes } = await start(t)
  assert.deepEqual(read('lamp'), ['ready', 1])
  const before = await refreshes()
  pass(24 * 60 * 60_000)
  await wait(300)
  assert.deepEqual(read('lamp'), ['ready', 1], 'a day without a change is still fresh')
  assert.equal(await refreshes(), before, 'no timed refresh')
  home.push('lamp', 5)
  await until(() => read('lamp')[1] === 5, 'a pushed change arrives')
})

test('a dropped connection shows stale at once, and every value is read again when it is back', async t => {
  const { home, until, read, changes } = await start(t)
  await home.stop()
  await until(() => read('lamp')[0] === 'stale', 'values turn stale')
  assert.deepEqual(read('lamp'), ['stale', 1], 'the last value still shows')
  home.states.lamp = 7
  await home.start()
  await until(() => read('lamp')[0] === 'ready', 'values are fresh again')
  assert.deepEqual([read('lamp'), read('fan')], [['ready', 7], ['ready', 2]], 'a change made while it was away is there')
  assert.deepEqual(changes, [true, false, true])
})

test('values are fresh again only once they were read after the drop', async t => {
  const { home, until, read, session } = await start(t)
  home.refuse = true
  home.drop()
  await until(() => read('lamp')[0] === 'stale', 'values turn stale')
  await until(() => home.subscriptions >= 2 && home.sockets.size, 'the connection is back')
  await wait(100)
  assert.deepEqual(read('lamp'), ['stale', 1], 'the service is there but has not said its values')
  home.refuse = false
  await until(() => read('lamp')[0] === 'ready', 'reading is tried again')
  session.close()
  assert.equal(await session.closed, 'stopped')
})

test('a connection that stays away takes the integration offline', async t => {
  const { home, session } = await start(t, { testing: { awayMs: 300 } })
  await home.stop()
  assert.equal(await session.closed, 'offline')
  assert.match(session.problem(), /home connection/)
})

test('a service that stops answering without closing counts as gone', async t => {
  const { until, read, home } = await start(t, { testing: { pingMs: 100 }, pong: false })
  assert.equal(home.sockets.size, 1)
  await until(() => read('lamp')[0] === 'stale', 'silence is noticed')
})

test('a value left uncertain by a command is read again', async t => {
  const { cache, integrationId, generation, session, read, until } = await start(t)
  const key = cache.markStale(integrationId, generation, 'lamp', number)
  assert.equal(key, 'lamp')
  assert.equal(read('lamp')[0], 'stale')
  session.reread(key)
  await until(() => read('lamp')[0] === 'ready', 'the value is read again')
})

test('10,000 changes at once all arrive, and each value ends at its newest', async t => {
  const states = Object.fromEntries(Array.from({ length: 1000 }, (_, index) => [`sensor.${index}`, 0]))
  const { home, session, until, read } = await start(t, { states })
  for (let change = 1; change <= 10_000; change++) home.push(`sensor.${change % 1000}`, change)
  await until(() => read('sensor.0')[1] === 10_000, 'the last change arrives')
  for (const [key, value] of Object.entries(home.states)) assert.deepEqual(read(key), ['ready', value])
  assert.equal((await session.status()).droppedMessages, 0)
})

test('large messages are handed over a few at a time, so what a module says about them fits one answer', async t => {
  const names = Array.from({ length: 4000 }, (_, index) => `sensor_number_${index}`)
  const { home, read, until, session } = await start(t, { states: Object.fromEntries(names.map(name => [name, 0])) })
  // Eight messages of about 100 KB arrive at once. Reports on all of them together would be over 256 KiB.
  home.burst(Array.from({ length: 8 }, (_, part) => ({
    changed: Object.fromEntries(names.slice(part * 500, part * 500 + 500).map(name => [name, 7])), attributes: 'x'.repeat(80_000),
  })))
  await until(() => names.every(name => read(name)[1] === 7), 'every change arrives')
  assert.equal((await session.status()).failedCalls, 0)
})

test('a module that falls too far behind reads everything again instead of catching up', async t => {
  const states = Object.fromEntries(Array.from({ length: 100 }, (_, index) => [`sensor.${index}`, 0]))
  const { home, session, until, read, refreshes } = await start(t, { states, testing: { liveQueue: { messages: 200, bytes: 1024 * 1024 } } })
  const before = await refreshes()
  // Values whose last change is among the first messages are the ones a queue that drops its oldest would lose.
  for (let change = 1; change <= 5000; change++) home.push(`sensor.${change <= 100 ? change - 1 : change % 10}`, change)
  await until(() => Object.entries(home.states).every(([key, value]) => read(key)[1] === value && read(key)[0] === 'ready'), 'every value is right')
  assert.ok((await session.status()).droppedMessages > 0)
  assert.equal(await refreshes() - before, 5, 'one read of the 100 resources, 20 at a time')
})

/**
 * A home that sends only what it is asked to follow, and a module that asks for what is in use. `used` is what the
 * server says is in use, and `follows` what the module was told, in order.
 */
async function startUsed(t, { used = [], states = { lamp: 1, fan: 2, door: 3 }, broken = '', refuse = false } = {}) {
  const home = { states, sockets: new Map(), follows: [], refuse }
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 })
  server.on('connection', socket => {
    home.sockets.set(socket, new Set())
    socket.on('close', () => home.sockets.delete(socket))
    socket.on('message', raw => {
      const { id, follow } = JSON.parse(raw)
      home.follows.push(follow)
      if (home.refuse) return socket.send(JSON.stringify({ id, error: 'starting' }))
      home.sockets.set(socket, new Set(follow))
      socket.send(JSON.stringify({ id, states: Object.fromEntries(follow.map(key => [key, home.states[key]])) }))
    })
  })
  await new Promise(resolve => server.on('listening', resolve))
  t.after(() => new Promise(resolve => { for (const socket of home.sockets.keys()) socket.terminate(); server.close(resolve) }))
  home.push = (key, value, always = false) => { home.states[key] = value; for (const [socket, keys] of home.sockets) if (always || keys.has(key)) socket.send(JSON.stringify({ changed: { [key]: value } })) }
  home.drop = () => { for (const socket of home.sockets.keys()) socket.terminate() }
  const code = `
let states = {}
const report = keys => keys.filter(key => key in states).map(key => ({ key, capability: '${number}', value: { value: states[key], unit: '°C' } }))
globalThis.__module = {
  catalog: async ctx => { await ctx.connections.open('home', 'ws://home.lan:8123/'); return ${JSON.stringify(Object.keys(states))}.map(key => ({ key, label: key, capabilities: ['${number}'] })) },
  ${broken || 'follow'}: async (ctx, keys) => {
    const { answer } = await ctx.connections.request('home', { type: 'follow', follow: keys })
    if (answer.error) throw new Error(answer.error)
    states = answer.states
  },
  refresh: async (ctx, keys) => report(keys),
  message: async (ctx, events) => {
    const changed = {}
    for (const event of events) if (event.type === 'message') Object.assign(changed, JSON.parse(event.data).changed)
    Object.assign(states, changed)
    if (changed.window) await ctx.resources.upsert({ key: 'window', label: 'window', capabilities: ['${number}'] })
    return report(Object.keys(changed))
  },
}`
  const runtime = runtimeDeclarationSchema.parse({ live: 'used', local: [{ setting: 'home', protocols: ['http', 'ws'], purpose: 'Home' }], settings: [{ key: 'home' }] })
  const integrationId = randomUUID(), generation = randomUUID()
  const cache = createObservationCache()
  cache.begin(integrationId, generation, 0, 'used')
  const inUse = { keys: used, asked: 0, fail: false }
  const updates = []
  const session = await connectRuntimeModule({
    integrationId, generation, endpoint: 'haku-runtime://home', capabilities: v2StandardCapabilities, context: { settings: { home: 'http://home.lan:8123' }, household: null },
    onLive: up => cache.setLive(integrationId, generation, up),
    used: async () => { inUse.asked++; if (inUse.fail) throw new Error('the database is busy'); return new Set(inUse.keys) },
    onFollow: keys => cache.setFollowed(integrationId, generation, keys),
  }, async update => {
    updates.push(update)
    if (update.type === 'catalog.complete') cache.setCatalog(integrationId, generation, update.resources.map(resource => ({ ...resource, id: resource.key })))
    if (update.type === 'resources.changed') cache.changeCatalog(integrationId, generation, update.upserts.map(resource => ({ ...resource, id: resource.key })), update.retiredKeys)
    if (update.type === 'observations') cache.record(integrationId, generation, update.observations)
    if (update.type === 'baseline.end') cache.setConnected(integrationId, generation, true)
  }, {
    runtimeModules: new Map([['home', { name: 'home', code, runtime, trustedCertificates: {} }]]),
    runtimeTesting: { resolve: async () => ['192.168.1.50'], route: () => ({ address: '127.0.0.1', port: server.address().port }), refreshMs: 50 },
  })
  t.after(() => session.close())
  const until = async (ready, what) => {
    const deadline = Date.now() + 10_000
    while (!await ready() && Date.now() < deadline) await wait(10)
    assert.ok(await ready(), what)
  }
  await until(() => updates.some(update => update.type === 'baseline.end'), 'the module connects')
  const read = key => { const { availability, value } = cache.read(integrationId, generation, key, number, true); return [availability, value?.value] }
  const use = keys => { inUse.keys = keys; session.usageChanged() }
  return { home, session, cache, integrationId, generation, inUse, use, until, read }
}
const nothing = ['unavailable', undefined]

test('an extension can ask to hear only what is in use', () => {
  const manifest = v1ExtensionManifestSchema.parse({
    formatVersion: 1, id: 'example.home', title: 'Home', repository: 'example/home', version: '1.0.0', compatibility: { serverMajor: 1 }, widgets: [],
    runtime: { module: { path: 'runtime.js', sha256: 'a'.repeat(64) }, live: 'used' },
  })
  assert.equal(runtimeDeclarationFromManifest(manifest).live, 'used')
})

test('only what is in use is followed, and a newly used resource has its value within a second', async t => {
  const { home, use, until, read, cache, integrationId, generation } = await startUsed(t, { used: ['lamp'] })
  assert.deepEqual(home.follows, [['lamp']], 'the module hears what is in use before anything else')
  assert.deepEqual([read('lamp'), read('fan')], [['ready', 1], nothing])
  assert.deepEqual([cache.idle(integrationId, generation, 'lamp'), cache.idle(integrationId, generation, 'fan')], [false, true])
  const started = performance.now()
  use(['lamp', 'fan'])
  await until(() => read('fan')[0] === 'ready', 'the new one is followed')
  assert.ok(performance.now() - started < 1000)
  assert.deepEqual(read('fan'), ['ready', 2])
  home.push('fan', 9)
  await until(() => read('fan')[1] === 9, 'and its changes arrive')
})

test('a resource nothing uses any more keeps no value, even when the module still reports it', async t => {
  const { home, use, until, read } = await startUsed(t, { used: ['lamp', 'fan'] })
  use(['lamp'])
  await until(() => home.follows.length === 2, 'the module is told')
  assert.deepEqual(read('fan'), nothing, 'an old value would be wrong')
  home.push('fan', 7, true)
  home.push('lamp', 8)
  await until(() => read('lamp')[1] === 8, 'the used one goes on')
  assert.deepEqual(read('fan'), nothing)
})

test('the same use again tells the module nothing', async t => {
  const { home, use, inUse, until } = await startUsed(t, { used: ['lamp', 'fan'] })
  const { asked } = inUse
  use(['fan', 'lamp', 'not listed'])
  await until(() => inUse.asked > asked, 'Haku looks')
  await wait(100)
  assert.equal(home.follows.length, 1)
})

test('after a drop, the module is told again what is in use', async t => {
  const { home, until, read } = await startUsed(t, { used: ['lamp', 'fan'] })
  home.states.lamp = 6
  home.drop()
  await until(() => read('lamp')[0] === 'stale', 'values turn stale')
  await until(() => read('lamp')[0] === 'ready' && read('fan')[0] === 'ready', 'values are fresh again')
  assert.deepEqual(read('lamp'), ['ready', 6])
  assert.deepEqual(home.follows.at(-1), ['lamp', 'fan'])
})

test('following is tried again when the service or Haku could not say', async t => {
  const { home, use, until, read, inUse } = await startUsed(t, { used: ['lamp'] })
  home.refuse = true
  use(['lamp', 'fan'])
  await until(() => home.follows.length >= 3, 'it is tried again')
  home.refuse = false
  await until(() => read('fan')[0] === 'ready', 'and works')
  inUse.fail = true
  use(['lamp', 'door'])
  const { asked } = inUse
  await until(() => inUse.asked >= asked + 2, 'it looks again')
  inUse.fail = false
  await until(() => read('door')[0] === 'ready', 'and works')
})

test('a resource listed later is followed when it is in use', async t => {
  const { home, until, read } = await startUsed(t, { used: ['lamp', 'window'] })
  assert.deepEqual(home.follows, [['lamp']])
  home.push('window', 4, true)
  // The message that lists it may also bring its value, just before it is followed.
  await until(() => home.follows.at(-1).length === 2 && read('window')[0] === 'ready', 'the new one is followed')
  assert.deepEqual(read('window'), ['ready', 4])
  assert.deepEqual(home.follows.at(-1), ['lamp', 'window'])
})

test('a module that asks for what is in use needs a follow handler', async t => {
  const { session } = await startUsed(t, { used: ['lamp'], broken: 'followed' })
  assert.equal(await session.closed, 'offline')
  assert.ok((await session.status()).logs.some(({ message }) => /no follow handler/.test(message)))
})

test('live values that could not be read at the start are read again', async t => {
  const { home, until, read } = await startUsed(t, { used: ['lamp'], refuse: true })
  await until(() => home.follows.length >= 3, 'it is tried again')
  assert.deepEqual(read('lamp'), nothing)
  home.refuse = false
  await until(() => read('lamp')[0] === 'ready', 'and works')
})

test('messages reach a module while its first refresh waits for them', async t => {
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 })
  t.after(() => { for (const socket of server.clients) socket.terminate(); server.close() })
  // Like Uptime Kuma: it greets first, and says its values only to who answers that.
  server.on('connection', socket => {
    socket.on('message', () => socket.send('{"lamp":1}'))
    socket.send('"hello"')
  })
  await new Promise(resolve => { server.on('listening', resolve) })
  const code = `
let states
let heard
const hearing = new Promise(resolve => { heard = resolve })
globalThis.__module = {
  catalog: async ctx => { await ctx.connections.open('home', 'ws://home.lan:8123/'); return [{ key: 'lamp', label: 'Lamp', capabilities: ['${number}'] }] },
  refresh: async (ctx, keys) => {
    await Promise.race([hearing, new Promise(resolve => { setTimeout(resolve, 1000) })])
    if (!states) throw new Error('Still waiting.')
    return keys.map(key => ({ key, capability: '${number}', value: { value: states[key], unit: '°C' } }))
  },
  message: async (ctx, events) => {
    for (const event of events) {
      if (event.type !== 'message') continue
      const said = JSON.parse(event.data)
      if (said === 'hello') await ctx.connections.send('home', 'values')
      else { states = said; heard() }
    }
    return []
  },
}`
  const runtime = runtimeDeclarationSchema.parse({ live: true, local: [{ setting: 'home', protocols: ['http', 'ws'], purpose: 'Home' }], settings: [{ key: 'home' }] })
  const updates = []
  let connected
  const baseline = new Promise(resolve => { connected = resolve })
  const session = await connectRuntimeModule({
    integrationId: randomUUID(), generation: randomUUID(), endpoint: 'haku-runtime://home', capabilities: v2StandardCapabilities, context: { settings: { home: 'http://home.lan:8123' }, household: null },
  }, async update => {
    updates.push(update)
    if (update.type === 'baseline.end') connected()
  }, {
    runtimeModules: new Map([['home', { name: 'home', code, runtime, trustedCertificates: {} }]]),
    runtimeTesting: { resolve: async () => ['192.168.1.50'], route: () => ({ address: '127.0.0.1', port: server.address().port }) },
  })
  t.after(() => session.close())
  await Promise.race([baseline, session.closed])
  const { calls, failedCalls, logs } = await session.status()
  assert.deepEqual([calls.refresh, failedCalls, logs], [1, 0, []], 'the first refresh answers')
  assert.deepEqual(updates.map(({ type }) => type), ['ready', 'catalog.complete', 'observations', 'baseline.end'])
})
