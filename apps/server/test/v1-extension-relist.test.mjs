// What a module for a large home needs from Haku (HAK-567): to have its resources listed again when the service's own
// list changed, values the service doesn't push read on a timer beside live ones, and dates in the home's time zone.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { WebSocketServer } from 'ws'
import { v1ExtensionManifestSchema, v2StandardCapabilities } from '@haku/contracts'
import { readAnswer } from '@haku/extension-host/answers'
import { runtimeDeclarationSchema } from '@haku/extension-host/registry'
import { connectRuntimeModule } from '../src/v1/modules/integrations/runtime/session.ts'

const number = 'sensor.number.v1'
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))

async function start(t, { code, live, actions = false, testing = {}, used, secrets = [], values = {} }) {
  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 })
  await new Promise(resolve => server.once('listening', resolve))
  const home = {
    say: message => { for (const socket of server.clients) socket.send(JSON.stringify(message)) },
    drop: () => { for (const socket of server.clients) socket.terminate() },
  }
  t.after(() => { home.drop(); server.close() })
  const updates = []
  const runtime = runtimeDeclarationSchema.parse({ live, actions, local: [{ setting: 'home', protocols: ['ws', 'http'], purpose: 'Home' }], settings: [{ key: 'home' }, ...secrets.map(key => ({ key, secret: true }))] })
  const session = await connectRuntimeModule({
    integrationId: randomUUID(), generation: randomUUID(), endpoint: 'haku-runtime://home', capabilities: v2StandardCapabilities,
    context: { settings: { home: 'http://home.lan:8123', ...values }, household: null, timeZone: 'Asia/Singapore' }, ...used ? { used: async () => new Set(used) } : {},
  }, async update => { updates.push(update) }, {
    runtimeModules: new Map([['home', { name: 'home', code, runtime, trustedCertificates: {} }]]),
    runtimeTesting: { resolve: async () => ['192.168.1.50'], route: () => ({ address: '127.0.0.1', port: server.address().port }), relistMs: 50, ...testing },
  })
  t.after(() => session.close())
  const until = async (ready, what) => {
    const deadline = Date.now() + 8000
    while (!await ready() && Date.now() < deadline) await wait(10)
    assert.ok(await ready(), what)
  }
  const logs = async () => (await session.status()).logs.map(({ message }) => message)
  await until(() => updates.some(update => update.type === 'baseline.end'), 'the module connects')
  return { home, session, updates, until, logs, changed: () => updates.filter(update => update.type === 'resources.changed') }
}

const resource = key => `{ key: '${key}', label: '${key}', capabilities: ['${number}'] }`
const listing = `
let listed = 0, names = ['lamp', 'fan'], broken = false
const catalog = async ctx => {
  if (!listed++) await ctx.connections.open('home', 'ws://home.lan:8123/')
  ctx.log('info', 'catalog')
  if (broken) { broken = false; throw new Error('The service is starting.') }
  return names.map(key => ({ key, label: key, capabilities: ['${number}'] }))
}
const report = keys => keys.map(key => ({ key, capability: '${number}', value: { value: listed, unit: 'W' } }))
const message = async (ctx, events) => {
  for (const event of events) {
    if (event.type === 'open') await ctx.resources.reload()
    if (event.type !== 'message') continue
    const said = JSON.parse(event.data)
    if (said.names) names = said.names
    if (said.broken) broken = true
    for (let time = 0; time < (said.reload ?? 0); time++) await ctx.resources.reload()
  }
}`

test('a module has its resources listed again, and each stays or retires by its key', async t => {
  const code = `${listing}\nglobalThis.__module = { catalog, message, refresh: async (ctx, keys) => report(keys) }`
  const { home, until, changed, logs, updates } = await start(t, { code, live: true })
  home.say({ names: ['lamp', 'door'], reload: 3 })
  await until(() => changed().length, 'the new list arrives')
  assert.deepEqual(changed().flatMap(({ retiredKeys }) => retiredKeys), ['fan'])
  assert.deepEqual(changed().flatMap(({ upserts }) => upserts.map(({ key }) => key)), ['lamp', 'door'])
  await until(() => updates.at(-1).type === 'observations' && updates.at(-1).observations.some(({ key, value }) => key === 'door' && value.value === 2), 'and everything listed is read again')
  await wait(200)
  assert.equal((await logs()).filter(line => line === 'catalog').length, 2, 'asking three times at once lists once')
})

