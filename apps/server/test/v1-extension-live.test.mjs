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
  catalog: async ctx => { await ctx.connections.open('home', 'ws://home.lan:8123/'); await load(ctx); return Object.keys(states).map(key => ({ key, label: key, capabilities: ['${number}'] })) },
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
