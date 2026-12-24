// Host-managed connections for runtime modules (ADR-041, HAK-208 and HAK-209): WebSocket and MQTT connections Haku
// holds for the module, and bounded TCP and UDP exchanges, all only to the device the Owner typed.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { randomUUID, X509Certificate } from 'node:crypto'
import { createSocket } from 'node:dgram'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createServer as createHttpServer } from 'node:http'
import { createServer as createHttpsServer } from 'node:https'
import { createServer as createTcpServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { WebSocketServer } from 'ws'
import { v2StandardCapabilities } from '@haku/contracts'
import { createBroker } from '@haku/extension-host/broker'
import { createConnections } from '@haku/extension-host/connections'
import { startRunner } from '@haku/extension-host/host'
import { defaultRunnerLimits } from '@haku/extension-host/protocol'
import { runtimeDeclarationSchema } from '@haku/extension-host/registry'
import { connectRuntimeModule } from '../src/v1/modules/integrations/runtime/session.ts'

const sentinel = 'sentinel-secret-7d1f'
const nonce = 'n'.repeat(24)
const handle = key => `⁣haku-secret:${nonce}:${key}⁣`
const directory = mkdtempSync(join(tmpdir(), 'haku-runtime-connections-'))
const closers = []
let hasOpenssl = true
try { execFileSync('openssl', ['version'], { stdio: 'ignore' }) } catch { hasOpenssl = false }
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
async function until(check, what) {
  const deadline = Date.now() + 10_000
  while (Date.now() < deadline) {
    const value = check()
    if (value) return value
    await wait(20)
  }
  assert.fail(`Timed out waiting for ${what}`)
}

/** A TrueNAS-like JSON-RPC WebSocket: log in with an API key, then get pushed CPU readings. */
async function trueNas(tls) {
  const seen = { auth: [], headers: [] }
  const server = tls ? createHttpsServer(tls) : createHttpServer()
  const wss = new WebSocketServer({ server })
  wss.on('connection', (socket, request) => {
    seen.headers.push(request.headers)
    socket.on('message', raw => {
      const message = JSON.parse(raw)
      if (message.method === 'auth.login_with_api_key') {
        seen.auth.push(message.params[0])
        const ok = message.params[0] === sentinel
        socket.send(JSON.stringify({ id: message.id, result: ok }))
        if (ok) {
          let tick = 0
          const timer = setInterval(() => socket.send(JSON.stringify({ msg: 'event', fields: { cpu: 10 + tick++ } })), 30)
          socket.on('close', () => clearInterval(timer))
        }
      }
      if (message.method === 'kick') socket.terminate()
    })
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  closers.push(() => { wss.close(); server.close() })
  return { port: server.address().port, seen, wss }
}

/** Just enough of an MQTT 3.1.1 broker: CONNECT with a password, SUBSCRIBE, and PUBLISH to subscribers. */
async function mqttBroker() {
  const seen = { logins: [], published: [] }
  const subscribers = new Set()
  const str = (body, at) => [body.subarray(at + 2, at + 2 + body.readUInt16BE(at)).toString('utf8'), at + 2 + body.readUInt16BE(at)]
  const frame = (header, body) => Buffer.concat([Buffer.from([header, body.length]), body])
  const server = createTcpServer(socket => {
    let buffer = Buffer.alloc(0)
    socket.on('error', () => {})
    socket.on('data', chunk => {
      buffer = Buffer.concat([buffer, chunk])
      while (buffer.length >= 2 && buffer.length >= 2 + buffer[1]) {
        const header = buffer[0]
        const body = buffer.subarray(2, 2 + buffer[1])
        buffer = buffer.subarray(2 + buffer[1])
        const kind = header >> 4
        if (kind === 1) {
          const flags = body[7]
          let at = 10
          let client, username, password
          ;[client, at] = str(body, at)
          if (flags & 0x80) [username, at] = str(body, at)
          if (flags & 0x40) [password, at] = str(body, at)
          seen.logins.push({ client, username, password })
          socket.write(Buffer.from([0x20, 2, 0, password === sentinel ? 0 : 5]))
        } else if (kind === 8) {
          const id = body.subarray(0, 2)
          const [filter] = str(body, 2)
          subscribers.add({ socket, filter })
          socket.write(Buffer.concat([Buffer.from([0x90, 3]), id, Buffer.from([0])]))
          // A retained reading, delivered at QoS 1 so the client must acknowledge it.
          const [topic, payload] = ['sensors/living/temperature', Buffer.from('{"c":23.5}')]
          const name = Buffer.from(topic)
          socket.write(frame(0x32, Buffer.concat([Buffer.from([0, name.length]), name, Buffer.from([0, 7]), payload])))
        } else if (kind === 3) {
          const [topic, at] = str(body, 0)
          seen.published.push({ topic, payload: body.subarray(at).toString('utf8') })
        } else if (kind === 4) seen.puback = (seen.puback ?? 0) + 1
        else if (kind === 12) socket.write(Buffer.from([0xd0, 0]))
      }
    })
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  closers.push(() => server.close())
  return { port: server.address().port, seen }
}

/** A NUT server: LIST VAR after a login. */
async function nut() {
  const seen = []
  const server = createTcpServer(socket => {
    let text = ''
    socket.on('error', () => {})
    socket.on('data', chunk => {
      text += chunk
      seen.push(String(chunk))
      if (text.includes('LIST VAR ups\n')) {
        socket.write('BEGIN LIST VAR ups\nVAR ups battery.charge "100"\nVAR ups ups.load "17"\nEND LIST VAR ups\n')
      }
    })
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  closers.push(() => server.close())
  return { port: server.address().port, seen }
}

/** A UDP echo, standing in for an SNMP agent: answers each datagram with its bytes reversed. */
async function snmp() {
  const socket = createSocket('udp4')
  socket.on('message', (message, from) => socket.send(Buffer.from([...message].reverse()), from.port, from.address))
  await new Promise(resolve => socket.bind(0, '127.0.0.1', resolve))
  closers.push(() => socket.close())
  return { port: socket.address().port }
}

let nasTls, plainWs, tlsWs, mqtt, ups, agent
before(async () => {
  if (hasOpenssl) {
    const key = join(directory, 'nas.key')
    const cert = join(directory, 'nas.pem')
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', key, '-out', cert, '-days', '2',
      '-subj', '/CN=truenas.lan', '-addext', 'subjectAltName=DNS:truenas.lan'], { stdio: 'ignore' })
    nasTls = { key: readFileSync(key, 'utf8'), cert: readFileSync(cert, 'utf8') }
    tlsWs = await trueNas(nasTls)
  }
  plainWs = await trueNas()
  mqtt = await mqttBroker()
  ups = await nut()
  agent = await snmp()
})
after(() => {
  for (const close of closers) close()
  rmSync(directory, { recursive: true, force: true })
})

const names = { 'truenas.lan': ['192.168.1.40'], 'mqtt.lan': ['192.168.1.41'], 'ups.lan': ['192.168.1.42'], 'switch.lan': ['192.168.1.43'], 'db.lan': ['192.168.1.30'] }
const fixtures = () => ({
  resolve: async hostname => names[hostname] ?? [],
  route: hostname => ({
    'truenas.lan': { address: '127.0.0.1', port: plainWs.port }, 'secure.lan': { address: '127.0.0.1', port: tlsWs?.port },
    'mqtt.lan': { address: '127.0.0.1', port: mqtt.port }, 'ups.lan': { address: '127.0.0.1', port: ups.port },
    'switch.lan': { address: '127.0.0.1', port: agent.port }, 'db.lan': { address: '127.0.0.1', port: ups.port },
  })[hostname],
})
const runtime = () => runtimeDeclarationSchema.parse({
  local: [
    { setting: 'nas', protocols: ['http', 'ws'], purpose: 'TrueNAS' },
    { setting: 'broker', protocols: ['mqtt'], topics: ['sensors/+/temperature', 'haku/display/#'], purpose: 'Sensors' },
    { setting: 'ups', protocols: ['tcp'], ports: [3493], purpose: 'NUT' },
    { setting: 'switch', protocols: ['udp'], ports: [161], purpose: 'SNMP' },
  ],
  settings: [
    { key: 'nas' }, { key: 'broker' }, { key: 'ups' }, { key: 'switch' },
    { key: 'apiKey', secret: true, sendTo: ['local:nas'] },
    { key: 'mqttPassword', secret: true, sendTo: ['local:broker'] },
    { key: 'upsPassword', secret: true, sendTo: ['local:ups'] },
  ],
  actions: true,
})
const values = () => ({
  nas: 'http://truenas.lan:6000', broker: 'mqtt.lan', ups: 'ups.lan', switch: 'switch.lan',
  apiKey: sentinel, mqttPassword: sentinel, upsPassword: sentinel,
})

function connections(overrides = {}, onEvent = () => {}) {
  const broker = createBroker({ runtime: runtime(), values: values(), nonce, limits: defaultRunnerLimits, ...fixtures(), ...overrides })
  const held = createConnections(broker, defaultRunnerLimits, onEvent)
  closers.push(() => held.closeAll())
  return { ask: async request => JSON.parse(await held.handle(JSON.stringify(request))), held }
}

test('the declaration checks protocols, ports and MQTT topics', () => {
  const parse = local => runtimeDeclarationSchema.safeParse({ local: [{ setting: 'device', purpose: 'x', ...local }], settings: [{ key: 'device' }] })
  assert.ok(parse({ protocols: ['mqtt'], topics: ['a/+/b', 'c/#', 'd'] }).success)
  assert.ok(!parse({ protocols: ['mqtt'] }).success, 'an mqtt device declares topics')
  assert.ok(!parse({ protocols: ['tcp'], topics: ['a'] }).success, 'only mqtt has topics')
  for (const filter of ['a/#/b', 'a+', 'a/b#', '#a']) assert.ok(!parse({ protocols: ['mqtt'], topics: [filter] }).success, `${filter} is refused`)
  assert.ok(!parse({ protocols: ['tcp'], ports: [70_000] }).success)
  assert.ok(!parse({ protocols: ['ftp'] }).success)
})

test('connections and exchanges go only to the device the Owner typed, on its declared protocols and ports', async () => {
  const { ask } = connections()
  const refusals = {
    publicHost: { op: 'open', name: 'a', url: 'wss://example.com/' },
    otherPort: { op: 'open', name: 'a', url: 'ws://truenas.lan:6001/' },
    undeclaredProtocol: { op: 'open', name: 'a', url: 'wss://truenas.lan:6000/' },
    notAConnection: { op: 'open', name: 'a', url: 'https://truenas.lan:6000/' },
    undeclaredTopic: { op: 'open', name: 'a', url: 'mqtt://mqtt.lan', subscribe: ['#'], password: handle('mqttPassword') },
    secretElsewhere: { op: 'open', name: 'a', url: 'ws://truenas.lan:6000/', headers: { authorization: handle('upsPassword') } },
    badName: { op: 'open', name: '../x', url: 'ws://truenas.lan:6000/' },
    undeclaredTcpPort: { op: 'exchange', url: 'tcp://ups.lan:22', text: 'x' },
    otherTcpHost: { op: 'exchange', url: 'tcp://truenas.lan:3493', text: 'x' },
    udpToTcpDevice: { op: 'exchange', url: 'udp://ups.lan:3493', text: 'x' },
    loopback: { op: 'exchange', url: 'tcp://127.0.0.1:3493', text: 'x' },
    secretToOtherDevice: { op: 'exchange', url: 'tcp://ups.lan:3493', text: handle('apiKey') },
    metadata: { op: 'exchange', url: 'tcp://169.254.169.254:80', text: 'x' },
    sendWithoutOpen: { op: 'send', name: 'nope', text: 'x' },
  }
  for (const [name, request] of Object.entries(refusals)) {
    const answer = await ask(request)
    assert.ok(answer.error, `${name} is refused`)
    assert.doesNotMatch(answer.error, new RegExp(sentinel), `${name} doesn't echo the secret`)
  }
  const reserved = connections({ reservedHosts: new Set(['ups.lan']) })
  assert.match((await reserved.ask({ op: 'exchange', url: 'tcp://ups.lan:3493', text: 'x' })).error, /reserved for Haku/)
  assert.equal(ups.seen.length, 0, 'nothing reached the UPS')
})

test('TCP and UDP exchanges: a NUT login and LIST VAR, and a binary datagram', async () => {
  const { ask } = connections()
  const answer = await ask({ op: 'exchange', url: 'tcp://ups.lan:3493', text: `USERNAME monitor\nPASSWORD ${handle('upsPassword')}\nLIST VAR ups\n`, until: 'END LIST VAR ups\n' })
  assert.equal(answer.complete, true)
  assert.match(answer.text, /VAR ups battery\.charge "100"/)
  assert.match(ups.seen.join(''), new RegExp(`PASSWORD ${sentinel}\\n`), 'the secret reached the UPS')
  assert.doesNotMatch(JSON.stringify(answer), new RegExp(sentinel))
  const datagram = await ask({ op: 'exchange', url: 'udp://switch.lan:161', bytes: [0x30, 0x02, 0xff, 0x00], binary: true })
  assert.deepEqual(datagram.bytes, [0x00, 0xff, 0x02, 0x30])
  const short = await ask({ op: 'exchange', url: 'tcp://ups.lan:3493', text: 'HELLO\n', until: 'never', timeoutMs: 200 })
  assert.equal(short.complete, false, 'a missing marker ends at the time limit, not a hang')
})

test('a WebSocket to a local device: a secret in the message, pushed readings, and a reconnect', async () => {
  const events = []
  const { ask, held } = connections({}, event => events.push(event))
  assert.deepEqual(await ask({ op: 'open', name: 'nas', url: 'ws://truenas.lan:6000/api/current', headers: { 'x-client': 'haku' } }), {})
  assert.equal(plainWs.seen.headers.at(-1)['x-client'], 'haku')
  assert.deepEqual(await ask({ op: 'send', name: 'nas', text: JSON.stringify({ id: 1, method: 'auth.login_with_api_key', params: [handle('apiKey')] }) }), {})
  await until(() => events.filter(event => event.type === 'message').length >= 3, 'readings')
  assert.equal(plainWs.seen.auth.at(-1), sentinel)
  assert.deepEqual(JSON.parse(events[0].text), { id: 1, result: true })
  assert.ok(events.every(event => !JSON.stringify(event).includes(sentinel)))
  assert.match((await ask({ op: 'open', name: 'nas', url: 'ws://truenas.lan:6000/' })).error, /already open/)
  await ask({ op: 'send', name: 'nas', text: JSON.stringify({ method: 'kick' }) })
  await until(() => events.some(event => event.type === 'closed'), 'the close')
  await until(() => events.some(event => event.type === 'open'), 'the reconnect')
  assert.equal(held.open, 1)
  await ask({ op: 'close', name: 'nas' })
  assert.equal(held.open, 0)
})

test('a self-signed wss device needs the trusted fingerprint before anything is sent', { skip: !hasOpenssl }, async () => {
  const secure = runtimeDeclarationSchema.parse({ local: [{ setting: 'nas', protocols: ['https', 'wss'], purpose: 'x' }],
    settings: [{ key: 'nas' }, { key: 'apiKey', secret: true, sendTo: ['local:nas'] }] })
  const base = { runtime: secure, values: { nas: 'https://secure.lan', apiKey: sentinel }, resolve: async () => ['192.168.1.44'], route: fixtures().route }
  const before = tlsWs.seen.headers.length
  const untrusted = connections(base)
  const refused = await untrusted.ask({ op: 'open', name: 'nas', url: 'wss://secure.lan/api', headers: { authorization: handle('apiKey') } })
  assert.match(refused.error, /isn't trusted \(SHA-256/)
  assert.equal(tlsWs.seen.headers.length, before, 'the untrusted device never saw the request or its secret')
  const fingerprint = new X509Certificate(nasTls.cert).fingerprint256
  const trusted = connections({ ...base, trustedCertificates: { 'https://secure.lan': fingerprint } })
  assert.deepEqual(await trusted.ask({ op: 'open', name: 'nas', url: 'wss://secure.lan/api', headers: { authorization: handle('apiKey') } }), {})
  assert.equal(tlsWs.seen.headers.at(-1).authorization, sentinel)
})

test('MQTT: log in with a secret, subscribe and publish only on declared topics', async () => {
  const events = []
  const { ask } = connections({}, event => events.push(event))
  const refused = await ask({ op: 'open', name: 'mqtt', url: 'mqtt://mqtt.lan', username: 'haku', password: 'wrong', subscribe: ['sensors/+/temperature'] })
  assert.match(refused.error, /username or password/)
  assert.deepEqual(await ask({ op: 'open', name: 'mqtt', url: 'mqtt://mqtt.lan', username: 'haku', password: handle('mqttPassword'), subscribe: ['sensors/+/temperature'] }), {})
  assert.equal(mqtt.seen.logins.at(-1).password, sentinel)
  const reading = await until(() => events.find(event => event.type === 'message'), 'a reading')
  assert.deepEqual(reading, { connection: 'mqtt', type: 'message', topic: 'sensors/living/temperature', text: '{"c":23.5}' })
  await until(() => mqtt.seen.puback, 'the QoS 1 acknowledgement')
  assert.deepEqual(await ask({ op: 'publish', name: 'mqtt', topic: 'haku/display/state', text: 'on' }), {})
  assert.match((await ask({ op: 'publish', name: 'mqtt', topic: 'homeassistant/switch/set', text: 'on' })).error, /not declared/)
  assert.match((await ask({ op: 'publish', name: 'mqtt', topic: 'haku/display/+', text: 'on' })).error, /not declared/)
  assert.match((await ask({ op: 'subscribe', name: 'mqtt', topics: ['#'] })).error, /not declared/)
  await until(() => mqtt.seen.published.length, 'the publish')
  assert.deepEqual(mqtt.seen.published.at(-1), { topic: 'haku/display/state', payload: 'on' })
})

test('a module opens a connection in the sandbox, and pushed messages become reports', async () => {
  const code = `globalThis.__module = {
    catalog: async ctx => {
      await ctx.connections.open('nas', 'ws://' + ctx.settings.nas.split('://')[1] + '/api/current');
      await ctx.connections.send('nas', JSON.stringify({ id: 1, method: 'auth.login_with_api_key', params: [ctx.secret('apiKey')] }));
      const ups = await ctx.exchange('tcp://ups.lan:3493', 'LIST VAR ups\\n', { until: 'END LIST VAR ups\\n' });
      await ctx.store.set('charge', Number(/battery.charge "(\\d+)"/.exec(ups.data)[1]));
      return [{ key: 'cpu', label: 'CPU', capabilities: ['sensor.number.v1'] }, { key: 'battery', label: 'Battery', capabilities: ['sensor.number.v1'] }];
    },
    refresh: async (ctx, keys) => [{ key: 'battery', capability: 'sensor.number.v1', value: { value: await ctx.store.get('charge'), unit: '%' } }],
    message: async (ctx, events) => events.filter(e => e.type === 'message' && e.data.includes('"event"'))
      .map(e => ({ key: 'cpu', capability: 'sensor.number.v1', value: { value: JSON.parse(e.data).fields.cpu, unit: '%' } })),
  }`
  const registry = new Map([['nas', { name: 'nas', code, runtime: runtime(), trustedCertificates: {} }]])
  const updates = []
  const session = await connectRuntimeModule({
    integrationId: randomUUID(), generation: randomUUID(), endpoint: 'haku-runtime://nas', capabilities: v2StandardCapabilities,
    context: { settings: values() },
  }, async update => { updates.push(update) }, { runtimeModules: registry, runtimeTesting: { ...fixtures(), refreshMs: 60_000 } })
  const reported = key => updates.filter(update => update.type === 'observations').flatMap(update => update.observations).filter(item => item.key === key)
  await until(() => reported('cpu').length >= 3, 'pushed CPU readings')
  session.close()
  assert.equal(await session.closed, 'stopped')
  assert.deepEqual(reported('battery')[0].value, { value: 100, unit: '%' })
  const values_ = reported('cpu').map(item => item.value.value)
  assert.deepEqual(values_, [...values_].sort((a, b) => a - b), 'readings arrive in order')
})

test('the runner closes its connections when it stops', async () => {
  const code = `globalThis.__module = {
    catalog: async ctx => { await ctx.connections.open('nas', 'ws://truenas.lan:6000/'); return [] },
    refresh: async () => [],
  }`
  const runner = await startRunner({ code, runtime: runtime(), values: values(), household: null, ...fixtures() })
  const result = await runner.call('catalog', [])
  assert.equal(result.error, undefined)
  assert.equal(runner.connections.open, 1)
  const before = plainWs.wss.clients.size
  runner.stop()
  await runner.stopped
  assert.equal(runner.connections.open, 0)
  await until(() => plainWs.wss.clients.size < before, 'the device to see the close')
})

/** A server that answers requests by id, with lists of any size, and pushes messages that carry a request's id too. */
async function lists(t, overrides = {}, onEvent = () => {}) {
  const server = createHttpServer()
  const wss = new WebSocketServer({ server })
  const requests = []
  wss.on('connection', socket => socket.on('message', raw => {
    const message = JSON.parse(raw)
    requests.push(message)
    const reply = body => socket.send(JSON.stringify({ id: message.id, ...body }))
    if (message.type === 'items') {
      const { count, pad = 0, huge } = message
      reply({ ok: true, result: { items: Array.from({ length: count }, (_, at) => ({ at, name: `Item ${at}`, note: 'x'.repeat(at === huge ? 300 * 1024 : pad) })), more: false } })
    }
    if (message.type === 'subscribe') {
      reply({ ok: true })
      reply({ event: 'first' })
    }
    if (message.type === 'burst') {
      socket.send(JSON.stringify({ event: 'before' }))
      reply({ ok: true, secret: message.secret === sentinel })
    }
    if (message.type === 'flood') socket.send(JSON.stringify({ event: 'x'.repeat(300 * 1024) }))
    if (message.type === 'drop') socket.terminate()
  }))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => { for (const socket of wss.clients) socket.terminate(); wss.close(); server.close() })
  const route = () => ({ address: '127.0.0.1', port: server.address().port })
  const events = []
  const { ask, held } = connections({ route, ...overrides }, event => { events.push(event); onEvent(event) })
  const open = options => ask({ op: 'open', name: 'nas', url: 'ws://truenas.lan:6000/', ...options })
  const request = (message, options) => ask({ op: 'request', name: 'nas', text: JSON.stringify(message), ...options })
  return { ask, held, open, request, events, requests, route }
}

test('a request over a WebSocket gets the answer with its id, and later messages with that id are events', async t => {
  const { open, request, events, requests } = await lists(t)
  await open()
  const [subscribed, burst] = await Promise.all([request({ type: 'subscribe' }), request({ type: 'burst', secret: handle('apiKey') })])
  assert.deepEqual(subscribed.answer, { id: subscribed.id, ok: true })
  assert.deepEqual(burst.answer, { id: burst.id, ok: true, secret: true }, 'the secret was filled in, and the pushed message was not taken for the answer')
  assert.ok(burst.id > subscribed.id, 'ids go up, as Home Assistant asks')
  assert.deepEqual(requests.map(({ id }) => id), [subscribed.id, burst.id])
  await until(() => events.length >= 2, 'the events')
  assert.deepEqual(events.map(event => JSON.parse(event.text)), [{ id: subscribed.id, event: 'first' }, { event: 'before' }])
})

test('a request fails when nothing answers, the connection drops, or it is not a message with an id of its own', async t => {
  const { ask, open, request, events } = await lists(t)
  await open()
  assert.match((await request({ type: 'silence' }, { timeoutMs: 100 })).error, /No answer .* within 100 ms/)
  assert.match((await request({ type: 'drop' })).error, /closed before it answered/)
  await until(() => events.some(event => event.type === 'open'), 'the reconnect')
  assert.match((await ask({ op: 'request', name: 'nas', text: '[]' })).error, /JSON object/)
  assert.match((await ask({ op: 'request', name: 'nas', text: '{"id":4}' })).error, /Haku sets the id/)
})

test('a long list in an answer arrives in pages, with only the fields asked for', async t => {
  const { ask, open, request } = await lists(t)
  await open({ answerBytes: 32 * 1024 * 1024 })
  const got = await request({ type: 'items', count: 10_001, pad: 400 }, { list: 'result.items', fields: ['at', 'name', 'missing'] })
  assert.deepEqual(got.answer, { id: got.id, ok: true, result: { items: [], more: false } }, 'the answer comes without its list')
  assert.deepEqual([got.total, got.skipped, got.pages], [10_001, 0, 41])
  const items = []
  for (let page = 0; page < got.pages; page++) items.push(...(await ask({ op: 'page', name: 'nas', id: got.id, page })).items)
  assert.equal(items.length, 10_001)
  assert.deepEqual(items[10_000], { at: 10_000, name: 'Item 10000' })
  assert.match((await ask({ op: 'page', name: 'nas', id: got.id, page: 0 })).error, /already read/)
})

test('pages also stop at 256 KiB, and an item over that is skipped and counted', async t => {
  const { ask, open, request } = await lists(t)
  await open({ answerBytes: 32 * 1024 * 1024 })
  const got = await request({ type: 'items', count: 40, pad: 20 * 1024, huge: 5 }, { list: 'result.items' })
  assert.equal(got.skipped, 1)
  assert.equal(got.total, 40)
  assert.ok(got.pages > 1)
  const seen = []
  for (let page = 0; page < got.pages; page++) {
    const answer = await ask({ op: 'page', name: 'nas', id: got.id, page })
    assert.ok(Buffer.byteLength(JSON.stringify(answer)) <= 256 * 1024 + 20)
    seen.push(...answer.items.map(item => item.at))
  }
  assert.deepEqual(seen, Array.from({ length: 40 }, (_, at) => at).filter(at => at !== 5))
})

test('an answer is only as large as the connection asked for, and what is not a page stays under 256 KiB', async t => {
  const { ask, open, request, events } = await lists(t)
  assert.match((await open({ answerBytes: 33 * 1024 * 1024 })).error, /at most 32 MiB/)
  await open({ answerBytes: 1024 * 1024 })
  assert.match((await request({ type: 'items', count: 400, pad: 1024 })).error, /name its list/)
  assert.deepEqual((await request({ type: 'items', count: 2, pad: 1 }, { list: 'result.nothing' })).answer.result.items.length, 2, 'an answer without the list comes whole')
  assert.match((await request({ type: 'flood' })).error, /closed before it answered/, 'a pushed message keeps the ordinary limit')
  await until(() => events.some(event => event.type === 'closed'), 'the close')
  assert.match(events.find(event => event.type === 'closed').reason, /over 256 KiB/)
  await until(() => events.some(event => event.type === 'open'), 'the reconnect')
  assert.match((await request({ type: 'items', count: 2000, pad: 1024 }, { list: 'result.items' })).error, /closed before it answered/)
  await ask({ op: 'close', name: 'nas' })
})

test('a connection that skips large messages stays open, and says where one was', async t => {
  const { open, request, events } = await lists(t)
  await open({ skipLarge: true })
  // Alone, and while a request waits for its own answer.
  await request({ type: 'flood' }, { timeoutMs: 200 })
  await until(() => events.length === 1, 'the skipped message')
  assert.deepEqual([events[0].connection, events[0].type], ['nas', 'skipped'])
  assert.match(events[0].reason, /over 256 KiB/)
  assert.equal((await request({ type: 'burst' })).answer.ok, true, 'the same connection still answers')
  assert.ok(!events.some(event => event.type === 'closed'))
})

test('a module reads 10,000 items in the sandbox at the limits every module has', async t => {
  const { route } = await lists(t)
  const code = `globalThis.__module = {
    catalog: async ctx => {
      await ctx.connections.open('nas', 'ws://truenas.lan:6000/', { answerBytes: 32 * 1024 * 1024 });
      const got = await ctx.connections.request('nas', { type: 'items', count: 10000, pad: 600 }, { list: 'result.items', fields: ['at', 'name'] });
      let sum = 0, pages = 0;
      for await (const page of got.pages()) { pages++; for (const item of page) sum += item.at }
      return [{ id: got.id, ok: got.answer.ok, total: got.total, skipped: got.skipped, pages, sum }];
    },
    refresh: async () => [],
  }`
  const runner = await startRunner({ code, runtime: runtime(), values: values(), household: null, ...fixtures(), route })
  t.after(() => runner.stop())
  const { value, error } = await runner.call('catalog', [])
  assert.equal(error, undefined)
  assert.deepEqual(value, [{ id: 1, ok: true, total: 10_000, skipped: 0, pages: 40, sum: 49_995_000 }])
})