test('a list that could not be read again is tried again, and nothing retires meanwhile', async t => {
  const code = `${listing}\nglobalThis.__module = { catalog, message, refresh: async (ctx, keys) => report(keys) }`
  const { home, until, changed, logs } = await start(t, { code, live: true, testing: { refreshMs: 50 } })
  home.say({ broken: true, names: ['lamp'], reload: 1 })
  await until(async () => (await logs()).some(line => line.includes('The service is starting.')), 'the first try fails')
  await until(() => changed().length, 'the second lists')
  assert.deepEqual(changed().flatMap(({ retiredKeys }) => retiredKeys), ['fan'])
})

test('after a reconnect, the new list comes before what is in use', async t => {
  const code = `${listing}
globalThis.__module = { catalog, message, follow: async (ctx, keys) => ctx.log('info', 'follow ' + keys.join()), refresh: async (ctx, keys) => report(keys) }`
  const { home, until, logs } = await start(t, { code, live: 'used', used: ['lamp', 'door'] })
  assert.deepEqual(await logs(), ['catalog', 'follow lamp'])
  home.say({ names: ['lamp', 'door'] })
  await wait(100)
  home.drop()
  await until(async () => (await logs()).includes('follow lamp,door'), 'follows the new list')
  assert.deepEqual((await logs()).filter(line => !line.startsWith('home')), ['catalog', 'follow lamp', 'catalog', 'follow lamp,door'], 'and never the old one again')
})

test('a module without live values can ask for a new list too', async t => {
  const code = `let names = ['lamp']
globalThis.__module = {
  catalog: async () => names.map(key => (${resource('x')}, { key, label: key, capabilities: ['${number}'] })),
  refresh: async (ctx, keys) => { if (names.length === 1) { names = ['lamp', 'fan']; await ctx.resources.reload() } return keys.map(key => ({ key, capability: '${number}', value: { value: 1, unit: 'W' } })) },
}`
  const { until, changed, updates } = await start(t, { code, live: false })
  await until(() => changed().some(({ upserts }) => upserts.some(({ key }) => key === 'fan')), 'the new resource is listed')
  await until(() => updates.some(update => update.type === 'observations' && update.observations.some(({ key }) => key === 'fan')), 'and read')
})

for (const live of [false, true]) test(`after a tap, a ${live ? 'live' : 'polling'} module is listed and read again at once`, async t => {
  const { session, until, logs, updates } = await start(t, { live, actions: true, testing: { relistMs: 60_000, refreshMs: 60_000 }, code: `
    let taps = 0, opened
    globalThis.__module = {
      catalog: async ctx => { ctx.log('info', 'catalog'); if (${live} && !opened) opened = await ctx.connections.open('home', 'ws://home.lan:8123/'); return [${resource('lamp')}] },
      refresh: (ctx, keys) => keys.map(key => ({ key, capability: '${number}', value: { value: taps } })),
      invoke: async ctx => { taps++; await ctx.resources.reload(); return 'accepted' },
      message: () => [],
    }` })
  const lists = async () => (await logs()).filter(message => message === 'catalog').length
  const tap = () => session.invoke({ invocationId: randomUUID(), key: 'lamp', capability: number, action: 'press', args: {}, expiresAt: new Date(Date.now() + 10_000).toISOString() })
  const value = () => updates.filter(update => update.type === 'observations').flatMap(update => update.observations).at(-1)?.value.value
  for (const count of [1, 2, 3]) {
    assert.ok(tap())
    await until(() => value() === count, `tap ${count} shows`)
  }
  assert.equal(await lists(), 4)
})

test('beside live values, a resource the service does not push is read on a timer, while it is in use', async t => {
  const code = `let reads = 0
globalThis.__module = {
  catalog: async ctx => { await ctx.connections.open('home', 'ws://home.lan:8123/'); return [${resource('lamp')}, { ...${resource('events')}, timed: true }, { ...${resource('unused')}, timed: true }] },
  follow: async () => {},
  refresh: async (ctx, keys) => { ctx.log('info', 'refresh ' + keys.join()); return keys.map(key => ({ key, capability: '${number}', value: { value: ++reads, unit: 'W' } })) },
}`
  const { until, logs, updates } = await start(t, { code, live: 'used', used: ['lamp', 'events'], testing: { refreshMs: 60 } })
  await until(async () => (await logs()).length >= 4, 'it is read again and again')
  assert.deepEqual([...new Set(await logs())], ['refresh lamp,events', 'refresh events'])
  assert.ok(updates.find(({ type }) => type === 'catalog.complete').resources.every(item => !('timed' in item)), 'which is between the module and Haku')
})

test('a module reads dates in any time zone, the household’s by default', async t => {
  const code = `globalThis.__module = {
  catalog: async ctx => {
    ctx.log('info', JSON.stringify([
      ctx.time.date('2026-12-22T16:30:00Z'), ctx.time.date(Date.parse('2026-12-22T16:30:00Z'), 'Europe/London'),
      ctx.time.midnight('2026-12-23'), ctx.time.midnight('2026-07-01', 'Europe/London'), ctx.time.midnight('2026-09-06', 'America/Santiago'),
    ]))
    for (const wrong of [() => ctx.time.date('soon'), () => ctx.time.midnight('2026-02-30'), () => ctx.time.midnight('2026-12-23', 'Mars/Base')]) {
      try { wrong(); ctx.log('info', 'taken') } catch (error) { ctx.log('info', error.message) }
    }
    return []
  }, refresh: async () => [],
}`
  const { logs } = await start(t, { code, live: false })
  assert.deepEqual(await logs(), [
    '["2026-12-23","2026-12-22","2026-12-22T16:00:00.000Z","2026-06-30T23:00:00.000Z","2026-09-06T04:00:00.000Z"]',
    'soon is not a time.', '2026-02-30 is not a date.', 'Mars/Base is not a time zone.',
  ])
})

test('a list can sit under a name with dots in it', () => {
  const read = (message, list) => readAnswer(JSON.stringify({ id: 1, ...message }), new Map([[1, { list }]])).read
  const rows = [{ s: '1' }, { s: '2' }]
  assert.deepEqual(read({ result: { 'sensor.power': rows } }, 'result.sensor.power').pages, [JSON.stringify(rows)])
  assert.deepEqual(read({ result: { response: { 'calendar.home': { events: rows } } } }, 'result.response.calendar.home.events').total, 2)
  assert.deepEqual(read({ result: { sensor: {}, 'sensor.power': rows } }, 'result.sensor.power').total, 2, 'whichever way leads to a list')
  assert.equal(read({ result: {} }, 'result.sensor.power').total, 0)
})

test('a key may be left out, beside a sign-in or for an extension that also works without one', () => {
  const manifest = (required, oauth) => v1ExtensionManifestSchema.safeParse({
    formatVersion: 1, id: 'example.home', title: 'Home', repository: 'example/home', version: '1.0.0', compatibility: { serverMajor: 1 }, widgets: [],
    connection: { settings: [{ key: 'url', label: 'Address' }, { key: 'token', label: 'Token', secret: true, required }], apiKey: { setting: 'token' } },
    runtime: {
      module: { path: 'runtime.js', sha256: 'a'.repeat(64) }, local: [{ setting: 'url', protocols: ['http'], purpose: 'Home' }], sendTo: { token: ['local:url'] },
      ...oauth ? { oauth: { provider: 'Home', address: 'url', authorizeUrl: '/auth', tokenUrl: '/token', clientId: 'haku:address', sendTo: ['local:url'], purpose: 'Reads your home' } } : {},
    },
  })
  assert.equal(manifest(false, true).success, true, JSON.stringify(manifest(false, true).error?.issues))
  assert.equal(manifest(true, false).success, true)
  assert.equal(manifest(false, false).success, true)
})

test('an extension can see whether the Owner filled in a secret, without reading it', async t => {
  const code = `globalThis.__module = { catalog: async ctx => { ctx.log('info', [ctx.hasSecret('token'), ctx.hasSecret('other'), ctx.hasSecret('home')].join()); return [] }, refresh: async () => [] }`
  const { logs } = await start(t, { code, live: false, secrets: ['token', 'other'], values: { token: 'made-up-token' } })
  assert.deepEqual(await logs(), ['true,false,false'])
})
